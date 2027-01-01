const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { applyPayoutScale } = require('./gameSettings');
const { assertGameBetAllowed, applyPlatformFee } = require('./gameRegistryService');
const { getAppSetting, setAppSetting } = require('./appSettingsService');
const { scheduleReferralCheck } = require('./referralService');
const { createHttpError } = require('../utils/validators');

const COLOUR_SETTINGS_KEY = 'colour_prediction_config';

const DEFAULT_ROUND_DURATION = 60;
const LOCK_LAST_SECONDS = 5;
const HISTORY_LIMIT = 20;

const VALID_SELECTIONS = new Set([
  'green',
  'red',
  'violet',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
]);

function getColorsForNumber(num) {
  if (num === 0) return ['red', 'violet'];
  if (num === 5) return ['green', 'violet'];
  return num % 2 === 0 ? ['red'] : ['green'];
}

function calculatePayout(selection, stake, resultNumber) {
  const colors = getColorsForNumber(resultNumber);
  const sel = String(selection).toLowerCase();
  const scaled = (base) => applyPayoutScale('colour_prediction', base);

  if (sel === String(resultNumber)) {
    const m = scaled(8.5);
    return { won: true, multiplier: m, payout: applyPlatformFee('colour_prediction', stake, roundMoney(stake * m)) };
  }
  if (sel === 'violet' && colors.includes('violet')) {
    const m = scaled(4.2);
    return { won: true, multiplier: m, payout: applyPlatformFee('colour_prediction', stake, roundMoney(stake * m)) };
  }
  if (sel === 'green' && colors.includes('green')) {
    const m = scaled(1.9);
    return { won: true, multiplier: m, payout: applyPlatformFee('colour_prediction', stake, roundMoney(stake * m)) };
  }
  if (sel === 'red' && colors.includes('red')) {
    const m = scaled(1.9);
    return { won: true, multiplier: m, payout: applyPlatformFee('colour_prediction', stake, roundMoney(stake * m)) };
  }
  return { won: false, multiplier: 0, payout: 0 };
}

function pickNumberForColor(color) {
  if (color === 'violet') return crypto.randomInt(0, 2) === 0 ? 0 : 5;
  if (color === 'green') {
    const pool = [1, 3, 7, 9];
    return pool[crypto.randomInt(0, pool.length)];
  }
  if (color === 'red') {
    const pool = [2, 4, 6, 8];
    return pool[crypto.randomInt(0, pool.length)];
  }
  return null;
}

function makeRoundCode() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = String(Math.floor(now.getTime() / 1000)).slice(-4);
  return `${y}${m}${d}-${suffix}`;
}

function createEmptyDistribution() {
  const numbers = {};
  for (let i = 0; i <= 9; i += 1) {
    numbers[String(i)] = { count: 0, amount: 0 };
  }
  return {
    totalBets: 0,
    totalAmount: 0,
    colors: {
      green: { count: 0, amount: 0 },
      red: { count: 0, amount: 0 },
      violet: { count: 0, amount: 0 },
    },
    numbers,
  };
}

