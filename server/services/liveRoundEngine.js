const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { getAppSetting, setAppSetting } = require('./appSettingsService');
const { getGamePayoutScale } = require('./gameSettings');
const { createShuffledDeck } = require('./deckUtils');
const { playBaccaratRound } = require('./baccaratUtils');
const { getRouletteColor } = require('./batch2Configs');
const { scheduleReferralCheck } = require('./referralService');
const { createHttpError } = require('../utils/validators');

const CONFIGS_SETTINGS_KEY = 'live_table_configs';
const HISTORY_LIMIT = 15;
const VALID_MODES = new Set(['AUTO_RNG', 'HOUSE_EDGE', 'MANUAL']);

const TABLE_DEFINITIONS = {
  dragon_tiger: {
    key: 'dragon_tiger',
    title: 'Dragon Tiger',
    defaultBetting: 25,
    defaultLock: 5,
    defaultResult: 5,
    options: [
      { id: 'dragon', label: 'Dragon', mult: 2.0 },
      { id: 'tie', label: 'Tie', mult: 8.0 },
      { id: 'tiger', label: 'Tiger', mult: 2.0 },
    ],
    manualChoices: [
      { id: 'dragon', label: 'Dragon Win' },
      { id: 'tie', label: 'Tie' },
      { id: 'tiger', label: 'Tiger Win' },
    ],
  },
  andar_bahar: {
    key: 'andar_bahar',
    title: 'Andar Bahar',
    defaultBetting: 25,
    defaultLock: 5,
    defaultResult: 5,
    options: [
      { id: 'andar', label: 'Andar', mult: 1.9 },
      { id: 'bahar', label: 'Bahar', mult: 2.0 },
    ],
    manualChoices: [
      { id: 'andar', label: 'Andar Win' },
      { id: 'bahar', label: 'Bahar Win' },
    ],
  },
  seven_up_down: {
    key: 'seven_up_down',
    title: '7 Up 7 Down',
    defaultBetting: 20,
    defaultLock: 5,
    defaultResult: 5,
    options: [
      { id: 'down', label: '7 Down (2–6)', mult: 2.0 },
      { id: 'seven', label: 'Lucky 7', mult: 5.0 },
      { id: 'up', label: '7 Up (8–12)', mult: 2.0 },
    ],
    manualChoices: [
      { id: 'down', label: '7 Down' },
      { id: 'seven', label: 'Lucky 7' },
      { id: 'up', label: '7 Up' },
    ],
  },
  dice: {
    key: 'dice',
    title: 'Dice Live',
    defaultBetting: 20,
    defaultLock: 5,
    defaultResult: 5,
    options: [
      { id: 'under', label: 'Under 50', mult: 1.9 },
      { id: 'over', label: 'Over 50', mult: 1.9 },
    ],
    manualChoices: [
      { id: 'under', label: 'Under 50' },
      { id: 'over', label: 'Over 50' },
    ],
  },
  baccarat: {
    key: 'baccarat',
    title: 'Baccarat',
    defaultBetting: 25,
    defaultLock: 5,
    defaultResult: 5,
    options: [
      { id: 'player', label: 'Player', mult: 2.0 },
      { id: 'tie', label: 'Tie', mult: 9.0 },
      { id: 'banker', label: 'Banker', mult: 1.95 },
    ],
    manualChoices: [
      { id: 'player', label: 'Player Win' },
      { id: 'tie', label: 'Tie' },
      { id: 'banker', label: 'Banker Win' },
    ],
  },
  roulette: {
    key: 'roulette',
    title: 'Roulette',
    defaultBetting: 30,
    defaultLock: 5,
    defaultResult: 5,
    options: [
      { id: 'red', label: 'Red', mult: 2.0 },
      { id: 'green', label: 'Zero (0)', mult: 14.0 },
      { id: 'black', label: 'Black', mult: 2.0 },
    ],
    manualChoices: [
      { id: 'red', label: 'Red' },
      { id: 'black', label: 'Black' },
      { id: 'green', label: 'Zero (0)' },
    ],
  },
};

