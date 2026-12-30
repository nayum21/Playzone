const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { assertValidStake, emitUserWallet } = require('./bettingService');
const { getGamePayoutScale } = require('./gameSettings');
const { createHttpError } = require('../utils/validators');

const GROWTH_RATE = 0.14; // exp(0.14 * t): ~2x at 4.95s, ~5x at 11.5s, ~10x at 16.4s
const MAX_CRASH_POINT = 100;

function generateCrashPoint() {
  // 8% instant crash edge, inverse-uniform heavy tail capped at 100x
  const r = crypto.randomInt(0, 10000) / 10000;
  if (r < 0.08) return 1.0;
  const raw = 0.92 / (1 - r);
  return Math.min(MAX_CRASH_POINT, Math.max(1.01, Math.floor(raw * 100) / 100));
}

function multiplierAtElapsedMs(elapsedMs) {
  const sec = Math.max(0, elapsedMs) / 1000;
  const raw = Math.exp(GROWTH_RATE * sec);
  return Math.min(MAX_CRASH_POINT, Math.floor(raw * 100) / 100);
}

async function getActiveAviatorFlight(userId) {
  const res = await query(
    `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
            b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
       FROM bets b
       JOIN game_rounds r ON r.id = b.round_id
      WHERE b.user_id = $1
        AND b.game_type = 'aviator'
        AND r.status = 'open'
        AND b.status = 'placed'
      ORDER BY b.created_at DESC
      LIMIT 1`,
    [userId]
  );

  const row = res.rows[0];
  if (!row) return null;

  const data = row.r_result_data || {};
  const elapsedMs = Date.now() - Number(data.startedAtMs || Date.now());
  const currentMultiplier = multiplierAtElapsedMs(elapsedMs);
  const crashPoint = Number(data.crashPoint || 1.0);

  if (currentMultiplier >= crashPoint) {
    // Auto-settle expired flight cleanly
    await settleAviatorCrash({ userId, roundId: row.r_id });
    return null;
  }

  return {
    roundId: row.r_id,
    betId: row.b_id,
    stake: roundMoney(row.b_stake),
    startedAtMs: Number(data.startedAtMs),
    growthRate: GROWTH_RATE,
    currentMultiplier,
  };
}

