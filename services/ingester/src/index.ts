import axios, { AxiosError } from "axios";
import dotenv from "dotenv";
import { Kafka, logLevel } from "kafkajs";
import { RAW_ODDS_TOPIC, MarketOdds } from "@odds-streamer/shared";

dotenv.config();

const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS ?? 2000);
const MAX_BACKOFF_MS = Number(process.env.MAX_BACKOFF_MS ?? 30000);
const BACKOFF_MULTIPLIER = Number(process.env.BACKOFF_MULTIPLIER ?? 2);
const MOCK_API_URL = process.env.MOCK_API_URL ?? "http://mock-api:4000/markets?count=25";
const KAFKA_BROKER = process.env.KAFKA_BROKER ?? "redpanda:9092";
const KAFKA_CLIENT_ID = process.env.KAFKA_CLIENT_ID ?? "odds-streamer-ingester";

const kafka = new Kafka({
  clientId: KAFKA_CLIENT_ID,
  brokers: [KAFKA_BROKER],
  logLevel: logLevel.NOTHING
});

const producer = kafka.producer({ allowAutoTopicCreation: true });

let currentBackoff = POLL_INTERVAL_MS;
let shouldStop = false;

async function fetchMarkets(): Promise<MarketOdds[]> {
  const response = await axios.get<{ markets: MarketOdds[] }>(MOCK_API_URL, {
    timeout: Number(process.env.MOCK_API_TIMEOUT_MS ?? 5_000)
  });
  return response.data.markets;
}

async function publishMarkets(markets: MarketOdds[]): Promise<void> {
  if (!markets.length) {
    return;
  }

  const messages = markets.map((market) => ({
    key: market.marketId,
    value: JSON.stringify(market),
    headers: {
      "content-type": "application/json"
    }
  }));

  await producer.send({
    topic: RAW_ODDS_TOPIC,
    messages
  });
}

function scheduleNextPoll(delay: number): void {
  if (shouldStop) {
    return;
  }

  setTimeout(async () => {
    try {
      const markets = await fetchMarkets();
      await publishMarkets(markets);
      currentBackoff = POLL_INTERVAL_MS;
    } catch (error) {
      handleError(error);
    } finally {
      scheduleNextPoll(currentBackoff);
    }
  }, delay).unref();
}

function handleError(error: unknown): void {
  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<{ retryAfterMs?: number }>;
    const status = axiosError.response?.status;

    if (status === 429) {
      const retryAfterMs =
        axiosError.response?.data?.retryAfterMs ?? currentBackoff * BACKOFF_MULTIPLIER;
      currentBackoff = Math.min(retryAfterMs, MAX_BACKOFF_MS);
      // eslint-disable-next-line no-console
      console.warn(
        `[ingester] Received 429. Backing off for ${currentBackoff}ms before next attempt.`
      );
      return;
    }

    // eslint-disable-next-line no-console
    console.error(`[ingester] Axios error status=${status} message=${axiosError.message}`);
  } else if (error instanceof Error) {
    // eslint-disable-next-line no-console
    console.error(`[ingester] Error during polling: ${error.message}`);
  } else {
    // eslint-disable-next-line no-console
    console.error("[ingester] Unknown error encountered during polling.");
  }

  currentBackoff = Math.min(currentBackoff * BACKOFF_MULTIPLIER, MAX_BACKOFF_MS);
}

async function bootstrap(): Promise<void> {
  await producer.connect();
  // eslint-disable-next-line no-console
  console.log("[ingester] Connected to Kafka broker.");
  scheduleNextPoll(POLL_INTERVAL_MS);
}

async function shutdown(): Promise<void> {
  shouldStop = true;
  // eslint-disable-next-line no-console
  console.log("[ingester] Shutting down...");
  await producer.disconnect();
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
  console.error("[ingester] Failed to bootstrap service.", error);
  process.exit(1);
});