const GAME_KEYS = Object.keys(TABLE_DEFINITIONS);

function makeRoundCode(gameKey) {
  const prefix = gameKey
    .split('_')
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  const now = Math.floor(Date.now() / 1000);
  return `${prefix}-${String(now).slice(-5)}`;
}

function defaultConfigFor(def) {
  return {
    timerEnabled: true,
    bettingDuration: def.defaultBetting,
    lockDuration: def.defaultLock,
    resultDuration: def.defaultResult,
    mode: 'AUTO_RNG', // 'AUTO_RNG' | 'HOUSE_EDGE' | 'MANUAL'
    targetRtp: 92, // 50..98% used in HOUSE_EDGE mode
    paused: false,
  };
}

function sanitizeConfig(def, raw = {}) {
  const base = defaultConfigFor(def);
  const clampInt = (v, min, max, fb) => {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return fb;
    return Math.max(min, Math.min(max, n));
  };
  return {
    timerEnabled: raw.timerEnabled !== undefined ? Boolean(raw.timerEnabled) : base.timerEnabled,
    bettingDuration: clampInt(raw.bettingDuration, 10, 180, base.bettingDuration),
    lockDuration: clampInt(raw.lockDuration, 2, 20, base.lockDuration),
    resultDuration: clampInt(raw.resultDuration, 3, 20, base.resultDuration),
    mode: VALID_MODES.has(String(raw.mode || '').toUpperCase())
      ? String(raw.mode).toUpperCase()
      : base.mode,
    targetRtp: clampInt(raw.targetRtp, 50, 98, base.targetRtp),
    paused: Boolean(raw.paused),
  };
}

function generateOutcome(gameKey, forcedSide = null) {
  if (gameKey === 'dragon_tiger') {
    for (let attempt = 0; attempt < 240; attempt += 1) {
      const deck = createShuffledDeck();
      const dragonCard = deck[0];
      const tigerCard = deck[1];
      const winner =
        dragonCard.value > tigerCard.value
          ? 'dragon'
          : tigerCard.value > dragonCard.value
            ? 'tiger'
            : 'tie';
      if (!forcedSide || winner === forcedSide) {
        return { winner, dragonCard, tigerCard };
      }
    }
    const deck = createShuffledDeck();
    const forcedCard = { ...deck[0] };
    return {
      winner: forcedSide || 'dragon',
      dragonCard: forcedSide === 'tie' ? forcedCard : deck[0],
      tigerCard: forcedSide === 'tie' ? forcedCard : deck[1],
    };
  }

  if (gameKey === 'andar_bahar') {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const deck = createShuffledDeck();
      const jokerCard = deck[0];
      const sequence = [];
      let winner = 'andar';
      for (let i = 1; i < deck.length; i += 1) {
        const card = deck[i];
        const side = i % 2 === 1 ? 'andar' : 'bahar';
        const matched = card.value === jokerCard.value;
        sequence.push({ side, card, matched });
        if (matched) {
          winner = side;
          break;
        }
      }
      if (!forcedSide || winner === forcedSide) {
        return { winner, jokerCard, cardsDealt: sequence.length, sequence };
      }
    }
  }

  if (gameKey === 'seven_up_down') {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const die1 = crypto.randomInt(1, 7);
      const die2 = crypto.randomInt(1, 7);
      const total = die1 + die2;
      const winner = total < 7 ? 'down' : total === 7 ? 'seven' : 'up';
      if (!forcedSide || winner === forcedSide) {
        return { winner, die1, die2, total, bucket: winner };
      }
    }
    return { winner: 'seven', die1: 3, die2: 4, total: 7, bucket: 'seven' };
  }

  if (gameKey === 'dice') {
    if (forcedSide === 'under') {
      const roll = crypto.randomInt(0, 5000) / 100;
      return { winner: 'under', roll };
    }
    if (forcedSide === 'over') {
      const roll = 50 + crypto.randomInt(1, 5000) / 100;
      return { winner: 'over', roll };
    }
    const roll = crypto.randomInt(0, 10000) / 100;
    return { winner: roll >= 50 ? 'over' : 'under', roll };
  }

  if (gameKey === 'baccarat') {
    for (let attempt = 0; attempt < 150; attempt += 1) {
      const dealt = playBaccaratRound();
      if (!forcedSide || dealt.winner === forcedSide) {
        return dealt;
      }
    }
    return playBaccaratRound();
  }

  if (gameKey === 'roulette') {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const winningNumber = crypto.randomInt(0, 37);
      const winningColor = getRouletteColor(winningNumber);
      if (!forcedSide || winningColor === forcedSide) {
        return { winner: winningColor, winningNumber, winningColor };
      }
    }
    return { winner: 'green', winningNumber: 0, winningColor: 'green' };
  }

  return { winner: forcedSide || 'win' };
}

