const { query } = require('../config/db');
const { GAMES_CATALOG } = require('../data/gamesCatalog');
const { createHttpError } = require('../utils/validators');

const MIN_PAYOUT_SCALE = 0.5;
const MAX_PAYOUT_SCALE = 1.2;

// Cached runtime state backed by PostgreSQL `game_settings` table.
const gameState = new Map();

for (const game of GAMES_CATALOG) {
  gameState.set(game.id, {
    paused: false,
    payoutScale: 1.0,
    updatedAt: null,
  });
}

function clampPayoutScale(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw createHttpError(400, 'payoutScale must be a valid number between 0.50 and 1.20.');
  }
  const rounded = Math.round(num * 100) / 100;
  if (rounded < MIN_PAYOUT_SCALE || rounded > MAX_PAYOUT_SCALE) {
    throw createHttpError(400, 'payoutScale must be between 0.50 (50%) and 1.20 (120%).');
  }
  return rounded;
}

async function loadGameSettingsFromDb() {
  const res = await query(
    `SELECT game_id, paused, payout_scale, updated_at FROM game_settings`
  );
  for (const row of res.rows) {
    if (gameState.has(row.game_id)) {
      gameState.set(row.game_id, {
        paused: Boolean(row.paused),
        payoutScale: Math.min(
          MAX_PAYOUT_SCALE,
          Math.max(MIN_PAYOUT_SCALE, Number(row.payout_scale) || 1.0)
        ),
        updatedAt: row.updated_at || null,
      });
    }
  }
  console.log(`[DB] Loaded game settings (${res.rowCount} overrides)`);
}

function isGamePaused(gameId) {
  return Boolean(gameState.get(gameId)?.paused);
}

function getGamePayoutScale(gameId) {
  return Number(gameState.get(gameId)?.payoutScale ?? 1.0);
}

/**
 * Shared payout scale helper used by EVERY PlayZone game.
 * - At scale === 1.0 (default): returns exact baseMultiplier (e.g. 2x = ₹200 on ₹100 stake).
 * - When admin configures scale < 1.0 (profit fee) or > 1.0: scales ONLY the profit
 *   portion (baseMultiplier - 1) so the player's returned stake (1x) is never slashed.
 * - Leaves partial-return multipliers (<= 1x, e.g. Plinko 0.5x) untouched.
 */
function applyPayoutScale(gameId, baseMultiplier) {
  const base = Number(baseMultiplier || 0);
  if (!Number.isFinite(base) || base <= 0) return 0;
  const scale = getGamePayoutScale(gameId);
  if (scale === 1 || base <= 1) return Math.round(base * 100) / 100;
  const profit = base - 1;
  return Math.max(1.01, Math.round((1 + profit * scale) * 100) / 100);
}

async function persistGameRow(gameId, { paused, payoutScale }) {
  const res = await query(
    `INSERT INTO game_settings (game_id, paused, payout_scale, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (game_id) DO UPDATE
       SET paused = EXCLUDED.paused,
           payout_scale = EXCLUDED.payout_scale,
           updated_at = NOW()
     RETURNING game_id, paused, payout_scale, updated_at`,
    [gameId, Boolean(paused), payoutScale.toFixed(2)]
  );
  return res.rows[0];
}

async function updateGameSettings(gameId, { paused, payoutScale } = {}) {
  if (!gameState.has(gameId)) {
    throw createHttpError(404, `Unknown game: ${gameId}`);
  }
  const current = gameState.get(gameId);
  const nextPaused = paused !== undefined ? Boolean(paused) : current.paused;
  const nextScale =
    payoutScale !== undefined ? clampPayoutScale(payoutScale) : current.payoutScale;

  // PostgreSQL is the single source of truth: persist FIRST and throw if DB fails
  // (never silently return 200 with in-memory-only changes).
  const saved = await persistGameRow(gameId, {
    paused: nextPaused,
    payoutScale: nextScale,
  });

  const persistedPaused = Boolean(saved.paused);
  const persistedScale = Math.min(
    MAX_PAYOUT_SCALE,
    Math.max(MIN_PAYOUT_SCALE, Number(saved.payout_scale) || 1.0)
  );
  const updatedAt = saved.updated_at;

  gameState.set(gameId, {
    paused: persistedPaused,
    payoutScale: persistedScale,
    updatedAt,
  });

  return {
    id: gameId,
    paused: persistedPaused,
    payoutScale: persistedScale,
    updatedAt,
  };
}

async function setGamePaused(gameId, paused) {
  return updateGameSettings(gameId, { paused });
}

async function bulkUpdateGameSettings({ paused, payoutScale } = {}) {
  const hasPaused = paused !== undefined;
  const hasScale = payoutScale !== undefined;
  if (!hasPaused && !hasScale) {
    throw createHttpError(400, 'Provide paused or payoutScale to update.');
  }
  const safeScale = hasScale ? clampPayoutScale(payoutScale) : undefined;
  const liveGames = GAMES_CATALOG.filter((g) => g.status === 'live');
  const results = [];
  for (const game of liveGames) {
    const updated = await updateGameSettings(game.id, {
      ...(hasPaused ? { paused } : {}),
      ...(hasScale ? { payoutScale: safeScale } : {}),
    });
    results.push({
      id: game.id,
      title: game.title,
      category: game.category,
      ...updated,
    });
  }
  return results;
}

function getAllGameSettings() {
  return GAMES_CATALOG.filter((g) => g.status === 'live').map((g) => {
    const entry = gameState.get(g.id) || { paused: false, payoutScale: 1.0, updatedAt: null };
    return {
      id: g.id,
      title: g.title,
      category: g.category,
      paused: Boolean(entry.paused),
      payoutScale: Number(entry.payoutScale ?? 1.0),
      updatedAt: entry.updatedAt || null,
    };
  });
}

module.exports = {
  MIN_PAYOUT_SCALE,
  MAX_PAYOUT_SCALE,
  loadGameSettingsFromDb,
  isGamePaused,
  getGamePayoutScale,
  applyPayoutScale,
  setGamePaused,
  updateGameSettings,
  bulkUpdateGameSettings,
  getAllGameSettings,
};
