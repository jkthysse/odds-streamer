import cors from "cors";
import dotenv from "dotenv";
import express, { Request, Response } from "express";
import morgan from "morgan";
import { MarketOdds, OutcomeOdds, toIsoString } from "@odds-streamer/shared";

dotenv.config();

const app = express();
const port = Number(process.env.MOCK_API_PORT ?? 4000);

app.use(cors());
app.use(express.json());
app.use(morgan("dev"));

const SPORTS = ["NFL", "NBA", "MLB", "NHL"];
const LEAGUES = ["Premier League", "La Liga", "Serie A", "Bundesliga"];
const BOOKMAKERS = ["Pinnacle", "DraftKings", "FanDuel", "BetMGM"];
const OUTCOME_LABELS = ["Home", "Away", "Draw"];

interface MarketState {
  market: MarketOdds;
}

const marketsCache: Record<string, MarketState> = {};

function randomBetween(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

function generateOutcome(outcomeId: string, label: string): OutcomeOdds {
  const price = Number(randomBetween(1.5, 3.5).toFixed(2));
  const impliedProbability = Number((1 / price).toFixed(4));
  return {
    outcomeId,
    label,
    price,
    impliedProbability
  };
}

function generateMarket(): MarketOdds {
  const sport = SPORTS[Math.floor(Math.random() * SPORTS.length)];
  const league = LEAGUES[Math.floor(Math.random() * LEAGUES.length)];
  const eventId = `evt_${Math.floor(Math.random() * 10_000)}`;
  const bookmaker = BOOKMAKERS[Math.floor(Math.random() * BOOKMAKERS.length)];
  const marketId = `${eventId}_${bookmaker}`.toLowerCase();
  const eventName = `${league} Match ${Math.floor(Math.random() * 100)}`;
  const lastUpdated = toIsoString();

  const outcomes = OUTCOME_LABELS.map((label, index) =>
    generateOutcome(`${marketId}_${index}`, label)
  );

  return {
    marketId,
    sport,
    league,
    eventId,
    eventName,
    bookmaker,
    lastUpdated,
    outcomes
  };
}

function updateMarket(market: MarketOdds): MarketOdds {
  const outcomes = market.outcomes.map((outcome) => {
    const movement = randomBetween(-0.15, 0.15);
    const updatedPrice = Math.max(1.01, Number((outcome.price + movement).toFixed(2)));
    const impliedProbability = Number((1 / updatedPrice).toFixed(4));
    return {
      ...outcome,
      price: updatedPrice,
      impliedProbability
    };
  });

  return {
    ...market,
    lastUpdated: toIsoString(),
    outcomes
  };
}

function getMarkets(count: number): MarketOdds[] {
  const markets: MarketOdds[] = [];

  for (let i = 0; i < count; i += 1) {
    const cacheKey = `market_${i}`;
    if (!marketsCache[cacheKey]) {
      marketsCache[cacheKey] = { market: generateMarket() };
    } else {
      marketsCache[cacheKey] = { market: updateMarket(marketsCache[cacheKey].market) };
    }

    markets.push(marketsCache[cacheKey].market);
  }

  return markets;
}

function shouldRateLimit(): boolean {
  return Math.random() < 0.05;
}

app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok", service: "mock-api", timestamp: toIsoString() });
});

app.get("/markets", (req: Request, res: Response) => {
  if (shouldRateLimit()) {
    return res.status(429).json({
      error: "Rate limit exceeded",
      retryAfterMs: 3000
    });
  }

  const count = Number(req.query.count ?? 20);
  const payload = getMarkets(count);
  return res.json({ markets: payload, generatedAt: toIsoString() });
});

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`[mock-api] listening on port ${port}`);
});

