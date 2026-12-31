const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { createHttpError } = require('../utils/validators');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateReferralCode(length = 6) {
  let suffix = '';
  for (let i = 0; i < length; i += 1) {
    suffix += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return `PZ${suffix}`;
}

function normalizeReferralCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 20);
}

async function getReferralSettings(client = null) {
  const exec = client ? client.query.bind(client) : query;
  const res = await exec(
    `SELECT enabled, bonus_amount, min_deposit_amount, updated_at
       FROM referral_settings
      WHERE id = 1`
  );
  const row = res.rows[0];
  if (!row) {
    return {
      enabled: true,
      bonusAmount: 20,
      minDepositAmount: 100,
      updatedAt: null,
    };
  }
  return {
    enabled: Boolean(row.enabled),
    bonusAmount: roundMoney(row.bonus_amount),
    minDepositAmount: roundMoney(row.min_deposit_amount),
    updatedAt: row.updated_at || null,
  };
}

async function updateReferralSettings({ enabled, bonusAmount, minDepositAmount } = {}) {
  const current = await getReferralSettings();
  const nextEnabled = enabled !== undefined ? Boolean(enabled) : current.enabled;
  const nextBonus =
    bonusAmount !== undefined ? roundMoney(bonusAmount) : current.bonusAmount;
  const nextMinDep =
    minDepositAmount !== undefined ? roundMoney(minDepositAmount) : current.minDepositAmount;

  if (!Number.isFinite(nextBonus) || nextBonus < 0 || nextBonus > 50000) {
    throw createHttpError(400, 'Bonus amount must be between 0 and 50,000.');
  }
  if (!Number.isFinite(nextMinDep) || nextMinDep < 0 || nextMinDep > 100000) {
    throw createHttpError(400, 'Minimum deposit must be between 0 and 100,000.');
  }

  const res = await query(
    `INSERT INTO referral_settings (id, enabled, bonus_amount, min_deposit_amount, updated_at)
     VALUES (1, $1, $2, $3, NOW())
     ON CONFLICT (id) DO UPDATE
       SET enabled = EXCLUDED.enabled,
           bonus_amount = EXCLUDED.bonus_amount,
           min_deposit_amount = EXCLUDED.min_deposit_amount,
           updated_at = NOW()
     RETURNING enabled, bonus_amount, min_deposit_amount, updated_at`,
    [nextEnabled, nextBonus.toFixed(2), nextMinDep.toFixed(2)]
  );
  const row = res.rows[0];
  return {
    enabled: Boolean(row.enabled),
    bonusAmount: roundMoney(row.bonus_amount),
    minDepositAmount: roundMoney(row.min_deposit_amount),
    updatedAt: row.updated_at,
  };
}

async function ensureUserReferralCode(userId, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const existing = await exec(`SELECT referral_code FROM users WHERE id = $1`, [userId]);
  if (existing.rows[0]?.referral_code) {
    return existing.rows[0].referral_code;
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateReferralCode(attempt < 4 ? 6 : 8);
    try {
      const upd = await exec(
        `UPDATE users
            SET referral_code = $1
          WHERE id = $2
            AND referral_code IS NULL
          RETURNING referral_code`,
        [code, userId]
      );
      if (upd.rows[0]?.referral_code) {
        return upd.rows[0].referral_code;
      }
      const recheck = await exec(`SELECT referral_code FROM users WHERE id = $1`, [userId]);
      if (recheck.rows[0]?.referral_code) {
        return recheck.rows[0].referral_code;
      }
    } catch (err) {
      if (err.code !== '23505') throw err;
    }
  }

  throw new Error('Could not generate unique referral code.');
}

async function backfillMissingReferralCodes() {
  const res = await query(`SELECT id FROM users WHERE referral_code IS NULL LIMIT 500`);
  let count = 0;
  for (const row of res.rows) {
    await ensureUserReferralCode(row.id);
    count += 1;
  }
  if (count > 0) {
    console.log(`[DB] Backfilled ${count} user referral code(s)`);
  }
}

/**
 * Link a newly registered user to a referrer inside the signup transaction.
 * Strict rule: NO bonus is credited at signup.
 */
async function attachReferralOnSignup({ referredUserId, referralCode, client }) {
  const cleanCode = normalizeReferralCode(referralCode);
  if (!cleanCode) return null;

  const settings = await getReferralSettings(client);
  if (!settings.enabled) return null;

  const referrerRes = await client.query(
    `SELECT id, is_banned, referral_code
       FROM users
      WHERE UPPER(referral_code) = $1
      LIMIT 1`,
    [cleanCode]
  );
  const referrer = referrerRes.rows[0];
  if (!referrer || referrer.is_banned) return null;
  if (referrer.id === referredUserId) return null; // Anti-self-referral guard

  await client.query(`UPDATE users SET referred_by_code = $1 WHERE id = $2`, [
    referrer.referral_code,
    referredUserId,
  ]);

  const insertRes = await client.query(
    `INSERT INTO referrals (referrer_id, referred_user_id, status, bonus_amount)
     VALUES ($1, $2, 'pending', $3)
     ON CONFLICT (referred_user_id) DO NOTHING
     RETURNING id, referrer_id, referred_user_id, status, bonus_amount, created_at`,
    [referrer.id, referredUserId, settings.bonusAmount.toFixed(2)]
  );

  return insertRes.rows[0] || null;
}

