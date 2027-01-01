const { query, withTransaction } = require('../config/db');
const { GAMES_CATALOG } = require('../data/gamesCatalog');
const { updateGameSettings, loadGameSettingsFromDb } = require('./gameSettings');
const { createHttpError } = require('../utils/validators');

async function logAdminAudit({ gameKey = null, action, details = {}, updatedBy = null }) {
  try {
    await query(
      `INSERT INTO admin_audit_logs (game_key, action, details, updated_by)
       VALUES ($1, $2, $3::jsonb, $4::uuid)`,
      [gameKey, String(action).slice(0, 60), JSON.stringify(details), updatedBy || null]
    );
  } catch (err) {
    console.warn('[GameRegistry] Audit log failed:', err.message);
  }
}

const TIMED_LIVE_GAMES = new Set([
  'colour_prediction',
  'dragon_tiger',
  'andar_bahar',
  'seven_up_down',
  'dice',
  'baccarat',
  'roulette',
]);

const VALID_STATUSES = new Set(['LIVE', 'MAINTENANCE']);
const VALID_MODES = new Set(['AUTO_RNG', 'HOUSE_EDGE', 'MANUAL']);

// In-memory read-through cache synchronized strictly with PostgreSQL `game_configs`
const registryCache = new Map();

function defaultConfigFor(game) {
  return {
    game_id: game.id,
    title: game.title,
    category: game.category,
    status: 'LIVE',
    min_bet: 1,
    max_bet: 100000,
    payout_scale: 1.0,
    platform_fee_pct: 0,
    target_rtp: 92,
    result_mode: 'AUTO_RNG',
    isTimedLive: TIMED_LIVE_GAMES.has(game.id),
    maxMultiplier: game.maxMultiplier || '2x',
    updated_by: null,
    updated_at: null,
  };
}

for (const g of GAMES_CATALOG) {
  registryCache.set(g.id, defaultConfigFor(g));
}

function rowToConfig(row, catalogMeta) {
  return {
    game_id: row.game_id,
    title: row.title || catalogMeta?.title || row.game_id,
    category: row.category || catalogMeta?.category || 'arcade_sports',
    status: VALID_STATUSES.has(row.status) ? row.status : 'LIVE',
    min_bet: Number(row.min_bet ?? 1),
    max_bet: Number(row.max_bet ?? 100000),
    payout_scale: Number(row.payout_scale ?? 1.0),
    platform_fee_pct: Number(row.platform_fee_pct ?? 0),
    target_rtp: Number(row.target_rtp ?? 92),
    result_mode: VALID_MODES.has(row.result_mode) ? row.result_mode : 'AUTO_RNG',
    isTimedLive: TIMED_LIVE_GAMES.has(row.game_id),
    maxMultiplier: catalogMeta?.maxMultiplier || '2x',
    updated_by: row.updated_by || null,
    updated_at: row.updated_at || null,
  };
}

/**
 * Seed any missing games into PostgreSQL `game_configs` using ON CONFLICT DO NOTHING
 * (never overwrites existing admin edits), then hydrate the cache from DB.
 */
async function seedAndLoadGameConfigs() {
  for (const g of GAMES_CATALOG) {
    await query(
      `INSERT INTO game_configs (game_id, title, category)
       VALUES ($1, $2, $3)
       ON CONFLICT (game_id) DO NOTHING`,
      [g.id, g.title, g.category]
    );
  }

  const res = await query(`SELECT * FROM game_configs`);
  const catalogMap = new Map(GAMES_CATALOG.map((g) => [g.id, g]));
  for (const row of res.rows) {
    if (catalogMap.has(row.game_id)) {
      registryCache.set(row.game_id, rowToConfig(row, catalogMap.get(row.game_id)));
    }
  }
  console.log(`[DB] Game registry ready (${res.rowCount}/${GAMES_CATALOG.length} games loaded)`);
}

function getGameConfig(gameId) {
  return registryCache.get(gameId) || null;
}

function getAllGameConfigs() {
  return GAMES_CATALOG.map((g) => registryCache.get(g.id) || defaultConfigFor(g));
}

function getPlatformFeePct(gameId) {
  const cfg = registryCache.get(gameId);
  return Number(cfg?.platform_fee_pct || 0);
}

/**
 * Strictly enforce Maintenance status and [min_bet, max_bet] stake limits server-side.
 */
