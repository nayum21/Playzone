const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { authenticate, PUBLIC_USER_COLUMNS, sanitizeUser } = require('../middleware/auth');
const { GAMES_CATALOG } = require('../data/gamesCatalog');
const {
  ensureUserReferralCode,
  getReferralSettings,
} = require('../services/referralService');
const { roundMoney } = require('../services/walletService');
const {
  isEmail,
  normalizeEmail,
  normalizePhone,
  isValidUsername,
  isValidPhone,
  isValidPassword,
  createHttpError,
} = require('../utils/validators');

const router = express.Router();
const BCRYPT_ROUNDS = 10;
const GAME_TITLE_MAP = new Map(GAMES_CATALOG.map((g) => [g.id, g.title]));
const VALID_BET_STATUSES = new Set(['placed', 'won', 'lost', 'refunded']);

function buildReferralCode(userId) {
  const clean = String(userId || '').replace(/-/g, '').slice(0, 8).toUpperCase();
  return `PZ-${clean}`;
}

// All User Panel routes require valid JWT authentication
router.use(authenticate);

/**
 * GET /api/user/profile
 * Returns fresh user details, unique referral code, and lifetime play stats.
 */
router.get('/profile', async (req, res, next) => {
  try {
    const [userRes, statsRes] = await Promise.all([
      query(
        `SELECT ${PUBLIC_USER_COLUMNS}
           FROM users
          WHERE id = $1`,
        [req.user.id]
      ),
      query(
        `SELECT
           COUNT(*)::int AS total_bets,
           COUNT(*) FILTER (WHERE status = 'won')::int AS total_wins,
           COUNT(*) FILTER (WHERE status = 'lost')::int AS total_losses,
           COALESCE(SUM(stake), 0)::numeric(12,2) AS total_staked,
           COALESCE(SUM(payout), 0)::numeric(12,2) AS total_payout
         FROM bets
        WHERE user_id = $1`,
        [req.user.id]
      ),
    ]);

    const userRow = userRes.rows[0];
    if (!userRow) {
      throw createHttpError(404, 'User not found.');
    }

    const s = statsRes.rows[0] || {};
    const referralCode =
      userRow.referral_code || (await ensureUserReferralCode(userRow.id));

    return res.json({
      user: {
        ...sanitizeUser(userRow),
        referral_code: referralCode,
      },
      stats: {
        totalBets: Number(s.total_bets || 0),
        totalWins: Number(s.total_wins || 0),
        totalLosses: Number(s.total_losses || 0),
        totalStaked: Number(s.total_staked || 0),
        totalPayout: Number(s.total_payout || 0),
      },
      features: {
        demoTopupEnabled:
          process.env.ENABLE_DEMO_TOPUP === 'true' && userRow.role === 'admin',
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/user/profile
 * Body: { username?, phone?, email? }
 */
router.patch('/profile', async (req, res, next) => {
  try {
    const currentRes = await query(
      `SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = $1`,
      [req.user.id]
    );
    const current = currentRes.rows[0];
    if (!current) {
      throw createHttpError(404, 'User not found.');
    }

    const nextUsername =
      req.body?.username !== undefined
        ? String(req.body.username || '').trim()
        : current.username;

    const nextPhone =
      req.body?.phone !== undefined
        ? normalizePhone(req.body.phone)
        : current.phone;

    const nextEmail =
      req.body?.email !== undefined
        ? normalizeEmail(req.body.email)
        : current.email;

    if (!isValidUsername(nextUsername)) {
      throw createHttpError(
        400,
        'Username must be 3–24 characters using letters, numbers, or underscores.'
      );
    }
    if (!nextPhone && !nextEmail) {
      throw createHttpError(400, 'At least one phone number or email address is required.');
    }
    if (nextEmail && !isEmail(nextEmail)) {
      throw createHttpError(400, 'Enter a valid email address.');
    }
    if (nextPhone && !isValidPhone(nextPhone)) {
      throw createHttpError(400, 'Enter a valid phone number (7–15 digits, optional +).');
    }

    const updateRes = await query(
      `UPDATE users
          SET username = $1,
              phone = $2,
              email = $3
        WHERE id = $4
        RETURNING ${PUBLIC_USER_COLUMNS}`,
      [nextUsername, nextPhone, nextEmail, req.user.id]
    );

    const updated = sanitizeUser(updateRes.rows[0]);
    const refCode = updated.referral_code || (await ensureUserReferralCode(updated.id));
    return res.json({
      success: true,
      message: 'Profile updated successfully.',
      user: {
        ...updated,
        referral_code: refCode,
      },
    });
  } catch (err) {
    if (err.code === '23505') {
      const detail = String(err.detail || '');
      if (detail.includes('username')) {
        return next(createHttpError(409, 'That username is already taken.'));
      }
      if (detail.includes('email')) {
        return next(createHttpError(409, 'That email address is already linked to another account.'));
      }
      if (detail.includes('phone')) {
        return next(createHttpError(409, 'That phone number is already linked to another account.'));
      }
      return next(createHttpError(409, 'Value is already in use.'));
    }
    return next(err);
  }
});

/**
 * POST /api/user/change-password
 * Body: { currentPassword, newPassword }
 */
router.post('/change-password', async (req, res, next) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || currentPassword.length > 128) {
      throw createHttpError(400, 'Enter your current password.');
    }
    if (!isValidPassword(newPassword)) {
      throw createHttpError(400, 'New password must be at least 8 characters.');
    }
    if (currentPassword === newPassword) {
      throw createHttpError(400, 'New password must be different from your current password.');
    }

    const userRes = await query(
      `SELECT id, password_hash FROM users WHERE id = $1`,
      [req.user.id]
    );
    const userRow = userRes.rows[0];
    if (!userRow) {
      throw createHttpError(404, 'User not found.');
    }

    const matches = await bcrypt.compare(currentPassword, userRow.password_hash);
    if (!matches) {
      throw createHttpError(400, 'Current password is incorrect.');
    }

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [newHash, req.user.id]);

    return res.json({
      success: true,
      message: 'Password changed successfully.',
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/user/bets?status=won&gameType=mines&limit=25&offset=0
 * Full bet history across all games with pagination & filters.
 */
router.get('/bets', async (req, res, next) => {
  try {
    const safeLimit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));
    const safeOffset = Math.max(0, Number(req.query.offset) || 0);
    const statusFilter = String(req.query.status || '').toLowerCase();
    const gameFilter = String(req.query.gameType || '').toLowerCase();

    const filters = ['b.user_id = $1'];
    const params = [req.user.id];

    if (statusFilter && VALID_BET_STATUSES.has(statusFilter)) {
      params.push(statusFilter);
      filters.push(`b.status = $${params.length}`);
    }
    if (gameFilter && GAME_TITLE_MAP.has(gameFilter)) {
      params.push(gameFilter);
      filters.push(`b.game_type = $${params.length}`);
    }

    const whereClause = filters.join(' AND ');

    const [rowsRes, countRes, summaryRes] = await Promise.all([
      query(
        `SELECT b.id, b.round_id, b.game_type, b.selection,
                b.stake, b.payout, b.status, b.created_at,
                r.result_data
           FROM bets b
           LEFT JOIN game_rounds r ON r.id = b.round_id
          WHERE ${whereClause}
          ORDER BY b.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, safeLimit, safeOffset]
      ),
      query(
        `SELECT COUNT(*)::int AS total
           FROM bets b
          WHERE ${whereClause}`,
        params
      ),
      query(
        `SELECT
           COUNT(*)::int AS total_bets,
           COUNT(*) FILTER (WHERE status = 'won')::int AS won_bets,
           COALESCE(SUM(stake), 0)::numeric(12,2) AS total_staked,
           COALESCE(SUM(payout), 0)::numeric(12,2) AS total_payout
         FROM bets b
        WHERE ${whereClause}`,
        params
      ),
    ]);

    const bets = rowsRes.rows.map((row) => ({
      id: row.id,
      round_id: row.round_id,
      round_code: row.result_data?.roundCode || String(row.round_id || '').slice(0, 8),
      game_type: row.game_type,
      game_name: GAME_TITLE_MAP.get(row.game_type) || row.game_type,
      selection: row.selection,
      stake: Number(row.stake),
      payout: Number(row.payout),
      status: row.status,
      created_at: row.created_at,
    }));

    const total = countRes.rows[0]?.total || 0;
    const sum = summaryRes.rows[0] || {};

    return res.json({
      bets,
      summary: {
        totalBets: Number(sum.total_bets || 0),
        wonBets: Number(sum.won_bets || 0),
        totalStaked: Number(sum.total_staked || 0),
        totalPayout: Number(sum.total_payout || 0),
      },
      pagination: {
        total,
        limit: safeLimit,
        offset: safeOffset,
        hasMore: safeOffset + bets.length < total,
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/user/referral
 * Returns real referral code, bonus rules, live stats, and invited user statuses.
 */
router.get('/referral', async (req, res, next) => {
  try {
    const [referralCode, settings, listRes] = await Promise.all([
      ensureUserReferralCode(req.user.id),
      getReferralSettings(),
      query(
        `SELECT r.id, r.status, r.bonus_amount, r.first_deposit_at, r.first_bet_at,
                r.created_at, r.qualified_at, u.username
           FROM referrals r
           JOIN users u ON u.id = r.referred_user_id
          WHERE r.referrer_id = $1
          ORDER BY r.created_at DESC
          LIMIT 50`,
        [req.user.id]
      ),
    ]);

    const referrals = listRes.rows.map((r) => ({
      id: r.id,
      username: r.username,
      status: r.status,
      bonusAmount: roundMoney(r.bonus_amount),
      hasDeposited: Boolean(r.first_deposit_at),
      hasBet: Boolean(r.first_bet_at),
      createdAt: r.created_at,
      qualifiedAt: r.qualified_at,
    }));

    const completed = referrals.filter((r) => r.status === 'completed');
    const pending = referrals.filter((r) => r.status !== 'completed');
    const totalEarned = roundMoney(
      completed.reduce((sum, r) => sum + Number(r.bonusAmount || 0), 0)
    );

    return res.json({
      referralCode,
      invitePath: `/?ref=${referralCode}`,
      enabled: settings.enabled,
      bonusAmount: settings.bonusAmount,
      minDepositAmount: settings.minDepositAmount,
      stats: {
        totalInvited: referrals.length,
        pendingCount: pending.length,
        completedCount: completed.length,
        totalEarned,
      },
      referrals,
      rewardHint: `Earn ₹${settings.bonusAmount} ONLY after your friend makes their 1st approved deposit (min ₹${settings.minDepositAmount}) and places their 1st bet.`,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