/**
 * Strictly verify BOTH requirements before crediting ONLY the referrer:
 *  1) Referred user has an approved deposit >= min_deposit_amount
 *  2) Referred user has placed at least 1 real bet
 *
 * Uses FOR UPDATE row locking and an idempotent referenceId so bonus is paid ONCE max.
 */
async function tryQualifyReferral({ referredUserId, io = null, client: externalClient = null }) {
  if (!referredUserId) return { rewarded: false };

  const run = async (client) => {
    const refRes = await client.query(
      `SELECT id, referrer_id, referred_user_id, status, bonus_amount, first_deposit_at, first_bet_at
         FROM referrals
        WHERE referred_user_id = $1
          AND status <> 'completed'
        FOR UPDATE`,
      [referredUserId]
    );
    const ref = refRes.rows[0];
    if (!ref) return { rewarded: false };

    // Anti-self-referral safeguard
    if (ref.referrer_id === ref.referred_user_id) {
      return { rewarded: false };
    }

    const settings = await getReferralSettings(client);
    if (!settings.enabled) {
      return { rewarded: false, reason: 'disabled' };
    }

    // Check 1: approved deposit >= min_deposit_amount (manual deposit_requests OR completed deposit tx)
    const depCheck = await client.query(
      `SELECT MIN(ts) AS first_deposit_at
         FROM (
           SELECT COALESCE(reviewed_at, created_at) AS ts
             FROM deposit_requests
            WHERE user_id = $1
              AND status = 'approved'
              AND amount >= $2
           UNION ALL
           SELECT created_at AS ts
             FROM transactions
            WHERE user_id = $1
              AND type = 'deposit'
              AND status = 'completed'
              AND amount >= $2
         ) deps`,
      [referredUserId, settings.minDepositAmount.toFixed(2)]
    );
    const firstDepositAt = depCheck.rows[0]?.first_deposit_at || null;

    // Check 2: at least 1 real bet placed
    const betCheck = await client.query(
      `SELECT MIN(created_at) AS first_bet_at
         FROM bets
        WHERE user_id = $1`,
      [referredUserId]
    );
    const firstBetAt = betCheck.rows[0]?.first_bet_at || null;

    // Track milestones even before both complete
    if (firstDepositAt || firstBetAt) {
      await client.query(
        `UPDATE referrals
            SET first_deposit_at = COALESCE(first_deposit_at, $1),
                first_bet_at = COALESCE(first_bet_at, $2)
          WHERE id = $3`,
        [firstDepositAt, firstBetAt, ref.id]
      );
    }

    if (!firstDepositAt || !firstBetAt) {
      return {
        rewarded: false,
        hasDeposit: Boolean(firstDepositAt),
        hasBet: Boolean(firstBetAt),
      };
    }

    // Both conditions satisfied! Mark qualified -> completed and credit ONLY referrer.
    const bonusAmount = roundMoney(ref.bonus_amount || settings.bonusAmount);
    if (bonusAmount <= 0) {
      await client.query(
        `UPDATE referrals
            SET status = 'completed',
                first_deposit_at = COALESCE(first_deposit_at, $1),
                first_bet_at = COALESCE(first_bet_at, $2),
                qualified_at = NOW()
          WHERE id = $3`,
        [firstDepositAt, firstBetAt, ref.id]
      );
      return { rewarded: false, reason: 'zero_bonus' };
    }

    await client.query(
      `UPDATE referrals
          SET status = 'qualified',
              first_deposit_at = COALESCE(first_deposit_at, $1),
              first_bet_at = COALESCE(first_bet_at, $2),
              qualified_at = NOW()
        WHERE id = $3`,
      [firstDepositAt, firstBetAt, ref.id]
    );

    const creditRes = await executeAtomicWalletTransaction({
      userId: ref.referrer_id,
      type: 'bonus',
      amountDelta: bonusAmount,
      referenceId: `ref-bonus-${ref.id}`,
      status: 'completed',
      allowBanned: false,
      client,
    });

    await client.query(`UPDATE referrals SET status = 'completed' WHERE id = $1`, [ref.id]);

    return {
      rewarded: !creditRes.duplicate,
      referrerId: ref.referrer_id,
      referredUserId: ref.referred_user_id,
      bonusAmount,
      balance: creditRes.balance,
      transaction: creditRes.transaction,
    };
  };

  const result = externalClient ? await run(externalClient) : await withTransaction(run);

  if (result.rewarded && io && result.referrerId) {
    io.to(`user:${result.referrerId}`).emit('wallet:update', {
      balance: result.balance,
      transaction: result.transaction,
    });
  }

  return result;
}

/**
 * Lightweight fire-and-forget trigger after any bet settles/starts.
 */
function scheduleReferralCheck(userId, io = null) {
  if (!userId) return;
  tryQualifyReferral({ referredUserId: userId, io }).catch((err) => {
    console.warn('[referral] Async qualification check failed:', err.message);
  });
}

module.exports = {
  generateReferralCode,
  normalizeReferralCode,
  getReferralSettings,
  updateReferralSettings,
  ensureUserReferralCode,
  backfillMissingReferralCodes,
  attachReferralOnSignup,
  tryQualifyReferral,
  scheduleReferralCheck,
};