function createColorGameEngine(io) {
  const state = {
    roundId: null,
    roundCode: makeRoundCode(),
    dbConnected: false,
    status: 'open', // 'open' | 'locked' | 'settling'
    paused: false,
    roundDuration: DEFAULT_ROUND_DURATION,
    secondsLeft: DEFAULT_ROUND_DURATION,
    manualOverride: null, // null (auto) or { number: 0..9, selectionLabel: string, setBy: username, setAt: iso }
    lastResult: null,
    history: [],
    onlinePlayers: 128,
    intervalHandle: null,
    settling: false,
  };

  function isLocked() {
    return state.paused || state.status !== 'open' || state.secondsLeft <= LOCK_LAST_SECONDS;
  }

  function getPublicSnapshot() {
    return {
      roundId: state.roundId,
      roundCode: state.roundCode,
      status: state.status,
      paused: state.paused,
      locked: isLocked(),
      secondsLeft: state.secondsLeft,
      roundDuration: state.roundDuration,
      lockAtSeconds: LOCK_LAST_SECONDS,
      lastResult: state.lastResult,
      history: state.history,
      onlinePlayers: state.onlinePlayers,
      dbConnected: state.dbConnected,
    };
  }

  async function getCurrentBetDistribution() {
    const dist = createEmptyDistribution();
    if (!state.roundId || !state.dbConnected) return dist;

    try {
      const res = await query(
        `SELECT LOWER(selection) AS sel,
                COUNT(*)::int AS cnt,
                COALESCE(SUM(stake), 0)::numeric(12,2) AS amt
           FROM bets
          WHERE round_id = $1
            AND status = 'placed'
          GROUP BY LOWER(selection)`,
        [state.roundId]
      );

      for (const row of res.rows) {
        const count = Number(row.cnt || 0);
        const amount = roundMoney(row.amt || 0);
        dist.totalBets += count;
        dist.totalAmount = roundMoney(dist.totalAmount + amount);

        if (dist.colors[row.sel]) {
          dist.colors[row.sel] = { count, amount };
        } else if (dist.numbers[row.sel]) {
          dist.numbers[row.sel] = { count, amount };
        }
      }
    } catch {
      // Return empty distribution if DB unavailable
    }
    return dist;
  }

  async function getAdminSnapshot() {
    const distribution = await getCurrentBetDistribution();
    return {
      ...getPublicSnapshot(),
      mode: state.manualOverride ? 'manual' : 'auto',
      manualOverride: state.manualOverride,
      distribution,
    };
  }

  async function emitAdminUpdate() {
    try {
      const snap = await getAdminSnapshot();
      io.to('admin').emit('admin:colour_update', snap);
    } catch {
      // Ignore socket broadcast failures
    }
  }

  async function loadRecentHistory() {
    try {
      const res = await query(
        `SELECT id, result_data, created_at
           FROM game_rounds
          WHERE game_type = 'colour_prediction'
            AND status = 'settled'
          ORDER BY created_at DESC
          LIMIT $1`,
        [HISTORY_LIMIT]
      );
      state.history = res.rows.map((row) => {
        const number = Number(row.result_data?.number ?? 0);
        return {
          roundId: row.id,
          roundCode: row.result_data?.roundCode || String(row.id).slice(0, 8),
          number,
          colors: row.result_data?.colors || getColorsForNumber(number),
          timestamp: row.result_data?.settledAt || row.created_at,
        };
      });
      state.lastResult = state.history[0] || null;
      state.dbConnected = true;
    } catch {
      state.dbConnected = false;
    }
  }

  async function openNewRound() {
    state.roundCode = makeRoundCode();
    state.status = 'open';
    state.secondsLeft = state.roundDuration;
    state.manualOverride = null; // Auto-reset manual override after settling

    try {
      const res = await query(
        `INSERT INTO game_rounds (game_type, result_data, status)
         VALUES ('colour_prediction', $1::jsonb, 'open')
         RETURNING id`,
        [JSON.stringify({ roundCode: state.roundCode })]
      );
      state.roundId = res.rows[0].id;
      state.dbConnected = true;
    } catch (err) {
      state.roundId = null;
      state.dbConnected = false;
      console.warn('[ColourGame] PostgreSQL unavailable — cannot persist round:', err.message);
    }

    const drift = Math.floor(Math.random() * 9) - 4;
    state.onlinePlayers = Math.max(96, Math.min(240, state.onlinePlayers + drift));

    io.emit('roundId', {
      roundId: state.roundId,
      roundCode: state.roundCode,
      status: state.status,
      secondsLeft: state.secondsLeft,
      locked: isLocked(),
      paused: state.paused,
      dbConnected: state.dbConnected,
    });
    io.emit('timer', {
      secondsLeft: state.secondsLeft,
      roundId: state.roundId,
      roundCode: state.roundCode,
      status: state.status,
      locked: isLocked(),
      paused: state.paused,
      onlinePlayers: state.onlinePlayers,
    });
    io.emit('color:state', getPublicSnapshot());
    emitAdminUpdate();
  }

  async function lockCurrentRound() {
    if (state.status !== 'open') return;
    state.status = 'locked';

    if (state.roundId) {
      try {
        await query(
          `UPDATE game_rounds SET status = 'locked' WHERE id = $1 AND status = 'open'`,
          [state.roundId]
        );
      } catch (err) {
        console.error('[ColourGame] Failed to lock round:', err.message);
      }
    }

    io.emit('timer', {
      secondsLeft: state.secondsLeft,
      roundId: state.roundId,
      roundCode: state.roundCode,
      status: state.status,
      locked: true,
      paused: state.paused,
      onlinePlayers: state.onlinePlayers,
    });
    io.emit('color:state', getPublicSnapshot());
    emitAdminUpdate();
  }

  async function settleAndRollRound() {
    state.status = 'settling';
    const usedManual = Boolean(state.manualOverride);
    const winningNumber = usedManual
      ? Number(state.manualOverride.number)
      : crypto.randomInt(0, 10);
    const winningColors = getColorsForNumber(winningNumber);
    const settledAt = new Date().toISOString();

    const settledRound = {
      roundId: state.roundId,
      roundCode: state.roundCode,
      number: winningNumber,
      colors: winningColors,
      timestamp: settledAt,
    };

    const userSummaries = new Map();

    if (state.roundId) {
      try {
        await withTransaction(async (client) => {
          await client.query(
            `UPDATE game_rounds
                SET status = 'settled',
                    result_data = $1::jsonb
              WHERE id = $2`,
            [
              JSON.stringify({
                roundCode: state.roundCode,
                number: winningNumber,
                colors: winningColors,
                settledAt,
                resultSource: usedManual ? 'manual' : 'auto',
                overrideBy: usedManual ? state.manualOverride.setBy : null,
              }),
              state.roundId,
            ]
          );

          const betsRes = await client.query(
            `SELECT id, user_id, selection, stake
               FROM bets
              WHERE round_id = $1
                AND status = 'placed'
              FOR UPDATE`,
            [state.roundId]
          );

          for (const bet of betsRes.rows) {
            const stake = roundMoney(bet.stake);
            const outcome = calculatePayout(bet.selection, stake, winningNumber);
            const nextStatus = outcome.won ? 'won' : 'lost';

            await client.query(
              `UPDATE bets
                  SET status = $1,
                      payout = $2
                WHERE id = $3`,
              [nextStatus, outcome.payout.toFixed(2), bet.id]
            );

            const summary = userSummaries.get(bet.user_id) || {
              totalStake: 0,
              totalPayout: 0,
              betsCount: 0,
              latestBalance: null,
            };
            summary.totalStake = roundMoney(summary.totalStake + stake);
            summary.totalPayout = roundMoney(summary.totalPayout + outcome.payout);
            summary.betsCount += 1;

            if (outcome.won && outcome.payout > 0) {
              const walletResult = await executeAtomicWalletTransaction({
                userId: bet.user_id,
                type: 'win',
                amountDelta: outcome.payout,
                referenceId: `win-bet-${bet.id}`,
                allowBanned: true,
                client,
              });
              summary.latestBalance = walletResult.balance;
            }

            userSummaries.set(bet.user_id, summary);
          }
        });
      } catch (err) {
        console.error('[ColourGame] Settlement transaction failed:', err.message);
      }
    }

    if (state.dbConnected) {
      await loadRecentHistory();
    } else {
      state.history.unshift(settledRound);
      if (state.history.length > HISTORY_LIMIT) {
        state.history.length = HISTORY_LIMIT;
      }
      state.lastResult = settledRound;
    }

    io.emit('roundResult', {
      ...settledRound,
      history: state.history,
    });

    for (const [userId, summary] of userSummaries.entries()) {
      const room = `user:${userId}`;
      io.to(room).emit('color:my_result', {
        ...settledRound,
        betsCount: summary.betsCount,
        totalStake: summary.totalStake,
        totalPayout: summary.totalPayout,
        balance: summary.latestBalance,
      });
      if (summary.latestBalance !== null) {
        io.to(room).emit('wallet:update', { balance: Number(summary.latestBalance) });
      }
    }

    if (usedManual) {
      state.manualOverride = null;
      persistColourConfig().catch((err) => {
        console.warn('[ColourGame] Failed to clear settled override:', err.message);
      });
    }

    await openNewRound();
  }

  async function loadColourConfig() {
    try {
      const cfg = await getAppSetting(COLOUR_SETTINGS_KEY, null);
      if (!cfg || typeof cfg !== 'object') return;
      if (typeof cfg.paused === 'boolean') {
        state.paused = cfg.paused;
      }
      if (Number.isInteger(cfg.roundDuration) && cfg.roundDuration >= 15 && cfg.roundDuration <= 300) {
        state.roundDuration = cfg.roundDuration;
        if (state.secondsLeft > cfg.roundDuration) {
          state.secondsLeft = cfg.roundDuration;
        }
      }
      if (cfg.manualOverride && typeof cfg.manualOverride === 'object' && Number.isInteger(cfg.manualOverride.number)) {
        state.manualOverride = cfg.manualOverride;
      }
      console.log(
        `[DB] Loaded Colour Prediction config (paused=${state.paused}, duration=${state.roundDuration}s, override=${state.manualOverride ? state.manualOverride.selectionLabel : 'auto'})`
      );
    } catch (err) {
      console.warn('[ColourGame] Could not load persisted config:', err.message);
    }
  }

  async function persistColourConfig(updatedBy = null) {
    return setAppSetting(
      COLOUR_SETTINGS_KEY,
      {
        paused: Boolean(state.paused),
        roundDuration: state.roundDuration,
        manualOverride: state.manualOverride || null,
      },
      updatedBy
    );
  }

  async function setManualOverride({ mode, number, color, adminUsername, adminId = null }) {
    if (mode === 'auto' || (number === null && !color)) {
      const prev = state.manualOverride;
      state.manualOverride = null;
      try {
        await persistColourConfig(adminId);
      } catch (err) {
        state.manualOverride = prev;
        throw err;
      }
      emitAdminUpdate();
      return { mode: 'auto', manualOverride: null };
    }

    let chosenNumber = null;
    let selectionLabel = '';

    if (number !== undefined && number !== null && number !== '') {
      const parsed = Number(number);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 9) {
        throw createHttpError(400, 'Override number must be an integer between 0 and 9.');
      }
      chosenNumber = parsed;
      selectionLabel = `Number ${parsed}`;
    } else if (color) {
      const c = String(color).toLowerCase();
      chosenNumber = pickNumberForColor(c);
      if (chosenNumber === null) {
        throw createHttpError(400, 'Override color must be green, red, or violet.');
      }
      selectionLabel = `${c.toUpperCase()} (#${chosenNumber})`;
    } else {
      throw createHttpError(400, 'Provide a winning number (0–9) or color.');
    }

    const prev = state.manualOverride;
    const nextOverride = {
      number: chosenNumber,
      colors: getColorsForNumber(chosenNumber),
      selectionLabel,
      setBy: adminUsername || 'admin',
      setAt: new Date().toISOString(),
    };
    state.manualOverride = nextOverride;
    try {
      await persistColourConfig(adminId);
    } catch (err) {
      state.manualOverride = prev;
      throw err;
    }

    emitAdminUpdate();
    return { mode: 'manual', manualOverride: state.manualOverride };
  }

  async function updateSettings({ paused, roundDuration, adminId = null }) {
    const prevPaused = state.paused;
    const prevDuration = state.roundDuration;
    const prevSeconds = state.secondsLeft;

    if (paused !== undefined) {
      state.paused = Boolean(paused);
    }
    if (roundDuration !== undefined) {
      const sec = Math.floor(Number(roundDuration));
      if (!Number.isInteger(sec) || sec < 15 || sec > 300) {
        throw createHttpError(400, 'Round duration must be between 15 and 300 seconds.');
      }
      state.roundDuration = sec;
      if (state.secondsLeft > sec) {
        state.secondsLeft = sec;
      }
    }

    try {
      await persistColourConfig(adminId);
    } catch (err) {
      state.paused = prevPaused;
      state.roundDuration = prevDuration;
      state.secondsLeft = prevSeconds;
      throw err;
    }

    io.emit('color:state', getPublicSnapshot());
    emitAdminUpdate();
    return {
      paused: state.paused,
      roundDuration: state.roundDuration,
      secondsLeft: state.secondsLeft,
    };
  }

  async function placeBet({ userId, selection, stake, roundId }) {
    if (state.paused) {
      throw createHttpError(403, 'Colour Prediction is temporarily paused by admin.');
    }
    if (isLocked()) {
      throw createHttpError(
        409,
        `Betting is locked for the final ${LOCK_LAST_SECONDS} seconds. Wait for the next round.`
      );
    }
    if (!state.roundId || !state.dbConnected) {
      throw createHttpError(
        503,
        'Database is offline. Connect PostgreSQL and run schema.sql to place bets.'
      );
    }
    if (roundId && roundId !== state.roundId) {
      throw createHttpError(409, 'Round has already rolled over. Please try again.');
    }

    const sel = String(selection ?? '').trim().toLowerCase();
    if (!VALID_SELECTIONS.has(sel)) {
      throw createHttpError(
        400,
        'Selection must be green, red, violet, or a number from 0 to 9.'
      );
    }

    const amount = roundMoney(stake);
    assertGameBetAllowed('colour_prediction', amount);

    const betId = crypto.randomUUID();
    const betRef = `bet-${betId}`;

    // Single atomic PostgreSQL CTE: checks open round, locks & debits user, inserts tx + bet
    const cteRes = await query(
      `WITH round_ok AS (
         SELECT id
           FROM game_rounds
          WHERE id = $1::uuid
            AND status = 'open'
            FOR SHARE
       ),
       locked AS (
         SELECT id, wallet_balance, is_banned
           FROM users
          WHERE id = $2::uuid
            AND EXISTS (SELECT 1 FROM round_ok)
            FOR UPDATE
       ),
       updated AS (
         UPDATE users u
            SET wallet_balance = ROUND((l.wallet_balance - $3::numeric), 2)
           FROM locked l
          WHERE u.id = l.id
            AND l.is_banned = false
            AND l.wallet_balance >= $3::numeric
         RETURNING u.wallet_balance AS final_balance
       ),
       tx_ins AS (
         INSERT INTO transactions (user_id, type, amount, balance_after, reference_id, status)
         SELECT $2::uuid, 'bet', -$3::numeric, u.final_balance, $4, 'completed'
           FROM updated u
         RETURNING id, user_id, type, amount, balance_after, reference_id, status, created_at
       ),
       bet_ins AS (
         INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
         SELECT $5::uuid, $2::uuid, $1::uuid, 'colour_prediction', $6, $3::numeric, 0, 'placed'
           FROM updated u
         RETURNING id, user_id, round_id, game_type, selection, stake, payout, status, created_at
       )
       SELECT
         (SELECT final_balance FROM updated) AS final_balance,
         (SELECT row_to_json(tx_ins) FROM tx_ins) AS tx_row,
         (SELECT row_to_json(bet_ins) FROM bet_ins) AS bet_row`,
      [state.roundId, userId, amount.toFixed(2), betRef, betId, sel]
    );

    const row = cteRes.rows[0];
    if (!row || !row.bet_row) {
      const [roundCheck, userCheck] = await Promise.all([
        query(`SELECT status FROM game_rounds WHERE id = $1::uuid`, [state.roundId]),
        query(`SELECT wallet_balance, is_banned FROM users WHERE id = $1::uuid`, [userId]),
      ]);
      if (!roundCheck.rows[0] || roundCheck.rows[0].status !== 'open') {
        throw createHttpError(409, 'Round is no longer accepting bets.');
      }
      const u = userCheck.rows[0];
      if (!u) throw createHttpError(404, 'User not found.');
      if (u.is_banned) throw createHttpError(403, 'Account is suspended.');
      throw createHttpError(400, 'Insufficient wallet balance.');
    }

    const result = {
      bet: {
        ...row.bet_row,
        stake: Number(row.bet_row.stake),
        payout: Number(row.bet_row.payout),
      },
      balance: roundMoney(row.final_balance),
      transaction: {
        id: row.tx_row.id,
        user_id: row.tx_row.user_id,
        type: row.tx_row.type,
        amount: Number(row.tx_row.amount),
        balance_after: Number(row.tx_row.balance_after),
        reference_id: row.tx_row.reference_id,
        status: row.tx_row.status,
        created_at: row.tx_row.created_at,
      },
    };

    io.to(`user:${userId}`).emit('wallet:update', {
      balance: result.balance,
      transaction: result.transaction,
    });
    scheduleReferralCheck(userId, io);
    emitAdminUpdate();

    return result;
  }

  async function getUserBetsForCurrentRound(userId) {
    if (!state.roundId) return [];
    const res = await query(
      `SELECT id, round_id, selection, stake, payout, status, created_at
         FROM bets
        WHERE user_id = $1
          AND round_id = $2
        ORDER BY created_at DESC`,
      [userId, state.roundId]
    );
    return res.rows.map((row) => ({
      ...row,
      stake: Number(row.stake),
      payout: Number(row.payout),
    }));
  }

  async function getHistory(limit = HISTORY_LIMIT) {
    const safeLimit = Math.max(1, Math.min(50, Number(limit) || HISTORY_LIMIT));
    if (state.dbConnected) {
      await loadRecentHistory();
    }
    return state.history.slice(0, safeLimit);
  }

  async function start() {
    await loadColourConfig();
    await loadRecentHistory();
    await openNewRound();

    state.intervalHandle = setInterval(async () => {
      if (state.settling || state.paused) return;

      state.secondsLeft -= 1;

      if (state.secondsLeft <= 0) {
        state.secondsLeft = 0;
        io.emit('timer', {
          secondsLeft: 0,
          roundId: state.roundId,
          roundCode: state.roundCode,
          status: 'settling',
          locked: true,
          paused: state.paused,
          onlinePlayers: state.onlinePlayers,
        });

        state.settling = true;
        try {
          await settleAndRollRound();
        } finally {
          state.settling = false;
        }
        return;
      }

      if (state.secondsLeft <= LOCK_LAST_SECONDS && state.status === 'open') {
        await lockCurrentRound();
        return;
      }

      io.emit('timer', {
        secondsLeft: state.secondsLeft,
        roundId: state.roundId,
        roundCode: state.roundCode,
        status: state.status,
        locked: isLocked(),
        paused: state.paused,
        onlinePlayers: state.onlinePlayers,
      });
    }, 1000);
  }

  function stop() {
    if (state.intervalHandle) {
      clearInterval(state.intervalHandle);
      state.intervalHandle = null;
    }
  }

  return {
    start,
    stop,
    getPublicSnapshot,
    getAdminSnapshot,
    setManualOverride,
    updateSettings,
    loadColourConfig,
    getHistory,
    placeBet,
    getUserBetsForCurrentRound,
  };
}

module.exports = {
  ROUND_DURATION_SECONDS: DEFAULT_ROUND_DURATION,
  LOCK_LAST_SECONDS,
  createColorGameEngine,
  getColorsForNumber,
  calculatePayout,
};
