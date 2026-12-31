const crypto = require('crypto');
const { query } = require('../config/db');
const { roundMoney } = require('./walletService');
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

  const betId = crypto.randomUUID();
  const roundId = crypto.randomUUID();
  const creditType = status === 'refunded' ? 'refund' : 'win';
  const betRef = `bet-${betId}`;
  const creditRef = `${creditType}-bet-${betId}`;
  const safeSelection = String(selection).slice(0, 120);

  // Single atomic PostgreSQL CTE round-trip:
  // Locks user row, verifies balance >= stake & not banned, updates net balance,
  // inserts game_rounds, bets, bet transaction, and optional win/refund transaction.
  const cteRes = await query(
    `WITH locked AS (
       SELECT id, wallet_balance, is_banned
         FROM users
        WHERE id = $1
          FOR UPDATE
     ),
     updated AS (
       UPDATE users u
          SET wallet_balance = ROUND((l.wallet_balance - $2::numeric + $3::numeric), 2)
         FROM locked l
        WHERE u.id = l.id
          AND l.is_banned = false
          AND l.wallet_balance >= $2::numeric
       RETURNING u.wallet_balance AS final_balance,
                 ROUND((l.wallet_balance - $2::numeric), 2) AS after_bet_balance
     ),
     round_ins AS (
       INSERT INTO game_rounds (id, game_type, result_data, status)
       SELECT $4::uuid, $5, $6::jsonb, 'settled'
         FROM updated
       RETURNING id, game_type, result_data, status, created_at
     ),
     bet_ins AS (
       INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
       SELECT $7::uuid, $1::uuid, r.id, $5, $8, $2::numeric, $3::numeric, $9
         FROM round_ins r
       RETURNING id, user_id, round_id, game_type, selection, stake, payout, status, created_at
     ),
     tx_bet AS (
       INSERT INTO transactions (user_id, type, amount, balance_after, reference_id, status)
       SELECT $1::uuid, 'bet', -$2::numeric, u.after_bet_balance, $10, 'completed'
         FROM updated u
       RETURNING id, user_id, type, amount, balance_after, reference_id, status, created_at
     ),
     tx_win AS (
       INSERT INTO transactions (user_id, type, amount, balance_after, reference_id, status)
       SELECT $1::uuid, $11, $3::numeric, u.final_balance, $12, 'completed'
         FROM updated u
        WHERE $3::numeric > 0
       RETURNING id, user_id, type, amount, balance_after, reference_id, status, created_at
     )
     SELECT
       (SELECT final_balance FROM updated) AS final_balance,
       (SELECT row_to_json(round_ins) FROM round_ins) AS round_row,
       (SELECT row_to_json(bet_ins) FROM bet_ins) AS bet_row,
       (SELECT row_to_json(tx_bet) FROM tx_bet) AS tx_bet_row,
       (SELECT row_to_json(tx_win) FROM tx_win) AS tx_win_row`,
    [
      userId,
      safeStake.toFixed(2),
      payout.toFixed(2),
      roundId,
      gameType,
      JSON.stringify(finalResultData),
      betId,
      safeSelection,
      status,
      betRef,
      creditType,
      creditRef,
    ]
  );

  const row = cteRes.rows[0];
  if (!row || !row.bet_row) {
    // Only hit DB again on failure to return the exact HTTP status & reason
    const check = await query(`SELECT wallet_balance, is_banned FROM users WHERE id = $1`, [userId]);
    const user = check.rows[0];
    if (!user) throw createHttpError(404, 'User not found.');
    if (user.is_banned) throw createHttpError(403, 'Account is suspended.');
    throw createHttpError(400, 'Insufficient wallet balance.');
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

  const round = row.round_row;
  const bet = formatBetRow({ ...row.bet_row, result_data: round.result_data });
  const balance = roundMoney(row.final_balance);
  const betTransaction = formatTx(row.tx_bet_row);
  const winTransaction = formatTx(row.tx_win_row);

  const txResult = {
    round,
    bet,
    outcome: {
      won: Boolean(outcome.won),
      status,
      ...outcome.publicResult,
      multiplier: effectiveMultiplier,
      payout,
    },
    balance,
    betTransaction,
    winTransaction,
  };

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
