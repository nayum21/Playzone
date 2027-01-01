const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { roundMoney } = require('./walletService');
const { applyPayoutScale, getGamePayoutScale } = require('./gameSettings');
const { assertGameBetAllowed, applyPlatformFee } = require('./gameRegistryService');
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
  assertGameBetAllowed(gameType, safeStake);
  const outcome = computeOutcome(safeStake);
  const status = outcome.won ? 'won' : outcome.status || 'lost';
  const baseMultiplier = Number(outcome.multiplier || 0);
  const payoutScale = getGamePayoutScale(gameType);
  const applyScale =
    payoutScale !== 1 && status !== 'refunded' && baseMultiplier > 1 && Number(outcome.payout || 0) > 0;
  const effectiveMultiplier = applyScale
    ? applyPayoutScale(gameType, baseMultiplier)
    : baseMultiplier;
  const rawPayout = applyScale
    ? roundMoney(safeStake * effectiveMultiplier)
    : roundMoney(outcome.payout || 0);
  const payout =
    status === 'won' && rawPayout > safeStake
      ? applyPlatformFee(gameType, safeStake, rawPayout)
      : rawPayout;
  const finalResultData = applyScale
    ? { ...(outcome.resultData || {}), baseMultiplier, payoutScale, multiplier: effectiveMultiplier }
    : outcome.resultData || {};

  const betId = crypto.randomUUID();
  const roundId = crypto.randomUUID();
  const creditType = status === 'refunded' ? 'refund' : 'win';
  const betRef = `bet-${betId}`;
  const creditRef = `${creditType}-bet-${betId}`;
  const safeSelection = String(selection).slice(0, 120);

  const txResult = await withTransaction(async (client) => {
    // 1. Lock the user row to guarantee zero race conditions / double-spend
    const lockedRes = await client.query(
      `SELECT id, wallet_balance, is_banned
         FROM users
        WHERE id = $1::uuid
        FOR UPDATE`,
      [userId]
    );
    const user = lockedRes.rows[0];
    if (!user) throw createHttpError(404, 'User not found.');
    if (user.is_banned) throw createHttpError(403, 'Account is suspended.');

    const currentBalance = roundMoney(user.wallet_balance);
    if (!Number.isFinite(currentBalance) || currentBalance < safeStake) {
      throw createHttpError(400, 'Insufficient wallet balance.');
    }

    const safePayout = Number.isFinite(payout) && payout > 0 ? roundMoney(payout) : 0;
    const afterBetBalance = roundMoney(currentBalance - safeStake);
    const finalBalance = roundMoney(afterBetBalance + safePayout);

    // 2. Insert settled round into game_rounds
    const roundRes = await client.query(
      `INSERT INTO game_rounds (id, game_type, result_data, status)
       VALUES ($1::uuid, $2, $3::jsonb, 'settled')
       RETURNING id, game_type, result_data, status, created_at`,
      [roundId, gameType, JSON.stringify(finalResultData)]
    );

    // 3. Insert settled bet record referencing the round
    const betRes = await client.query(
      `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::numeric, $7::numeric, $8)
       RETURNING id, user_id, round_id, game_type, selection, stake, payout, status, created_at`,
      [
        betId,
        userId,
        roundId,
        gameType,
        safeSelection,
        safeStake.toFixed(2),
        safePayout.toFixed(2),
        status,
      ]
    );

    // 4. Update user wallet balance atomically (debit stake + credit payout)
    const updRes = await client.query(
      `UPDATE users
          SET wallet_balance = $1::numeric
        WHERE id = $2::uuid
        RETURNING wallet_balance`,
      [finalBalance.toFixed(2), userId]
    );
    const dbBalance = roundMoney(updRes.rows[0].wallet_balance);

    // 5. Log bet debit in immutable transactions ledger
    const txBetRes = await client.query(
      `INSERT INTO transactions (user_id, type, amount, balance_after, reference_id, status)
       VALUES ($1::uuid, 'bet', $2::numeric, $3::numeric, $4, 'completed')
       RETURNING id, user_id, type, amount, balance_after, reference_id, status, created_at`,
      [userId, (-safeStake).toFixed(2), afterBetBalance.toFixed(2), betRef]
    );

    // 6. Log win/refund credit in immutable transactions ledger if payout > 0
    let txWinRow = null;
    if (safePayout > 0) {
      const txWinRes = await client.query(
        `INSERT INTO transactions (user_id, type, amount, balance_after, reference_id, status)
         VALUES ($1::uuid, $2, $3::numeric, $4::numeric, $5, 'completed')
         RETURNING id, user_id, type, amount, balance_after, reference_id, status, created_at`,
        [userId, creditType, safePayout.toFixed(2), dbBalance.toFixed(2), creditRef]
      );
      txWinRow = txWinRes.rows[0];
    }

    const formatTx = (tx) =>
      tx
        ? {
            id: tx.id,
            user_id: tx.user_id,
            type: tx.type,
            amount: Number(tx.amount),
            balance_after: Number(tx.balance_after),
            reference_id: tx.reference_id,
            status: tx.status,
            created_at: tx.created_at,
          }
        : null;

    const round = roundRes.rows[0];
    const bet = formatBetRow({ ...betRes.rows[0], result_data: round.result_data });
    const betTransaction = formatTx(txBetRes.rows[0]);
    const winTransaction = formatTx(txWinRow);

    return {
      round,
      bet,
      outcome: {
        won: Boolean(outcome.won),
        status,
        ...outcome.publicResult,
        multiplier: effectiveMultiplier,
        payout: safePayout,
      },
      balance: dbBalance,
      betTransaction,
      winTransaction,
    };
  });

  emitUserWallet(io, userId, txResult.balance, txResult.winTransaction || txResult.betTransaction);
  if (txResult.winTransaction && txResult.betTransaction) {
    scheduleReferralCheck(userId, io);
  }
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
