import cors from "cors";
import dotenv from "dotenv";
import express, { Request, Response } from "express";
import morgan from "morgan";
import { Pool } from "pg";
import { createClient, RedisClientType } from "redis";
import { CurrentOddsState, HistoricalOddsRow, toIsoString } from "@odds-streamer/shared";

dotenv.config();

const PORT = Number(process.env.ALERT_API_PORT ?? 3000);
const REDIS_URL = process.env.REDIS_URL ?? "redis://redis:6379";
const TIMESCALE_URL =
  process.env.TIMESCALE_URL ??
  "postgresql://postgres:postgres@timescaledb:5432/odds_streamer?sslmode=disable";

const redisClient: RedisClientType = createClient({ url: REDIS_URL });
const pgPool = new Pool({ connectionString: TIMESCALE_URL });

const app = express();
app.use(cors());
app.use(express.json());
app.use(morgan("dev"));

const CURRENT_ODDS_KEY_PREFIX = "current_odds";

function redisKeyForMarket(marketId: string, bookmaker: string): string {
  return `${CURRENT_ODDS_KEY_PREFIX}:${marketId}:${bookmaker}`;
}

async function bootstrap(): Promise<void> {
  await redisClient.connect();
  // eslint-disable-next-line no-console
  console.log("[alert-api] Connected to Redis and TimescaleDB.");
}

app.get("/health", async (_req: Request, res: Response) => {
  try {
    const redisStatus = redisClient.isOpen ? "connected" : "disconnected";
    await pgPool.query("SELECT 1;");
    res.json({
      status: "ok",
      service: "alert-api",
      timestamp: toIsoString(),
      dependencies: {
        redis: redisStatus,
        timescaledb: "connected"
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    res.status(500).json({
      status: "error",
      message
    });
  }
});

app.get("/markets/current/:marketId", async (req: Request, res: Response) => {
  const { marketId } = req.params;
  const bookmaker = (req.query.bookmaker as string | undefined) ?? "Pinnacle";

  const raw = await redisClient.get(redisKeyForMarket(marketId, bookmaker));
  if (!raw) {
    return res.status(404).json({
      error: "Market not found",
      marketId,
      bookmaker
    });
  }

  const payload = JSON.parse(raw) as CurrentOddsState;
  return res.json(payload);
});

app.get("/markets/history/:marketId", async (req: Request, res: Response) => {
  const { marketId } = req.params;
  const bookmaker = (req.query.bookmaker as string | undefined) ?? "Pinnacle";
  const limit = Number(req.query.limit ?? 100);

  const query = `
    SELECT market_id,
           bookmaker,
           outcome_id,
           price,
           implied_probability,
           delta,
           recorded_at
    FROM odds_history
    WHERE market_id = $1
      AND bookmaker = $2
    ORDER BY recorded_at DESC
    LIMIT $3;
  `;

  const result = await pgPool.query<HistoricalOddsRow>(query, [marketId, bookmaker, limit]);

  return res.json({
    marketId,
    bookmaker,
    count: result.rowCount,
    rows: result.rows
  });
});

app.get("/markets/movers", async (req: Request, res: Response) => {
  const { minutes = "15", limit = "10" } = req.query;
  const lookbackMinutes = Number(minutes);
  const maxRows = Number(limit);

  const query = `
    SELECT market_id,
           bookmaker,
           outcome_id,
           AVG(delta) AS avg_delta,
           MAX(delta) AS max_delta,
           MIN(delta) AS min_delta,
           COUNT(*) AS samples
    FROM odds_history
    WHERE recorded_at >= NOW() - ($1::interval)
    GROUP BY market_id, bookmaker, outcome_id
    ORDER BY ABS(avg_delta) DESC
    LIMIT $2;
  `;

  const intervalLiteral = `${lookbackMinutes} minutes`;
  const result = await pgPool.query(query, [intervalLiteral, maxRows]);

  return res.json({
    windowMinutes: lookbackMinutes,
    rows: result.rows
  });
});

app.use((err: Error, _req: Request, res: Response, _next) => {
  // eslint-disable-next-line no-console
  console.error("[alert-api] Unhandled error:", err);
  res.status(500).json({ error: err.message });
});

const server = app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`[alert-api] listening on port ${PORT}`);
});

async function shutdown(): Promise<void> {
  // eslint-disable-next-line no-console
  console.log("[alert-api] Shutting down...");
  server.close();
  await redisClient.disconnect();
  await pgPool.end();
  process.exit(0);
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("[alert-api] Failed to bootstrap service.", error);
  process.exit(1);
});

process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});