function evaluateBet(gameKey, selection, stake, resultData) {
  const def = TABLE_DEFINITIONS[gameKey];
  const sel = String(selection || '').toLowerCase();
  const winner = String(resultData?.winner || '').toLowerCase();
  const scale = getGamePayoutScale(gameKey);

  // Tie refunds for Dragon Tiger & Baccarat when player picked a side
  if (
    (gameKey === 'dragon_tiger' || gameKey === 'baccarat') &&
    winner === 'tie' &&
    sel !== 'tie'
  ) {
    return { status: 'refunded', multiplier: 1, payout: roundMoney(stake) };
  }

  if (sel === winner) {
    const opt = def.options.find((o) => o.id === sel);
    const baseMult = opt ? opt.mult : 2.0;
    const effective =
      scale !== 1 ? Math.max(0.1, Math.round(baseMult * scale * 100) / 100) : baseMult;
    return { status: 'won', multiplier: effective, payout: roundMoney(stake * effective) };
  }

  return { status: 'lost', multiplier: 0, payout: 0 };
}

function pickHouseEdgeSide(gameKey, exposureBySide, targetRtpPct) {
  const def = TABLE_DEFINITIONS[gameKey];
  const totalStaked = Object.values(exposureBySide).reduce((sum, v) => sum + Number(v || 0), 0);
  if (totalStaked <= 0) return null; // No bets -> fair RNG

  const maxDesiredPayout = totalStaked * (Math.max(50, Math.min(98, targetRtpPct)) / 100);
  const candidates = def.options.map((opt) => {
    const sideStake = Number(exposureBySide[opt.id] || 0);
    const liability = sideStake * opt.mult;
    return { id: opt.id, liability };
  });

  // Prefer outcomes keeping liability <= target RTP exposure, weighted slightly random
  const profitable = candidates.filter((c) => c.liability <= maxDesiredPayout);
  const pool = profitable.length > 0 ? profitable : [candidates.sort((a, b) => a.liability - b.liability)[0]];
  return pool[crypto.randomInt(0, pool.length)].id;
}

async function logAdminAudit({ gameKey = null, action, details = {}, updatedBy = null }) {
  try {
    await query(
      `INSERT INTO admin_audit_logs (game_key, action, details, updated_by)
       VALUES ($1, $2, $3::jsonb, $4::uuid)`,
      [gameKey, String(action).slice(0, 60), JSON.stringify(details), updatedBy || null]
    );
  } catch (err) {
    console.warn('[LiveRounds] Audit log failed:', err.message);
  }
}

async function getRecentAuditLogs(limit = 40) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 40));
  const res = await query(
    `SELECT a.id, a.game_key, a.action, a.details, a.updated_by, a.created_at,
            u.username AS admin_username
       FROM admin_audit_logs a
       LEFT JOIN users u ON u.id = a.updated_by
      ORDER BY a.created_at DESC
      LIMIT $1`,
    [safeLimit]
  );
  return res.rows;
}

