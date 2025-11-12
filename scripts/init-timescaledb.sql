CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS odds_history (
    market_id TEXT NOT NULL,
    bookmaker TEXT NOT NULL,
    outcome_id TEXT NOT NULL,
    price NUMERIC NOT NULL,
    implied_probability NUMERIC NOT NULL,
    delta NUMERIC NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

SELECT create_hypertable('odds_history', 'recorded_at', if_not_exists => TRUE);

