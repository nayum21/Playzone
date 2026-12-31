const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { createHttpError } = require('../utils/validators');

const ALLOWED_TX_TYPES = new Set([
  'deposit',
  'withdrawal',
  'bet',
  'win',
  'refund',
  'bonus',
  'adjustment',
]);

function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return NaN;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Atomic wallet mutation helper using an existing or new DB transaction
 * with `SELECT ... FOR UPDATE` row-level locking on `users`.
 *
 * @param {object} params
 * @param {string} params.userId         UUID of user
 * @param {string} params.type           Transaction type enum
 * @param {number} params.amountDelta    Signed delta (negative for debit/bet/withdrawal, positive for credit/win/deposit)
 * @param {string} [params.referenceId]  Optional idempotency reference ID (unique in DB)
 * @param {string} [params.status]       Transaction status (default 'completed')
 * @param {object} [params.client]       Optional active pg client already inside BEGIN
 */
async function executeAtomicWalletTransaction({
  userId,
  type,
  amountDelta,
  referenceId = null,
  status = 'completed',
  allowBanned = false,
  client: externalClient = null,
}) {
  if (!userId) {
    throw createHttpError(400, 'userId is required for wallet transactions.');
  }
  if (!ALLOWED_TX_TYPES.has(type)) {
    throw createHttpError(400, `Unsupported transaction type: ${type}`);
  }

  const delta = roundMoney(amountDelta);
  if (!Number.isFinite(delta) || delta === 0) {
    throw createHttpError(400, 'Transaction amount must be a non-zero finite number.');
  }

  const refId = referenceId || `${type}-${crypto.randomUUID()}`;

  const run = async (client) => {
    // 1. Idempotency guard if caller supplied a referenceId
    if (referenceId) {
      const existingTx = await client.query(
        `SELECT id, user_id, type, amount, balance_after, reference_id, status, created_at
           FROM transactions
          WHERE reference_id = $1`,
        [referenceId]
      );
      if (existingTx.rows[0]) {
        return {
          transaction: formatTransaction(existingTx.rows[0]),
          balance: Number(existingTx.rows[0].balance_after),
          duplicate: true,
        };
      }
    }

    // 2. Lock the user row to prevent concurrent double-spend / lost updates
    const userRes = await client.query(
      `SELECT id, wallet_balance, is_banned
         FROM users
        WHERE id = $1
        FOR UPDATE`,
      [userId]
    );

    const user = userRes.rows[0];
    if (!user) {
      throw createHttpError(404, 'User not found.');
    }
    if (user.is_banned && !allowBanned) {
      throw createHttpError(403, 'Account is suspended.');
    }

    const currentBalance = roundMoney(user.wallet_balance);
    const nextBalance = roundMoney(currentBalance + delta);

    if (nextBalance < 0) {
      throw createHttpError(400, 'Insufficient wallet balance.');
    }

    // 3. Update balance & append immutable ledger entry atomically
    await client.query(
      `UPDATE users
          SET wallet_balance = $1
        WHERE id = $2`,
      [nextBalance.toFixed(2), userId]
    );

    const txRes = await client.query(
      `INSERT INTO transactions (user_id, type, amount, balance_after, reference_id, status)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, user_id, type, amount, balance_after, reference_id, status, created_at`,
      [userId, type, delta.toFixed(2), nextBalance.toFixed(2), refId, status]
    );

    return {
      transaction: formatTransaction(txRes.rows[0]),
      balance: nextBalance,
      duplicate: false,
    };
  };

  if (externalClient) {
    return run(externalClient);
  }
  return withTransaction(run);
}

function formatTransaction(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    type: row.type,
    amount: Number(row.amount),
    balance_after: Number(row.balance_after),
    reference_id: row.reference_id,
    status: row.status,
    created_at: row.created_at,
  };
}

async function getWalletBalance(userId) {
  const res = await query(
    `SELECT id, wallet_balance
       FROM users
      WHERE id = $1`,
    [userId]
  );
  if (!res.rows[0]) {
    throw createHttpError(404, 'User not found.');
  }
  return {
    userId: res.rows[0].id,
    balance: roundMoney(res.rows[0].wallet_balance),
    currency: 'Coins',
  };
}

async function getWalletTransactions(userId, { limit = 25, offset = 0, type = null } = {}) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 25));
  const safeOffset = Math.max(0, Number(offset) || 0);

  const filters = ['user_id = $1'];
  const params = [userId];

  if (type && ALLOWED_TX_TYPES.has(type)) {
    params.push(type);
    filters.push(`type = $${params.length}`);
  }

  const whereClause = filters.join(' AND ');

  const [listRes, countRes] = await Promise.all([
    query(
      `SELECT id, user_id, type, amount, balance_after, reference_id, status, created_at
         FROM transactions
        WHERE ${whereClause}
        ORDER BY created_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, safeLimit, safeOffset]
    ),
    query(
      `SELECT COUNT(*)::int AS total
         FROM transactions
        WHERE ${whereClause}`,
      params
    ),
  ]);

  return {
    transactions: listRes.rows.map(formatTransaction),
    pagination: {
      total: countRes.rows[0]?.total || 0,
      limit: safeLimit,
      offset: safeOffset,
      hasMore: safeOffset + listRes.rows.length < (countRes.rows[0]?.total || 0),
    },
  };
}

module.exports = {
  roundMoney,
  executeAtomicWalletTransaction,
  getWalletBalance,
  getWalletTransactions,
  formatTransaction,
};