async function settleAviatorCrash({ userId, roundId }) {
  return withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.stake AS b_stake, b.status AS b_status
         FROM game_rounds r
         JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'aviator'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );
    const row = lockedRes.rows[0];
    if (!row) throw createHttpError(404, 'Flight not found.');
    const data = row.r_result_data || {};
    const crashPoint = Number(data.crashPoint || 1.0);

    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      return {
        crashed: row.b_status === 'lost',
        alreadySettled: true,
        crashPoint,
        multiplier: Number(data.cashoutMultiplier || 0),
        payout: 0,
      };
    }

    const nextData = { ...data, crashed: true, cashoutMultiplier: 0 };
    await client.query(
      `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextData), row.r_id]
    );
    await client.query(`UPDATE bets SET status = 'lost', payout = 0 WHERE id = $1`, [row.b_id]);

    return {
      crashed: true,
      alreadySettled: false,
      crashPoint,
      multiplier: crashPoint,
      payout: 0,
    };
  });
}

async function startAviatorFlight({ userId, stake, io }) {
  const safeStake = assertValidStake(stake);

  const existing = await getActiveAviatorFlight(userId);
  if (existing) {
    throw createHttpError(409, 'You already have an active Aviator flight.', {
      activeFlight: existing,
    });
  }

  const startedAtMs = Date.now();
  const crashPoint = generateCrashPoint();
  const initialData = {
    startedAtMs,
    growthRate: GROWTH_RATE,
    crashPoint,
    crashed: false,
    cashoutMultiplier: null,
  };

  const result = await withTransaction(async (client) => {
    const betId = crypto.randomUUID();
    const debitRes = await executeAtomicWalletTransaction({
      userId,
      type: 'bet',
      amountDelta: -safeStake,
      referenceId: `bet-${betId}`,
      client,
    });

    const roundRes = await client.query(
      `INSERT INTO game_rounds (game_type, result_data, status)
       VALUES ('aviator', $1::jsonb, 'open')
       RETURNING id`,
      [JSON.stringify(initialData)]
    );
    const round = roundRes.rows[0];

    await client.query(
      `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
       VALUES ($1, $2, $3, 'aviator', 'flight', $4, 0, 'placed')`,
      [betId, userId, round.id, safeStake.toFixed(2)]
    );

    return {
      flight: {
        roundId: round.id,
        betId,
        stake: safeStake,
        startedAtMs,
        growthRate: GROWTH_RATE,
        currentMultiplier: 1.0,
      },
      balance: debitRes.balance,
      transaction: debitRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

async function checkAviatorFlight({ userId, roundId }) {
  if (!roundId) throw createHttpError(400, 'roundId is required.');

  const res = await query(
    `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
            b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
       FROM game_rounds r
       JOIN bets b ON b.round_id = r.id
      WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'aviator'`,
    [roundId, userId]
  );

  const row = res.rows[0];
  if (!row) throw createHttpError(404, 'Flight not found.');

  const data = row.r_result_data || {};
  const crashPoint = Number(data.crashPoint || 1.0);

  if (row.r_status !== 'open') {
    return {
      crashed: row.b_status === 'lost',
      settled: true,
      crashPoint,
      currentMultiplier: Number(data.cashoutMultiplier || crashPoint),
      payout: roundMoney(row.b_payout || 0),
    };
  }

  const currentMultiplier = multiplierAtElapsedMs(Date.now() - Number(data.startedAtMs));
  if (currentMultiplier >= crashPoint) {
    const settled = await settleAviatorCrash({ userId, roundId });
    return {
      crashed: true,
      settled: true,
      crashPoint: settled.crashPoint,
      currentMultiplier: settled.crashPoint,
      payout: 0,
    };
  }

  return {
    crashed: false,
    settled: false,
    currentMultiplier,
    potentialPayout: roundMoney(Number(row.b_stake) * currentMultiplier),
  };
}

async function cashoutAviatorFlight({ userId, roundId, io }) {
  if (!roundId) throw createHttpError(400, 'roundId is required.');

  const outcome = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.stake AS b_stake, b.status AS b_status
         FROM game_rounds r
         JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'aviator'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );

    const row = lockedRes.rows[0];
    if (!row) throw createHttpError(404, 'Flight not found.');
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'Flight is already settled.');
    }

    const data = row.r_result_data || {};
    const crashPoint = Number(data.crashPoint || 1.0);
    const currentMultiplier = multiplierAtElapsedMs(Date.now() - Number(data.startedAtMs));
    const stake = roundMoney(row.b_stake);

    if (currentMultiplier >= crashPoint) {
      const nextData = { ...data, crashed: true, cashoutMultiplier: 0 };
      await client.query(
        `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
        [JSON.stringify(nextData), row.r_id]
      );
      await client.query(`UPDATE bets SET status = 'lost', payout = 0 WHERE id = $1`, [row.b_id]);
      const balRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);
      return {
        crashed: true,
        crashPoint,
        multiplier: crashPoint,
        payout: 0,
        balance: roundMoney(balRes.rows[0]?.wallet_balance || 0),
        transaction: null,
      };
    }

    const cashoutMult = Math.max(
      1.01,
      Math.round(Math.max(1.01, currentMultiplier) * getGamePayoutScale('aviator') * 100) / 100
    );
    const payout = roundMoney(stake * cashoutMult);
    const nextData = { ...data, crashed: false, cashoutMultiplier: cashoutMult };

    await client.query(
      `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextData), row.r_id]
    );
    await client.query(
      `UPDATE bets SET status = 'won', payout = $1, selection = $2 WHERE id = $3`,
      [payout.toFixed(2), `cashout@${cashoutMult.toFixed(2)}x`, row.b_id]
    );

    const creditRes = await executeAtomicWalletTransaction({
      userId,
      type: 'win',
      amountDelta: payout,
      referenceId: `win-bet-${row.b_id}`,
      client,
    });

    return {
      crashed: false,
      crashPoint,
      multiplier: cashoutMult,
      payout,
      balance: creditRes.balance,
      transaction: creditRes.transaction,
    };
  });

  if (outcome.transaction) {
    emitUserWallet(io, userId, outcome.balance, outcome.transaction);
  }
  return outcome;
}

module.exports = {
  GROWTH_RATE,
  generateCrashPoint,
  multiplierAtElapsedMs,
  getActiveAviatorFlight,
  startAviatorFlight,
  checkAviatorFlight,
  cashoutAviatorFlight,
};
