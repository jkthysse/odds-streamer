export type Bookmaker = "Pinnacle" | "DraftKings" | "FanDuel" | "BetMGM" | string;

export interface OutcomeOdds {
  outcomeId: string;
  label: string;
  price: number;
  impliedProbability: number;
}

export interface MarketOdds {
  marketId: string;
  sport: string;
  league: string;
  eventId: string;
  eventName: string;
  bookmaker: Bookmaker;
  lastUpdated: string;
  outcomes: OutcomeOdds[];
}

export interface NormalizedOddsMessage extends MarketOdds {
  delta: Record<string, number>;
}

export interface CurrentOddsState {
  marketId: string;
  bookmaker: string;
  lastUpdated: string;
  outcomes: Array<{
    outcomeId: string;
    price: number;
  }>;
}

export interface HistoricalOddsRow {
  market_id: string;
  bookmaker: string;
  outcome_id: string;
  price: number;
  implied_probability: number;
  delta: number;
  recorded_at: string;
}

export const RAW_ODDS_TOPIC = "raw_odds_stream";

export function computeDelta(previous: number | undefined, current: number): number {
  if (previous === undefined || Number.isNaN(previous)) {
    return 0;
  }

  return Number((current - previous).toFixed(4));
}

export function toIsoString(date: Date = new Date()): string {
  return date.toISOString();
}

