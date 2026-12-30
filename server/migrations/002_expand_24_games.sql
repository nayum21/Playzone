-- ============================================================================
-- Migration 002: Remove game_type CHECK constraints so all 24+ PlayZone games work
-- Safe to run on an existing PostgreSQL database.
-- ============================================================================

BEGIN;

ALTER TABLE game_rounds DROP CONSTRAINT IF EXISTS game_rounds_game_type_check;
ALTER TABLE bets DROP CONSTRAINT IF EXISTS bets_game_type_check;
ALTER TABLE bets ALTER COLUMN selection TYPE VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_bets_user_game_created
  ON bets (user_id, game_type, created_at DESC);

COMMIT;
