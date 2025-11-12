import dotenv from "dotenv";
import { Kafka, logLevel } from "kafkajs";
import { createClient, RedisClientType } from "redis";
import { Pool } from "pg";
import {
  RAW_ODDS_TOPIC,
  MarketOdds,
  CurrentOddsState,
  computeDelta,
  toIsoString
} from "@odds-streamer/shared";

dotenv.config();

const KAFKA_BROKER = process.env.KAFKA_BROKER ?? "redpanda:9092";
const KAFKA_GROUP_ID = process.env.KAFKA_GROUP_ID ?? "odds-streamer-processor";

const REDIS_URL = process.env.REDIS_URL ?? "redis://redis:6379";

const TIMESCALE_CONFIG = {
  connectionString:
    process.env.TIMESCALE_URL ??
    "postgresql://postgres:postgres@timescaledb:5432/odds_streamer?sslmode=disable"
};

const kafka = new Kafka({
  clientId: "odds-streamer-processor",
  brokers: [KAFKA_BROKER],
  logLevel: logLevel.NOTHING
});

const consumer = kafka.consumer({
  groupId: KAFKA_GROUP_ID,
  allowAutoTopicCreation: true
});

const redisClient: RedisClientType = createClient({
  url: REDIS_URL
});

const pgPool = new Pool(TIMESCALE_CONFIG);

const CURRENT_ODDS_KEY_PREFIX = "current_odds";

function redisKeyForMarket(marketId: string, bookmaker: string): string {
  return `${CURRENT_ODDS_KEY_PREFIX}:${marketId}:${bookmaker}`;
}

async function ensureSchema(): Promise<void> {
  const client = await pgPool.connect();
  try {
    await client.query("CREATE EXTENSION IF NOT EXISTS timescaledb;");
    await client.query(`
      CREATE TABLE IF NOT EXISTS odds_history (
        market_id TEXT NOT NULL,
        bookmaker TEXT NOT NULL,
        outcome_id TEXT NOT NULL,
        price NUMERIC NOT NULL,
        implied_probability NUMERIC NOT NULL,
        delta NUMERIC NOT NULL,
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(
      "SELECT create_hypertable('odds_history', 'recorded_at', if_not_exists => TRUE);"
    );
  } finally {
    client.release();
  }
}

async function upsertCurrentState(market: MarketOdds, deltas: Record<string, number>): Promise<void> {
  const key = redisKeyForMarket(market.marketId, market.bookmaker);
  const payload: CurrentOddsState = {
    marketId: market.marketId,
    bookmaker: market.bookmaker,
    lastUpdated: market.lastUpdated,
    outcomes: market.outcomes.map((outcome) => ({
      outcomeId: outcome.outcomeId,
      price: outcome.price
    }))
  };

  await redisClient.set(key, JSON.stringify(payload), {
    EX: Number(process.env.REDIS_TTL_SECONDS ?? 600)
  });

  await redisClient.publish(
    "odds_changes",
    JSON.stringify({
      marketId: market.marketId,
      bookmaker: market.bookmaker,
      deltas,
      lastUpdated: market.lastUpdated
    })
  );
}

async function readPreviousState(market: MarketOdds): Promise<CurrentOddsState | undefined> {
  const key = redisKeyForMarket(market.marketId, market.bookmaker);
  const raw = await redisClient.get(key);
  if (!raw) {
    return undefined;
  }

  try {
    return JSON.parse(raw) as CurrentOddsState;
  } catch {
    return undefined;
  }
}

async function appendHistory(
  market: MarketOdds,
  deltas: Record<string, number>
): Promise<void> {
  const text = `
    INSERT INTO odds_history (
      market_id,
      bookmaker,
      outcome_id,
      price,
      implied_probability,
      delta,
      recorded_at
    ) VALUES
    ${market.outcomes
      .map(
        (_, index) =>
          `($${index * 6 + 1}, $${index * 6 + 2}, $${index * 6 + 3}, $${index * 6 + 4}, $${
            index * 6 + 5
          }, $${index * 6 + 6}, NOW())`
      )
      .join(", ")}
  `;

  const values = market.outcomes.flatMap((outcome) => [
    market.marketId,
    market.bookmaker,
    outcome.outcomeId,
    outcome.price,
    outcome.impliedProbability,
    deltas[outcome.outcomeId] ?? 0
  ]);

  await pgPool.query(text, values);
}

async function handleMessage(rawValue: Buffer | null): Promise<void> {
  if (!rawValue) {
    return;
  }

  const market = JSON.parse(rawValue.toString("utf-8")) as MarketOdds;
  const previous = await readPreviousState(market);

  const deltas = market.outcomes.reduce<Record<string, number>>((acc, outcome) => {
    const prevPrice = previous?.outcomes.find((item) => item.outcomeId === outcome.outcomeId)?.price;
    acc[outcome.outcomeId] = computeDelta(prevPrice, outcome.price);
    return acc;
  }, {});

  await appendHistory(market, deltas);
  await upsertCurrentState(market, deltas);
}

async function bootstrap(): Promise<void> {
  await redisClient.connect();
  await ensureSchema();
  await consumer.connect();
  await consumer.subscribe({
    topic: RAW_ODDS_TOPIC,
    fromBeginning: false
  });

  // eslint-disable-next-line no-console
  console.log("[processor] Connected to Kafka, Redis, and TimescaleDB.");

  await consumer.run({
    eachMessage: async ({ message }) => {
      try {
        await handleMessage(message.value ?? null);
      } catch (error) {
        if (error instanceof Error) {
          // eslint-disable-next-line no-console
          console.error("[processor] Failed to process message:", error.message);
        } else {
          // eslint-disable-next-line no-console
          console.error("[processor] Unknown error while processing message.");
        }
      }
    }
  });
}

async function shutdown(): Promise<void> {
  // eslint-disable-next-line no-console
  console.log("[processor] Shutting down...");
  await consumer.disconnect();
  await redisClient.disconnect();
  await pgPool.end();
  process.exit(0);
}

process.on("SIGTERM", () => {
  void shutdown();
});
process.on("SIGINT", () => {
  void shutdown();
});

void bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("[processor] Failed to bootstrap service.", error);
  process.exit(1);
});