function assertGameBetAllowed(gameId, rawStake) {
  const cfg = registryCache.get(gameId);
  if (!cfg) return;
  if (cfg.status !== 'LIVE') {
    throw createHttpError(403, `${cfg.title} is currently under maintenance. Please try again later.`);
  }
  const stake = Number(rawStake);
  if (!Number.isFinite(stake) || stake <= 0) {
    throw createHttpError(400, 'Enter a valid positive bet amount.');
  }
  if (stake < cfg.min_bet) {
    throw createHttpError(400, `Minimum bet for ${cfg.title} is ₹${cfg.min_bet}.`);
  }
  if (stake > cfg.max_bet) {
    throw createHttpError(400, `Maximum bet for ${cfg.title} is ₹${cfg.max_bet.toLocaleString()}.`);
  }
}

/**
 * Apply configured platform fee strictly on winning PROFIT (payout - stake),
 * never slashing the player's returned stake.
 */
function applyPlatformFee(gameId, stake, grossPayout) {
  const feePct = getPlatformFeePct(gameId);
  if (!feePct || feePct <= 0 || grossPayout <= stake) return grossPayout;
  const profit = grossPayout - stake;
  const fee = Math.round(profit * (feePct / 100) * 100) / 100;
  return Math.max(stake, Math.round((grossPayout - fee) * 100) / 100);
}

function validatePatch(current, patch = {}) {
  const nextStatus =
    patch.status !== undefined
      ? String(patch.status).toUpperCase()
      : current.status;
  if (!VALID_STATUSES.has(nextStatus)) {
    throw createHttpError(400, 'Status must be LIVE or MAINTENANCE.');
  }

  const nextMin =
    patch.min_bet !== undefined ? Number(patch.min_bet) : current.min_bet;
  const nextMax =
    patch.max_bet !== undefined ? Number(patch.max_bet) : current.max_bet;
  if (!Number.isFinite(nextMin) || nextMin <= 0) {
    throw createHttpError(400, 'Min bet must be a positive number.');
  }
  if (!Number.isFinite(nextMax) || nextMax < nextMin) {
    throw createHttpError(400, 'Max bet must be greater than or equal to Min bet.');
  }

  const nextScale =
    patch.payout_scale !== undefined
      ? Math.round(Number(patch.payout_scale) * 100) / 100
      : current.payout_scale;
  if (!Number.isFinite(nextScale) || nextScale < 0.5 || nextScale > 1.2) {
    throw createHttpError(400, 'Payout scale must be between 0.50 and 1.20.');
  }

  const nextFee =
    patch.platform_fee_pct !== undefined
      ? Math.round(Number(patch.platform_fee_pct) * 100) / 100
      : current.platform_fee_pct;
  if (!Number.isFinite(nextFee) || nextFee < 0 || nextFee > 25) {
    throw createHttpError(400, 'Platform fee must be between 0% and 25%.');
  }

  const nextRtp =
    patch.target_rtp !== undefined
      ? Math.round(Number(patch.target_rtp) * 100) / 100
      : current.target_rtp;
  if (!Number.isFinite(nextRtp) || nextRtp < 50 || nextRtp > 98) {
    throw createHttpError(400, 'Target RTP must be between 50% and 98%.');
  }

  const nextMode =
    patch.result_mode !== undefined
      ? String(patch.result_mode).toUpperCase()
      : current.result_mode;
  if (!VALID_MODES.has(nextMode)) {
    throw createHttpError(400, 'Result mode must be AUTO_RNG, HOUSE_EDGE, or MANUAL.');
  }

  return {
    status: nextStatus,
    min_bet: Math.round(nextMin * 100) / 100,
    max_bet: Math.round(nextMax * 100) / 100,
    payout_scale: nextScale,
    platform_fee_pct: nextFee,
    target_rtp: nextRtp,
    result_mode: nextMode,
  };
}

