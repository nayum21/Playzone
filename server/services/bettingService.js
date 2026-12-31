const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { getGamePayoutScale } = require('./gameSettings');
const { scheduleReferralCheck } = require('./referralService');
const { createHttpError } = require('../utils/validators');
const { VALID_GAME_TYPES } = require('../data/gamesCatalog');

function assertValidStake(rawStake, { min = 1, max = 100000 } = {}) {
  const stake = roundMoney(rawStake);
  if (!Number.isFinite(stake) || stake < min) {
    throw createHttpError(400, `Stake must be at least ${min}.`);
  }
  if (stake > max) {
    throw createHttpError(400, `Maximum stake per round is ${max.toLocaleString()}.`);
  }
  return stake;
}

function formatBetRow(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    round_id: row.round_id,
    game_type: row.game_type,
    selection: row.selection,
    stake: Number(row.stake),
    payout: Number(row.payout),
    status: row.status,
    result_data: row.result_data || null,
    created_at: row.created_at,
  };
}

/**
 * Emit private real-time wallet update to a single authenticated user room.
 */
function emitUserWallet(io, userId, balance, transaction = null) {
  if (io && userId) {
    const payload = { balance };
    if (transaction) payload.transaction = transaction;
    io.to(`user:${userId}`).emit('wallet:update', payload);
  }
  if (transaction?.type === 'bet') {
    scheduleReferralCheck(userId, io);
  }
}

/**
 * Atomic single-request round runner shared by all instant games
 * (Coin Flip, 7 Up 7 Down, Dice, Dragon Tiger, Andar Bahar).
 *
 * Inside a single BEGIN/COMMIT/ROLLBACK transaction:
 * 1. Deducts stake using `SELECT ... FOR UPDATE` on `users`.
 * 2. Computes server-side CSPRNG outcome.
 * 3. Inserts settled round into `game_rounds`.
 * 4. Inserts bet record into `bets`.
 * 5. Credits payout atomically into `users` + `transactions` if won.
 */
async function executeInstantGameRound({
  userId,
  gameType,
  selection,
  stake,
  computeOutcome,
  io = null,
}) {
  if (!VALID_GAME_TYPES.has(gameType)) {
    throw createHttpError(400, `Unsupported game type: ${gameType}`);
  }
  const safeStake = assertValidStake(stake);

  const txResult = await withTransaction(async (client) => {
    const betId = crypto.randomUUID();
    const debitRes = await executeAtomicWalletTransaction({
      userId,
      type: 'bet',
      amountDelta: -safeStake,
      referenceId: `bet-${betId}`,
      client,
    });

    const outcome = computeOutcome(safeStake);
    const status = outcome.won ? 'won' : outcome.status || 'lost';
    const baseMultiplier = Number(outcome.multiplier || 0);
    const payoutScale = getGamePayoutScale(gameType);
    const applyScale =
      payoutScale !== 1 && status !== 'refunded' && Number(outcome.payout || 0) > 0;
    const effectiveMultiplier = applyScale
      ? Math.max(0.01, Math.round(baseMultiplier * payoutScale * 100) / 100)
      : baseMultiplier;
    const payout = applyScale
      ? roundMoney(safeStake * effectiveMultiplier)
      : roundMoney(outcome.payout || 0);
    const finalResultData = applyScale
      ? { ...(outcome.resultData || {}), baseMultiplier, payoutScale, multiplier: effectiveMultiplier }
      : outcome.resultData || {};

    const roundRes = await client.query(
      `INSERT INTO game_rounds (game_type, result_data, status)
       VALUES ($1, $2::jsonb, 'settled')
       RETURNING id, game_type, result_data, status, created_at`,
      [gameType, JSON.stringify(finalResultData)]
    );
    const round = roundRes.rows[0];

    const betRes = await client.query(
      `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, user_id, round_id, game_type, selection, stake, payout, status, created_at`,
      [
        betId,
        userId,
        round.id,
        gameType,
        String(selection).slice(0, 120),
        safeStake.toFixed(2),
        payout.toFixed(2),
        status,
      ]
    );

    let balance = debitRes.balance;
    let winTransaction = null;

    if (payout > 0) {
      const creditType = status === 'refunded' ? 'refund' : 'win';
      const creditRes = await executeAtomicWalletTransaction({
        userId,
        type: creditType,
        amountDelta: payout,
        referenceId: `${creditType}-bet-${betId}`,
        client,
      });
      balance = creditRes.balance;
      winTransaction = creditRes.transaction;
    }

    return {
      round,
      bet: formatBetRow({ ...betRes.rows[0], result_data: round.result_data }),
      outcome: {
        won: Boolean(outcome.won),
        status,
        ...outcome.publicResult,
        multiplier: effectiveMultiplier,
        payout,
      },
      balance,
      betTransaction: debitRes.transaction,
      winTransaction,
    };
  });

  emitUserWallet(io, userId, txResult.balance, txResult.winTransaction || txResult.betTransaction);
  return txResult;
}

/**
 * Fetch recent bet history for a user in a specific game (joins `game_rounds`).
 */
async function getUserGameHistory(userId, gameType, limit = 15) {
  if (!VALID_GAME_TYPES.has(gameType)) {
    throw createHttpError(400, `Unsupported game type: ${gameType}`);
  }
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 15));

  const res = await query(
    `SELECT b.id, b.user_id, b.round_id, b.game_type, b.selection,
            b.stake, b.payout, b.status, b.created_at,
            r.result_data
       FROM bets b
       JOIN game_rounds r ON r.id = b.round_id
      WHERE b.user_id = $1
        AND b.game_type = $2
        AND r.status = 'settled'
      ORDER BY b.created_at DESC
      LIMIT $3`,
    [userId, gameType, safeLimit]
  );

  return res.rows.map(formatBetRow);
}

module.exports = {
  assertValidStake,
  formatBetRow,
  emitUserWallet,
  executeInstantGameRound,
  getUserGameHistory,
};