function createLiveRoundEngine(io) {
  const tables = new Map();
  let intervalHandle = null;
  let dbReady = false;

  for (const key of GAME_KEYS) {
    const def = TABLE_DEFINITIONS[key];
    tables.set(key, {
      key,
      def,
      config: defaultConfigFor(def),
      roundId: null,
      roundCode: makeRoundCode(key),
      status: 'BETTING', // 'BETTING' | 'LOCKED' | 'RESULT'
      secondsLeft: def.defaultBetting,
      endsAt: Date.now() + def.defaultBetting * 1000,
      manualOverride: null, // { selection, setBy, setAt }
      lastResult: null,
      history: [],
      distribution: {},
      totalBets: 0,
      totalStake: 0,
      busy: false,
    });
  }

  function buildEmptyDist(def) {
    const dist = {};
    for (const o of def.options) {
      dist[o.id] = { count: 0, amount: 0 };
    }
    return dist;
  }

  function getPublicSnapshot(gameKey) {
    const t = tables.get(gameKey);
    if (!t) return null;
    return {
      gameKey: t.key,
      title: t.def.title,
      roundId: t.roundId,
      roundCode: t.roundCode,
      status: t.config.paused ? 'PAUSED' : t.status,
      secondsLeft: Math.max(0, t.secondsLeft),
      endsAt: new Date(t.endsAt).toISOString(),
      serverTime: new Date().toISOString(),
      timerEnabled: Boolean(t.config.timerEnabled),
      paused: Boolean(t.config.paused),
      bettingDuration: t.config.bettingDuration,
      lockDuration: t.config.lockDuration,
      resultDuration: t.config.resultDuration,
      options: t.def.options,
      lastResult: t.lastResult,
      history: t.history,
      totalBets: t.totalBets,
      totalStake: t.totalStake,
      distribution: t.distribution,
      dbConnected: dbReady,
    };
  }

  function getAdminSnapshot(gameKey) {
    const t = tables.get(gameKey);
    if (!t) return null;
    return {
      ...getPublicSnapshot(gameKey),
      config: { ...t.config },
      manualOverride: t.manualOverride,
      manualChoices: t.def.manualChoices,
    };
  }

  function getAllPublicSnapshots() {
    return GAME_KEYS.map((k) => getPublicSnapshot(k));
  }

  function getAllAdminSnapshots() {
    return GAME_KEYS.map((k) => getAdminSnapshot(k));
  }

  function emitTableState(t) {
    const snap = getPublicSnapshot(t.key);
    io.to(`live:${t.key}`).emit('live_table:state', snap);
    io.to('admin').emit('admin:live_table_update', getAdminSnapshot(t.key));
  }

  async function refreshDistribution(t) {
    const dist = buildEmptyDist(t.def);
    let totalBets = 0;
    let totalStake = 0;
    if (t.roundId && dbReady) {
      try {
        const res = await query(
          `SELECT LOWER(selection) AS sel,
                  COUNT(*)::int AS cnt,
                  COALESCE(SUM(stake), 0)::numeric(12,2) AS amt
             FROM bets
            WHERE round_id = $1::uuid AND status = 'placed'
            GROUP BY LOWER(selection)`,
          [t.roundId]
        );
        for (const r of res.rows) {
          const count = Number(r.cnt || 0);
          const amount = roundMoney(r.amt || 0);
          totalBets += count;
          totalStake = roundMoney(totalStake + amount);
          if (dist[r.sel]) dist[r.sel] = { count, amount };
        }
      } catch {
        // ignore transient read error
      }
    }
    t.distribution = dist;
    t.totalBets = totalBets;
    t.totalStake = totalStake;
  }

  async function loadConfigsFromDb() {
    try {
      const saved = await getAppSetting(CONFIGS_SETTINGS_KEY, null);
      if (saved && typeof saved === 'object') {
        for (const key of GAME_KEYS) {
          if (saved[key]) {
            const t = tables.get(key);
            t.config = sanitizeConfig(t.def, saved[key]);
          }
        }
      }
      dbReady = true;
      console.log('[LiveRounds] Loaded persistent timer configs from app_settings');
    } catch (err) {
      dbReady = false;
      console.warn('[LiveRounds] Could not load configs:', err.message);
    }
  }

  async function persistAllConfigs(updatedBy = null) {
    const payload = {};
    for (const [k, t] of tables.entries()) {
      payload[k] = t.config;
    }
    await setAppSetting(CONFIGS_SETTINGS_KEY, payload, updatedBy);
  }

  async function loadHistoryForTable(t) {
    if (!dbReady) return;
    try {
      const res = await query(
        `SELECT id, round_code, result_data, mode_used, created_at
           FROM live_table_rounds
          WHERE game_key = $1 AND settled = true
          ORDER BY created_at DESC
          LIMIT $2`,
        [t.key, HISTORY_LIMIT]
      );
      t.history = res.rows.map((r) => ({
        roundId: r.id,
        roundCode: r.round_code,
        winner: r.result_data?.winner || null,
        resultData: r.result_data || {},
        timestamp: r.created_at,
      }));
      t.lastResult = t.history[0] || null;
    } catch {
      // ignore if table not ready yet
    }
  }

  async function openNewRound(t) {
    const totalBetSec = t.config.bettingDuration;
    t.roundCode = makeRoundCode(t.key);
    t.status = 'BETTING';
    t.secondsLeft = totalBetSec;
    t.endsAt = Date.now() + totalBetSec * 1000;
    t.manualOverride = null;
    t.distribution = buildEmptyDist(t.def);
    t.totalBets = 0;
    t.totalStake = 0;

    if (dbReady) {
      try {
        const roundId = crypto.randomUUID();
        await withTransaction(async (client) => {
          await client.query(
            `INSERT INTO game_rounds (id, game_type, result_data, status)
             VALUES ($1::uuid, $2, $3::jsonb, 'open')`,
            [roundId, t.key, JSON.stringify({ roundCode: t.roundCode, liveTable: true })]
          );
          await client.query(
            `INSERT INTO live_table_rounds (id, game_key, round_code, status, mode_used, ends_at, settled)
             VALUES ($1::uuid, $2, $3, 'BETTING', $4, to_timestamp($5 / 1000.0), false)`,
            [roundId, t.key, t.roundCode, t.config.mode, t.endsAt]
          );
        });
        t.roundId = roundId;
      } catch (err) {
        t.roundId = null;
        console.warn(`[LiveRounds:${t.key}] Failed to open round:`, err.message);
      }
    }

    emitTableState(t);
  }

  async function transitionToLocked(t) {
    t.status = 'LOCKED';
    t.secondsLeft = t.config.lockDuration;
    t.endsAt = Date.now() + t.config.lockDuration * 1000;

    if (t.roundId && dbReady) {
      try {
        await query(
          `UPDATE game_rounds SET status = 'locked' WHERE id = $1::uuid AND status = 'open'`,
          [t.roundId]
        );
        await query(
          `UPDATE live_table_rounds
              SET status = 'LOCKED', ends_at = to_timestamp($2 / 1000.0)
            WHERE id = $1::uuid AND settled = false`,
          [t.roundId, t.endsAt]
        );
      } catch (err) {
        console.warn(`[LiveRounds:${t.key}] Lock update failed:`, err.message);
      }
    }

    emitTableState(t);
  }

  async function settleAndReveal(t) {
    t.status = 'RESULT';
    t.secondsLeft = t.config.resultDuration;
    t.endsAt = Date.now() + t.config.resultDuration * 1000;

    await refreshDistribution(t);

    let modeUsed = t.config.mode;
    let forcedSide = null;

    if (t.manualOverride?.selection) {
      forcedSide = t.manualOverride.selection;
      modeUsed = 'MANUAL';
    } else if (t.config.mode === 'HOUSE_EDGE') {
      const exposure = {};
      for (const [k, v] of Object.entries(t.distribution)) {
        exposure[k] = Number(v?.amount || 0);
      }
      forcedSide = pickHouseEdgeSide(t.key, exposure, t.config.targetRtp);
    }

    const resultData = generateOutcome(t.key, forcedSide);
    const settledAt = new Date().toISOString();
    const fullResultData = {
      ...resultData,
      roundCode: t.roundCode,
      modeUsed,
      settledAt,
    };

    const userSummaries = new Map();

    if (t.roundId && dbReady) {
      try {
        await withTransaction(async (client) => {
          const checkRes = await client.query(
            `SELECT settled FROM live_table_rounds WHERE id = $1::uuid FOR UPDATE`,
            [t.roundId]
          );
          if (!checkRes.rows[0] || checkRes.rows[0].settled) return;

          await client.query(
            `UPDATE live_table_rounds
                SET status = 'RESULT',
                    mode_used = $2,
                    result_data = $3::jsonb,
                    ends_at = to_timestamp($4 / 1000.0),
                    settled = true
              WHERE id = $1::uuid`,
            [t.roundId, modeUsed, JSON.stringify(fullResultData), t.endsAt]
          );

          await client.query(
            `UPDATE game_rounds
                SET status = 'settled',
                    result_data = $2::jsonb
              WHERE id = $1::uuid`,
            [t.roundId, JSON.stringify(fullResultData)]
          );

          const betsRes = await client.query(
            `SELECT id, user_id, selection, stake
               FROM bets
              WHERE round_id = $1::uuid
                AND status = 'placed'
              FOR UPDATE`,
            [t.roundId]
          );

          for (const bet of betsRes.rows) {
            const stake = roundMoney(bet.stake);
            const ev = evaluateBet(t.key, bet.selection, stake, resultData);

            await client.query(
              `UPDATE bets SET status = $1, payout = $2 WHERE id = $3::uuid`,
              [ev.status, ev.payout.toFixed(2), bet.id]
            );

            const summary = userSummaries.get(bet.user_id) || {
              betsCount: 0,
              totalStake: 0,
              totalPayout: 0,
              latestBalance: null,
            };
            summary.betsCount += 1;
            summary.totalStake = roundMoney(summary.totalStake + stake);
            summary.totalPayout = roundMoney(summary.totalPayout + ev.payout);

            if (ev.payout > 0) {
              const txType = ev.status === 'refunded' ? 'refund' : 'win';
              const creditRes = await executeAtomicWalletTransaction({
                userId: bet.user_id,
                type: txType,
                amountDelta: ev.payout,
                referenceId: `${txType}-bet-${bet.id}`,
                allowBanned: true,
                client,
              });
              summary.latestBalance = creditRes.balance;
            }
            userSummaries.set(bet.user_id, summary);
          }
        });
      } catch (err) {
        console.error(`[LiveRounds:${t.key}] Settlement failed:`, err.message);
      }
    }

    const resultEntry = {
      roundId: t.roundId,
      roundCode: t.roundCode,
      winner: resultData.winner,
      resultData: fullResultData,
      timestamp: settledAt,
    };
    t.lastResult = resultEntry;
    t.history = [resultEntry, ...t.history].slice(0, HISTORY_LIMIT);
    t.manualOverride = null;

    io.to(`live:${t.key}`).emit('live_table:result', {
      gameKey: t.key,
      ...resultEntry,
      history: t.history,
    });
    emitTableState(t);

    for (const [userId, summary] of userSummaries.entries()) {
      const room = `user:${userId}`;
      io.to(room).emit('live_table:my_result', {
        gameKey: t.key,
        ...resultEntry,
        betsCount: summary.betsCount,
        totalStake: summary.totalStake,
        totalPayout: summary.totalPayout,
        balance: summary.latestBalance,
      });
      if (summary.latestBalance !== null) {
        io.to(room).emit('wallet:update', { balance: Number(summary.latestBalance) });
      }
    }
  }

  async function placeBet({ gameKey, userId, selection, stake, roundId }) {
    const t = tables.get(gameKey);
    if (!t) throw createHttpError(404, `Unknown live table: ${gameKey}`);
    if (!t.config.timerEnabled) {
      throw createHttpError(409, 'Timer mode is disabled for this game.');
    }
    if (t.config.paused) {
      throw createHttpError(403, `${t.def.title} is temporarily paused by admin.`);
    }
    if (t.status !== 'BETTING') {
      throw createHttpError(409, 'Betting is closed for this round. Wait for next round.');
    }
    if (!t.roundId || !dbReady) {
      throw createHttpError(503, 'Database unavailable.');
    }
    if (roundId && roundId !== t.roundId) {
      throw createHttpError(409, 'Round rolled over. Please place your bet on the new round.');
    }

    const sel = String(selection || '').trim().toLowerCase();
    const valid = t.def.options.some((o) => o.id === sel);
    if (!valid) {
      throw createHttpError(
        400,
        `Selection must be one of: ${t.def.options.map((o) => o.id).join(', ')}.`
      );
    }

    const amount = roundMoney(stake);
    if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
      throw createHttpError(400, 'Stake must be between 1 and 100,000.');
    }

    const betId = crypto.randomUUID();
    const result = await withTransaction(async (client) => {
      const roundCheck = await client.query(
        `SELECT status, settled FROM live_table_rounds WHERE id = $1::uuid FOR SHARE`,
        [t.roundId]
      );
      if (!roundCheck.rows[0] || roundCheck.rows[0].status !== 'BETTING' || roundCheck.rows[0].settled) {
        throw createHttpError(409, 'Betting is closed for this round.');
      }

      const debitRes = await executeAtomicWalletTransaction({
        userId,
        type: 'bet',
        amountDelta: -amount,
        referenceId: `bet-${betId}`,
        client,
      });

      const betRes = await client.query(
        `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::numeric, 0, 'placed')
         RETURNING id, round_id, game_type, selection, stake, payout, status, created_at`,
        [betId, userId, t.roundId, t.key, sel, amount.toFixed(2)]
      );

      return {
        bet: {
          ...betRes.rows[0],
          stake: Number(betRes.rows[0].stake),
          payout: Number(betRes.rows[0].payout),
        },
        balance: debitRes.balance,
        transaction: debitRes.transaction,
      };
    });

    io.to(`user:${userId}`).emit('wallet:update', {
      balance: result.balance,
      transaction: result.transaction,
    });
    scheduleReferralCheck(userId, io);
    await refreshDistribution(t);
    emitTableState(t);

    return result;
  }

  async function getUserBetsForCurrentRound(gameKey, userId) {
    const t = tables.get(gameKey);
    if (!t || !t.roundId || !dbReady) return [];
    const res = await query(
      `SELECT id, round_id, selection, stake, payout, status, created_at
         FROM bets
        WHERE user_id = $1::uuid AND round_id = $2::uuid
        ORDER BY created_at DESC`,
      [userId, t.roundId]
    );
    return res.rows.map((r) => ({ ...r, stake: Number(r.stake), payout: Number(r.payout) }));
  }

  async function updateConfig(gameKey, partial = {}, adminId = null) {
    const t = tables.get(gameKey);
    if (!t) throw createHttpError(404, `Unknown live table: ${gameKey}`);

    const prev = { ...t.config };
    const next = sanitizeConfig(t.def, { ...t.config, ...partial });
    t.config = next;

    try {
      await persistAllConfigs(adminId);
    } catch (err) {
      t.config = prev;
      throw err;
    }

    await logAdminAudit({
      gameKey,
      action: 'UPDATE_CONFIG',
      details: { before: prev, after: next },
      updatedBy: adminId,
    });

    emitTableState(t);
    return getAdminSnapshot(gameKey);
  }

  async function setManualOverride(gameKey, { selection, adminId = null, adminUsername = 'admin' }) {
    const t = tables.get(gameKey);
    if (!t) throw createHttpError(404, `Unknown live table: ${gameKey}`);

    if (!selection || selection === 'auto' || selection === 'clear') {
      t.manualOverride = null;
      await logAdminAudit({
        gameKey,
        action: 'CLEAR_OVERRIDE',
        details: { roundCode: t.roundCode },
        updatedBy: adminId,
      });
      emitTableState(t);
      return getAdminSnapshot(gameKey);
    }

    const clean = String(selection).trim().toLowerCase();
    const valid = t.def.manualChoices.some((c) => c.id === clean);
    if (!valid) {
      throw createHttpError(400, `Invalid override choice: ${clean}`);
    }
    if (t.status === 'RESULT') {
      throw createHttpError(409, 'Round is already revealing. Wait for next round to override.');
    }

    t.manualOverride = {
      selection: clean,
      setBy: adminUsername,
      setAt: new Date().toISOString(),
    };
    await logAdminAudit({
      gameKey,
      action: 'FORCE_NEXT_RESULT',
      details: { roundCode: t.roundCode, forcedSelection: clean },
      updatedBy: adminId,
    });
    emitTableState(t);
    return getAdminSnapshot(gameKey);
  }

  async function forceNextRound(gameKey, adminId = null) {
    const t = tables.get(gameKey);
    if (!t) throw createHttpError(404, `Unknown live table: ${gameKey}`);
    if (t.busy) throw createHttpError(409, 'Round transition already running.');

    t.busy = true;
    try {
      if (t.status === 'BETTING' || t.status === 'LOCKED') {
        await settleAndReveal(t);
      } else {
        await openNewRound(t);
      }
      await logAdminAudit({
        gameKey,
        action: 'MANUAL_NEXT_ROUND',
        details: { newStatus: t.status, roundCode: t.roundCode },
        updatedBy: adminId,
      });
    } finally {
      t.busy = false;
    }
    return getAdminSnapshot(gameKey);
  }

  async function tickTable(t) {
    if (t.busy || t.config.paused || !t.config.timerEnabled) return;

    const remaining = Math.ceil((t.endsAt - Date.now()) / 1000);
    if (remaining > 0) {
      if (remaining !== t.secondsLeft) {
        t.secondsLeft = remaining;
        io.to(`live:${t.key}`).emit('live_table:tick', {
          gameKey: t.key,
          roundId: t.roundId,
          roundCode: t.roundCode,
          status: t.status,
          secondsLeft: remaining,
          endsAt: new Date(t.endsAt).toISOString(),
          serverTime: new Date().toISOString(),
        });
        io.to('admin').emit('admin:live_table_tick', {
          gameKey: t.key,
          roundCode: t.roundCode,
          status: t.status,
          secondsLeft: remaining,
        });
      }
      return;
    }

    t.busy = true;
    try {
      if (t.status === 'BETTING') {
        await transitionToLocked(t);
      } else if (t.status === 'LOCKED') {
        await settleAndReveal(t);
      } else {
        await openNewRound(t);
      }
    } finally {
      t.busy = false;
    }
  }

  async function start() {
    await loadConfigsFromDb();
    for (const key of GAME_KEYS) {
      const t = tables.get(key);
      await loadHistoryForTable(t);
      await openNewRound(t);
    }

    intervalHandle = setInterval(() => {
      for (const key of GAME_KEYS) {
        const t = tables.get(key);
        tickTable(t).catch((err) => {
          console.error(`[LiveRounds:${key}] Tick error:`, err.message);
        });
      }
    }, 1000);
  }

  function stop() {
    if (intervalHandle) {
      clearInterval(intervalHandle);
      intervalHandle = null;
    }
  }

  return {
    GAME_KEYS,
    TABLE_DEFINITIONS,
    start,
    stop,
    getPublicSnapshot,
    getAdminSnapshot,
    getAllPublicSnapshots,
    getAllAdminSnapshots,
    placeBet,
    getUserBetsForCurrentRound,
    updateConfig,
    setManualOverride,
    forceNextRound,
    getRecentAuditLogs,
  };
}

module.exports = {
  TABLE_DEFINITIONS,
  GAME_KEYS,
  createLiveRoundEngine,
  logAdminAudit,
  getRecentAuditLogs,
};