async function updateGameConfig(gameId, patch = {}, adminId = null) {
  const catalogMeta = GAMES_CATALOG.find((g) => g.id === gameId);
  if (!catalogMeta) {
    throw createHttpError(404, `Unknown game ID: ${gameId}`);
  }
  const current = registryCache.get(gameId) || defaultConfigFor(catalogMeta);
  const next = validatePatch(current, patch);

  const res = await query(
    `INSERT INTO game_configs
       (game_id, title, category, status, min_bet, max_bet, payout_scale, platform_fee_pct, target_rtp, result_mode, updated_by, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::uuid, NOW())
     ON CONFLICT (game_id) DO UPDATE SET
       status = EXCLUDED.status,
       min_bet = EXCLUDED.min_bet,
       max_bet = EXCLUDED.max_bet,
       payout_scale = EXCLUDED.payout_scale,
       platform_fee_pct = EXCLUDED.platform_fee_pct,
       target_rtp = EXCLUDED.target_rtp,
       result_mode = EXCLUDED.result_mode,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING *`,
    [
      gameId,
      catalogMeta.title,
      catalogMeta.category,
      next.status,
      next.min_bet.toFixed(2),
      next.max_bet.toFixed(2),
      next.payout_scale.toFixed(2),
      next.platform_fee_pct.toFixed(2),
      next.target_rtp.toFixed(2),
      next.result_mode,
      adminId || null,
    ]
  );

  const saved = rowToConfig(res.rows[0], catalogMeta);
  registryCache.set(gameId, saved);

  // Mirror status & payout_scale to legacy `game_settings` cache/table for 100% consistency
  await updateGameSettings(gameId, {
    paused: saved.status !== 'LIVE',
    payoutScale: saved.payout_scale,
  }).catch(() => {});

  await logAdminAudit({
    gameKey: gameId,
    action: 'UPDATE_GAME_CONFIG',
    details: { before: current, after: saved },
    updatedBy: adminId,
  });

  return saved;
}

async function bulkUpdateGameConfigs(items = [], adminId = null) {
  if (!Array.isArray(items) || items.length === 0) {
    throw createHttpError(400, 'Provide an array of game configs to save.');
  }
  const catalogMap = new Map(GAMES_CATALOG.map((g) => [g.id, g]));
  const updated = [];

  await withTransaction(async (client) => {
    for (const item of items) {
      const gameId = String(item?.game_id || item?.id || '').trim();
      const catalogMeta = catalogMap.get(gameId);
      if (!catalogMeta) continue;
      const current = registryCache.get(gameId) || defaultConfigFor(catalogMeta);
      const next = validatePatch(current, item);

      const res = await client.query(
        `INSERT INTO game_configs
           (game_id, title, category, status, min_bet, max_bet, payout_scale, platform_fee_pct, target_rtp, result_mode, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::uuid, NOW())
         ON CONFLICT (game_id) DO UPDATE SET
           status = EXCLUDED.status,
           min_bet = EXCLUDED.min_bet,
           max_bet = EXCLUDED.max_bet,
           payout_scale = EXCLUDED.payout_scale,
           platform_fee_pct = EXCLUDED.platform_fee_pct,
           target_rtp = EXCLUDED.target_rtp,
           result_mode = EXCLUDED.result_mode,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
         RETURNING *`,
        [
          gameId,
          catalogMeta.title,
          catalogMeta.category,
          next.status,
          next.min_bet.toFixed(2),
          next.max_bet.toFixed(2),
          next.payout_scale.toFixed(2),
          next.platform_fee_pct.toFixed(2),
          next.target_rtp.toFixed(2),
          next.result_mode,
          adminId || null,
        ]
      );
      const saved = rowToConfig(res.rows[0], catalogMeta);
      updated.push(saved);

      await client.query(
        `INSERT INTO game_settings (game_id, paused, payout_scale, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (game_id) DO UPDATE SET
           paused = EXCLUDED.paused,
           payout_scale = EXCLUDED.payout_scale,
           updated_at = NOW()`,
        [gameId, saved.status !== 'LIVE', saved.payout_scale.toFixed(2)]
      );
    }
  });

  for (const s of updated) {
    registryCache.set(s.game_id, s);
  }
  await loadGameSettingsFromDb().catch(() => {});

  await logAdminAudit({
    gameKey: null,
    action: 'BULK_SAVE_GAME_CONFIGS',
    details: { count: updated.length },
    updatedBy: adminId,
  });

  return updated;
}

module.exports = {
  TIMED_LIVE_GAMES,
  seedAndLoadGameConfigs,
  getGameConfig,
  getAllGameConfigs,
  getPlatformFeePct,
  assertGameBetAllowed,
  applyPlatformFee,
  updateGameConfig,
  bulkUpdateGameConfigs,
};
