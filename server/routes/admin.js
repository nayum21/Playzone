const express = require('express');
const { query, withTransaction } = require('../config/db');
const { authenticate, requireRole, PUBLIC_USER_COLUMNS, sanitizeUser } = require('../middleware/auth');
const { executeAtomicWalletTransaction, roundMoney, formatTransaction } = require('../services/walletService');
const {
  getAllGameSettings,
  loadGameSettingsFromDb,
  setGamePaused,
  updateGameSettings,
  bulkUpdateGameSettings,
} = require('../services/gameSettings');
const { getAppSetting, getAllAppSettings, setAppSetting } = require('../services/appSettingsService');
const {
  getAllGameConfigs,
  updateGameConfig,
  bulkUpdateGameConfigs,
} = require('../services/gameRegistryService');
const { formatPaymentSettings, getPaymentSettings, isSafeImageSource } = require('../services/paymentService');
const {
  getReferralSettings,
  updateReferralSettings,
  tryQualifyReferral,
} = require('../services/referralService');
const { GAMES_CATALOG } = require('../data/gamesCatalog');
const { sendReminderEmail, sendReminderSms } = require('../services/smsService');
const {
  getAdminAlertConfig,
  updateAdminAlertConfig,
} = require('../services/adminAlertService');
const { assertUuid, createHttpError } = require('../utils/validators');

const router = express.Router();
const GAME_TITLE_MAP = new Map(GAMES_CATALOG.map((g) => [g.id, g.title]));

// Strictly protect EVERY /api/admin/* route with JWT + admin role check
router.use(authenticate, requireRole('admin'));

const STATS_RESET_KEY = 'admin_stats_reset';
const DEFAULT_STATS_RESETS = {
  profitResetAt: null,
  betsResetAt: null,
  depositsResetAt: null,
  withdrawalsResetAt: null,
};

function normalizeStatsResets(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const cleanIso = (v) => {
    if (!v || typeof v !== 'string') return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };
  return {
    profitResetAt: cleanIso(src.profitResetAt),
    betsResetAt: cleanIso(src.betsResetAt),
    depositsResetAt: cleanIso(src.depositsResetAt),
    withdrawalsResetAt: cleanIso(src.withdrawalsResetAt),
  };
}

/**
 * GET /api/admin/overview
 * Total Users, Total Bets Today, Total Bet Volume, Total Payouts, Net Profit/Loss
 * Respects persistent non-destructive reset timestamps stored in app_settings (`admin_stats_reset`).
 */
router.get('/overview', async (_req, res, next) => {
  try {
    const rawResets = await getAppSetting(STATS_RESET_KEY, DEFAULT_STATS_RESETS);
    const resets = normalizeStatsResets(rawResets);

    const [
      usersRes,
      betsCountRes,
      profitRes,
      pendingTxRes,
      depReqRes,
      wdReqRes,
    ] = await Promise.all([
      query(
        `SELECT
           COUNT(*)::int AS total_users,
           COUNT(*) FILTER (WHERE is_banned = true)::int AS banned_users,
           COALESCE(SUM(wallet_balance), 0)::numeric(14,2) AS total_user_balances
         FROM users`
      ),
      query(
        `SELECT
           COUNT(*)::int AS total_bets,
           COUNT(*) FILTER (
             WHERE created_at >= GREATEST(
               date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
               COALESCE($1::timestamptz, '-infinity'::timestamptz)
             )
           )::int AS bets_today
         FROM bets
        WHERE created_at >= COALESCE($1::timestamptz, '-infinity'::timestamptz)`,
        [resets.betsResetAt]
      ),
      query(
        `SELECT
           COALESCE(SUM(stake), 0)::numeric(14,2) AS total_volume,
           COALESCE(SUM(payout), 0)::numeric(14,2) AS total_payouts,
           COALESCE(SUM(stake) FILTER (
             WHERE created_at >= GREATEST(
               date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
               COALESCE($1::timestamptz, '-infinity'::timestamptz)
             )
           ), 0)::numeric(14,2) AS volume_today,
           COALESCE(SUM(payout) FILTER (
             WHERE created_at >= GREATEST(
               date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
               COALESCE($1::timestamptz, '-infinity'::timestamptz)
             )
           ), 0)::numeric(14,2) AS payouts_today
         FROM bets
        WHERE created_at >= COALESCE($1::timestamptz, '-infinity'::timestamptz)`,
        [resets.profitResetAt]
      ),
      query(
        `SELECT
           COUNT(*) FILTER (
             WHERE type = 'deposit'
               AND status = 'pending'
               AND created_at >= COALESCE($1::timestamptz, '-infinity'::timestamptz)
           )::int AS pending_deposits,
           COUNT(*) FILTER (
             WHERE type = 'withdrawal'
               AND status = 'pending'
               AND created_at >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
           )::int AS pending_withdrawals
         FROM transactions`,
        [resets.depositsResetAt, resets.withdrawalsResetAt]
      ),
      query(
        `SELECT
           COALESCE(SUM(amount) FILTER (WHERE status = 'approved'), 0)::numeric(14,2) AS total_approved,
           COALESCE(SUM(amount) FILTER (
             WHERE status = 'approved'
               AND created_at >= GREATEST(
                 date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
                 COALESCE($1::timestamptz, '-infinity'::timestamptz)
               )
           ), 0)::numeric(14,2) AS approved_today,
           COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count
         FROM deposit_requests
        WHERE created_at >= COALESCE($1::timestamptz, '-infinity'::timestamptz)`,
        [resets.depositsResetAt]
      ),
      query(
        `SELECT
           COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0)::numeric(14,2) AS total_paid,
           COALESCE(SUM(amount) FILTER (
             WHERE status = 'paid'
               AND created_at >= GREATEST(
                 date_trunc('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',
                 COALESCE($1::timestamptz, '-infinity'::timestamptz)
               )
           ), 0)::numeric(14,2) AS paid_today,
           COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count
         FROM withdrawal_requests
        WHERE created_at >= COALESCE($1::timestamptz, '-infinity'::timestamptz)`,
        [resets.withdrawalsResetAt]
      ),
    ]);

    const u = usersRes.rows[0] || {};
    const bc = betsCountRes.rows[0] || {};
    const pf = profitRes.rows[0] || {};
    const p = pendingTxRes.rows[0] || {};
    const dep = depReqRes.rows[0] || {};
    const wd = wdReqRes.rows[0] || {};

    const totalVolume = roundMoney(pf.total_volume || 0);
    const totalPayouts = roundMoney(pf.total_payouts || 0);
    const netProfitLoss = roundMoney(totalVolume - totalPayouts);

    const volumeToday = roundMoney(pf.volume_today || 0);
    const payoutsToday = roundMoney(pf.payouts_today || 0);

    return res.json({
      totalUsers: Number(u.total_users || 0),
      bannedUsers: Number(u.banned_users || 0),
      totalUserBalances: roundMoney(u.total_user_balances || 0),
      totalBets: Number(bc.total_bets || 0),
      totalBetsToday: Number(bc.bets_today || 0),
      totalBetVolume: totalVolume,
      totalPayouts,
      netProfitLoss,
      volumeToday,
      payoutsToday,
      netToday: roundMoney(volumeToday - payoutsToday),
      pendingDeposits: Math.max(Number(p.pending_deposits || 0), Number(dep.pending_count || 0)),
      pendingWithdrawals: Math.max(Number(p.pending_withdrawals || 0), Number(wd.pending_count || 0)),
      totalApprovedDeposits: roundMoney(dep.total_approved || 0),
      approvedDepositsToday: roundMoney(dep.approved_today || 0),
      totalPaidWithdrawals: roundMoney(wd.total_paid || 0),
      paidWithdrawalsToday: roundMoney(wd.paid_today || 0),
      resets,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/stats-resets
 * Retrieve current non-destructive dashboard reset baseline timestamps.
 */
router.get('/stats-resets', async (_req, res, next) => {
  try {
    const raw = await getAppSetting(STATS_RESET_KEY, DEFAULT_STATS_RESETS);
    return res.json({ resets: normalizeStatsResets(raw) });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/admin/stats-resets
 * Body: { scope: 'profit' | 'bets' | 'deposits' | 'withdrawals' | 'all' | 'restore_all' }
 * Persists reset timestamps in app_settings without deleting wallets or real ledger rows.
 */
router.post('/stats-resets', async (req, res, next) => {
  try {
    const scope = String(req.body?.scope || '').trim().toLowerCase();
    const allowed = ['profit', 'bets', 'deposits', 'withdrawals', 'all', 'restore_all'];
    if (!allowed.includes(scope)) {
      throw createHttpError(400, `Invalid reset scope. Allowed: ${allowed.join(', ')}`);
    }

    const current = normalizeStatsResets(await getAppSetting(STATS_RESET_KEY, DEFAULT_STATS_RESETS));
    const nowIso = new Date().toISOString();
    let next = { ...current };

    if (scope === 'profit') next.profitResetAt = nowIso;
    else if (scope === 'bets') next.betsResetAt = nowIso;
    else if (scope === 'deposits') next.depositsResetAt = nowIso;
    else if (scope === 'withdrawals') next.withdrawalsResetAt = nowIso;
    else if (scope === 'all') {
      next = {
        profitResetAt: nowIso,
        betsResetAt: nowIso,
        depositsResetAt: nowIso,
        withdrawalsResetAt: nowIso,
      };
    } else if (scope === 'restore_all') {
      next = { ...DEFAULT_STATS_RESETS };
    }

    await setAppSetting(STATS_RESET_KEY, next, req.user.id);

    try {
      await query(
        `INSERT INTO admin_audit_logs (game_key, action, details, updated_by)
         VALUES ($1, $2, $3::jsonb, $4::uuid)`,
        ['global', `stats_reset:${scope}`, JSON.stringify(next), req.user.id]
      );
    } catch {
      // non-fatal if audit table insert fails
    }

    return res.json({ success: true, scope, resets: next });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Game Control & Audit
// ---------------------------------------------------------------------------
router.get('/games/colour-prediction', async (req, res, next) => {
  try {
    const engine = req.app.get('colorGameEngine');
    const snap = await engine.getAdminSnapshot();
    return res.json(snap);
  } catch (err) {
    return next(err);
  }
});

router.post('/games/colour-prediction/override', async (req, res, next) => {
  try {
    const engine = req.app.get('colorGameEngine');
    const result = await engine.setManualOverride({
      mode: req.body?.mode,
      number: req.body?.number,
      color: req.body?.color,
      adminUsername: req.user.username,
      adminId: req.user.id,
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

router.patch('/games/colour-prediction/settings', async (req, res, next) => {
  try {
    const engine = req.app.get('colorGameEngine');
    const updated = await engine.updateSettings({
      paused: req.body?.paused,
      roundDuration: req.body?.roundDuration,
      adminId: req.user.id,
    });
    if (req.body?.paused !== undefined || req.body?.payoutScale !== undefined) {
      await updateGameSettings('colour_prediction', {
        ...(req.body?.paused !== undefined ? { paused: req.body.paused } : {}),
        ...(req.body?.payoutScale !== undefined ? { payoutScale: req.body.payoutScale } : {}),
      });
    }
    return res.json({ success: true, ...updated });
  } catch (err) {
    return next(err);
  }
});

router.get('/games/settings', async (_req, res, next) => {
  try {
    // Always hydrate from PostgreSQL so admin sees true persisted state
    await loadGameSettingsFromDb();
    const statsRes = await query(
      `SELECT game_type,
              COUNT(*)::int AS total_bets,
              COUNT(*) FILTER (WHERE status = 'won')::int AS total_wins,
              COALESCE(SUM(stake), 0)::numeric(14,2) AS total_volume,
              COALESCE(SUM(payout), 0)::numeric(14,2) AS total_payouts
         FROM bets
        GROUP BY game_type`
    );
    const statsMap = new Map(statsRes.rows.map((r) => [r.game_type, r]));
    const games = getAllGameSettings().map((g) => {
      const s = statsMap.get(g.id) || {};
      const totalBets = Number(s.total_bets || 0);
      const totalWins = Number(s.total_wins || 0);
      const totalVolume = roundMoney(s.total_volume || 0);
      const totalPayouts = roundMoney(s.total_payouts || 0);
      return {
        ...g,
        stats: {
          totalBets,
          totalWins,
          actualWinRate: totalBets > 0 ? Math.round((totalWins / totalBets) * 1000) / 10 : 0,
          totalVolume,
          totalPayouts,
          netProfitLoss: roundMoney(totalVolume - totalPayouts),
          actualRtp: totalVolume > 0 ? Math.round((totalPayouts / totalVolume) * 1000) / 10 : 0,
        },
      };
    });
    return res.json({ games });
  } catch (err) {
    return next(err);
  }
});

router.patch('/games/settings/bulk', async (req, res, next) => {
  try {
    const updated = await bulkUpdateGameSettings({
      paused: req.body?.paused,
      payoutScale: req.body?.payoutScale,
    });
    if (req.body?.paused !== undefined) {
      const engine = req.app.get('colorGameEngine');
      await engine.updateSettings({ paused: Boolean(req.body.paused), adminId: req.user.id });
    }
    return res.json({ success: true, games: updated });
  } catch (err) {
    return next(err);
  }
});

router.patch('/games/:gameId/status', async (req, res, next) => {
  try {
    const gameId = req.params.gameId;
    if (!GAME_TITLE_MAP.has(gameId)) {
      throw createHttpError(404, 'Unknown game ID.');
    }
    const payload = {};
    if (req.body?.paused !== undefined) payload.paused = Boolean(req.body.paused);
    if (req.body?.payoutScale !== undefined) payload.payoutScale = req.body.payoutScale;
    const updated =
      Object.keys(payload).length > 0
        ? await updateGameSettings(gameId, payload)
        : await setGamePaused(gameId, Boolean(req.body?.paused));
    if (gameId === 'colour_prediction' && payload.paused !== undefined) {
      const engine = req.app.get('colorGameEngine');
      await engine.updateSettings({ paused: payload.paused, adminId: req.user.id });
    }
    return res.json({ success: true, game: updated });
  } catch (err) {
    return next(err);
  }
});

router.get('/games/rounds', async (req, res, next) => {
  try {
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const gameType = String(req.query.gameType || '').toLowerCase();

    const filters = [];
    const params = [];
    if (gameType && GAME_TITLE_MAP.has(gameType)) {
      params.push(gameType);
      filters.push(`r.game_type = $${params.length}`);
    }
    const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    const [rowsRes, countRes] = await Promise.all([
      query(
        `SELECT r.id, r.game_type, r.result_data, r.status, r.created_at,
                COUNT(b.id)::int AS bet_count,
                COALESCE(SUM(b.stake), 0)::numeric(12,2) AS total_stake,
                COALESCE(SUM(b.payout), 0)::numeric(12,2) AS total_payout
           FROM game_rounds r
           LEFT JOIN bets b ON b.round_id = r.id
          ${whereClause}
          GROUP BY r.id
          ORDER BY r.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      query(`SELECT COUNT(*)::int AS total FROM game_rounds r ${whereClause}`, params),
    ]);

    return res.json({
      rounds: rowsRes.rows.map((row) => ({
        id: row.id,
        game_type: row.game_type,
        game_name: GAME_TITLE_MAP.get(row.game_type) || row.game_type,
        result_data: row.result_data,
        status: row.status,
        bet_count: Number(row.bet_count || 0),
        total_stake: roundMoney(row.total_stake || 0),
        total_payout: roundMoney(row.total_payout || 0),
        created_at: row.created_at,
      })),
      total: countRes.rows[0]?.total || 0,
    });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// User & Wallet Management
// ---------------------------------------------------------------------------
router.get('/users', async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || 'all').toLowerCase();
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 30));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const filters = [];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      filters.push(`(username ILIKE ${p} OR COALESCE(phone,'') ILIKE ${p} OR COALESCE(email,'') ILIKE ${p} OR id::text ILIKE ${p})`);
    }
    if (status === 'banned') {
      filters.push('is_banned = true');
    } else if (status === 'active') {
      filters.push('is_banned = false');
    }

    const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    const [rowsRes, countRes] = await Promise.all([
      query(
        `SELECT ${PUBLIC_USER_COLUMNS}
           FROM users
          ${whereClause}
          ORDER BY created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      query(`SELECT COUNT(*)::int AS total FROM users ${whereClause}`, params),
    ]);

    return res.json({
      users: rowsRes.rows.map(sanitizeUser),
      total: countRes.rows[0]?.total || 0,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/users/:userId/wallet', async (req, res, next) => {
  try {
    const targetUserId = String(req.params.userId || '').trim();
    const action = String(req.body?.action || '').toLowerCase();
    const rawAmount = typeof req.body?.amount === 'string' ? req.body.amount.trim() : req.body?.amount;
    const amount = roundMoney(rawAmount);

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUserId)) {
      throw createHttpError(400, 'Invalid user ID format.');
    }
    if (action !== 'credit' && action !== 'debit') {
      throw createHttpError(400, 'Action must be credit or debit.');
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
      throw createHttpError(400, 'Amount must be between 0.01 and 1,000,000.');
    }

    const delta = action === 'credit' ? amount : -amount;
    const result = await executeAtomicWalletTransaction({
      userId: targetUserId,
      type: 'adjustment',
      amountDelta: delta,
      allowBanned: true,
    });

    const userRes = await query(
      `SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = $1`,
      [targetUserId]
    );
    const updatedUser = userRes.rows[0] ? sanitizeUser(userRes.rows[0]) : null;

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${targetUserId}`).emit('wallet:update', {
        balance: result.balance,
        transaction: result.transaction,
      });
    }

    return res.json({
      success: true,
      balance: result.balance,
      transaction: result.transaction,
      user: updatedUser,
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/users/:userId/status', async (req, res, next) => {
  try {
    const targetUserId = assertUuid(req.params.userId, 'user ID');
    const isBanned = Boolean(req.body?.isBanned);

    if (targetUserId === req.user.id && isBanned) {
      throw createHttpError(400, 'You cannot block your own admin account.');
    }

    const updateRes = await query(
      `UPDATE users
          SET is_banned = $1
        WHERE id = $2
        RETURNING ${PUBLIC_USER_COLUMNS}`,
      [isBanned, targetUserId]
    );

    if (!updateRes.rows[0]) {
      throw createHttpError(404, 'User not found.');
    }

    return res.json({
      success: true,
      user: sanitizeUser(updateRes.rows[0]),
    });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Transactions Review & Bet Logs
// ---------------------------------------------------------------------------
router.get('/transactions', async (req, res, next) => {
  try {
    const type = String(req.query.type || '').toLowerCase();
    const status = String(req.query.status || '').toLowerCase();
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 40));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const filters = [];
    const params = [];

    if (type && type !== 'all') {
      params.push(type);
      filters.push(`t.type = $${params.length}`);
    }
    if (status && status !== 'all') {
      params.push(status);
      filters.push(`t.status = $${params.length}`);
    }

    const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    const [rowsRes, countRes] = await Promise.all([
      query(
        `SELECT t.id, t.user_id, t.type, t.amount, t.balance_after,
                t.reference_id, t.status, t.created_at,
                u.username, u.phone, u.email
           FROM transactions t
           JOIN users u ON u.id = t.user_id
          ${whereClause}
          ORDER BY t.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      query(`SELECT COUNT(*)::int AS total FROM transactions t ${whereClause}`, params),
    ]);

    return res.json({
      transactions: rowsRes.rows.map((row) => ({
        ...formatTransaction(row),
        username: row.username,
        phone: row.phone,
        email: row.email,
      })),
      total: countRes.rows[0]?.total || 0,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/transactions/:txId/review', async (req, res, next) => {
  try {
    const txId = assertUuid(req.params.txId, 'transaction ID');
    const decision = String(req.body?.decision || '').toLowerCase();
    if (decision !== 'approve' && decision !== 'reject') {
      throw createHttpError(400, 'Decision must be approve or reject.');
    }

    const outcome = await withTransaction(async (client) => {
      const txRes = await client.query(
        `SELECT id, user_id, type, amount, balance_after, reference_id, status, created_at
           FROM transactions
          WHERE id = $1
          FOR UPDATE`,
        [txId]
      );
      const tx = txRes.rows[0];
      if (!tx) {
        throw createHttpError(404, 'Transaction not found.');
      }
      if (tx.status !== 'pending') {
        throw createHttpError(409, `Transaction is already ${tx.status}.`);
      }
      if (tx.type !== 'deposit' && tx.type !== 'withdrawal') {
        throw createHttpError(400, 'Only pending deposit or withdrawal requests can be reviewed.');
      }

      const absAmount = roundMoney(Math.abs(Number(tx.amount)));
      let updatedBalance = null;
      let updatedTx = null;

      if (tx.type === 'deposit') {
        if (decision === 'approve') {
          const userRes = await client.query(
            `SELECT id, wallet_balance FROM users WHERE id = $1 FOR UPDATE`,
            [tx.user_id]
          );
          if (!userRes.rows[0]) {
            throw createHttpError(404, 'User not found.');
          }
          const nextBal = roundMoney(Number(userRes.rows[0].wallet_balance) + absAmount);
          await client.query(`UPDATE users SET wallet_balance = $1 WHERE id = $2`, [
            nextBal.toFixed(2),
            tx.user_id,
          ]);
          const updRes = await client.query(
            `UPDATE transactions
                SET status = 'completed',
                    balance_after = $1
              WHERE id = $2
              RETURNING *`,
            [nextBal.toFixed(2), tx.id]
          );
          updatedBalance = nextBal;
          updatedTx = formatTransaction(updRes.rows[0]);
        } else {
          const updRes = await client.query(
            `UPDATE transactions SET status = 'failed' WHERE id = $1 RETURNING *`,
            [tx.id]
          );
          updatedTx = formatTransaction(updRes.rows[0]);
        }
      } else {
        // withdrawal
        if (decision === 'approve') {
          const updRes = await client.query(
            `UPDATE transactions SET status = 'completed' WHERE id = $1 RETURNING *`,
            [tx.id]
          );
          updatedTx = formatTransaction(updRes.rows[0]);
        } else {
          // Rejecting a pending withdrawal refunds the held amount atomically
          const refundRes = await executeAtomicWalletTransaction({
            userId: tx.user_id,
            type: 'refund',
            amountDelta: absAmount,
            referenceId: `refund-wd-${tx.id}`,
            client,
          });
          const updRes = await client.query(
            `UPDATE transactions SET status = 'reversed' WHERE id = $1 RETURNING *`,
            [tx.id]
          );
          updatedBalance = refundRes.balance;
          updatedTx = formatTransaction(updRes.rows[0]);
        }
      }

      return { userId: tx.user_id, transaction: updatedTx, balance: updatedBalance };
    });

    const io = req.app.get('io');
    if (io && outcome.balance !== null) {
      io.to(`user:${outcome.userId}`).emit('wallet:update', {
        balance: outcome.balance,
        transaction: outcome.transaction,
      });
    }
    if (
      decision === 'approve' &&
      outcome.transaction?.type === 'deposit' &&
      outcome.transaction?.status === 'completed'
    ) {
      tryQualifyReferral({ referredUserId: outcome.userId, io }).catch((err) => {
        console.warn('[referral] Legacy deposit qualification failed:', err.message);
      });
    }

    return res.json({ success: true, ...outcome });
  } catch (err) {
    return next(err);
  }
});

router.get('/bets', async (req, res, next) => {
  try {
    const gameType = String(req.query.gameType || '').toLowerCase();
    const status = String(req.query.status || '').toLowerCase();
    const search = String(req.query.search || '').trim();
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 40));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const filters = [];
    const params = [];

    if (gameType && gameType !== 'all') {
      params.push(gameType);
      filters.push(`b.game_type = $${params.length}`);
    }
    if (status && status !== 'all') {
      params.push(status);
      filters.push(`b.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      filters.push(`(u.username ILIKE ${p} OR COALESCE(u.phone,'') ILIKE ${p} OR b.selection ILIKE ${p})`);
    }

    const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    const [rowsRes, countRes] = await Promise.all([
      query(
        `SELECT b.id, b.user_id, b.round_id, b.game_type, b.selection,
                b.stake, b.payout, b.status, b.created_at,
                u.username, u.phone,
                r.result_data
           FROM bets b
           JOIN users u ON u.id = b.user_id
           LEFT JOIN game_rounds r ON r.id = b.round_id
          ${whereClause}
          ORDER BY b.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      query(
        `SELECT COUNT(*)::int AS total
           FROM bets b
           JOIN users u ON u.id = b.user_id
          ${whereClause}`,
        params
      ),
    ]);

    return res.json({
      bets: rowsRes.rows.map((row) => ({
        id: row.id,
        user_id: row.user_id,
        username: row.username,
        phone: row.phone,
        round_id: row.round_id,
        round_code: row.result_data?.roundCode || String(row.round_id || '').slice(0, 8),
        game_type: row.game_type,
        game_name: GAME_TITLE_MAP.get(row.game_type) || row.game_type,
        selection: row.selection,
        stake: roundMoney(row.stake),
        payout: roundMoney(row.payout),
        status: row.status,
        created_at: row.created_at,
      })),
      total: countRes.rows[0]?.total || 0,
    });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Manual UPI / QR Payment Settings, Deposit Requests & Withdrawal Requests
// (Protected by router.use(authenticate, requireRole('admin')) above)
// ---------------------------------------------------------------------------
router.get('/payments/settings', async (_req, res, next) => {
  try {
    const settings = await getPaymentSettings();
    return res.json({ settings });
  } catch (err) {
    return next(err);
  }
});

router.patch('/payments/settings', async (req, res, next) => {
  try {
    const current = await getPaymentSettings();
    const upiId = req.body?.upi_id !== undefined ? String(req.body.upi_id).trim() : current.upi_id;
    const upiName =
      req.body?.upi_name !== undefined ? String(req.body.upi_name).trim() : current.upi_name;
    const qrImageUrl =
      req.body?.qr_image_url !== undefined
        ? String(req.body.qr_image_url || '').trim()
        : current.qr_image_url;
    const minDeposit = roundMoney(req.body?.min_deposit ?? current.min_deposit);
    const maxDeposit = roundMoney(req.body?.max_deposit ?? current.max_deposit);
    const minWithdrawal = roundMoney(req.body?.min_withdrawal ?? current.min_withdrawal);
    const maxWithdrawal = roundMoney(req.body?.max_withdrawal ?? current.max_withdrawal);
    const instructions =
      req.body?.instructions !== undefined
        ? String(req.body.instructions).trim().slice(0, 500)
        : current.instructions;

    if (!upiId) throw createHttpError(400, 'Platform UPI ID is required.');
    if (qrImageUrl && !isSafeImageSource(qrImageUrl)) {
      throw createHttpError(
        400,
        'QR image must be an http(s) URL or PNG/JPG/WEBP base64 image under 1.2 MB.'
      );
    }
    if (minDeposit <= 0 || maxDeposit < minDeposit) {
      throw createHttpError(400, 'Invalid deposit min/max limits.');
    }
    if (minWithdrawal <= 0 || maxWithdrawal < minWithdrawal) {
      throw createHttpError(400, 'Invalid withdrawal min/max limits.');
    }

    const upRes = await query(
      `INSERT INTO payment_settings
         (id, upi_id, upi_name, qr_image_url, min_deposit, max_deposit, min_withdrawal, max_withdrawal, instructions, updated_at)
       VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (id) DO UPDATE SET
         upi_id = EXCLUDED.upi_id,
         upi_name = EXCLUDED.upi_name,
         qr_image_url = EXCLUDED.qr_image_url,
         min_deposit = EXCLUDED.min_deposit,
         max_deposit = EXCLUDED.max_deposit,
         min_withdrawal = EXCLUDED.min_withdrawal,
         max_withdrawal = EXCLUDED.max_withdrawal,
         instructions = EXCLUDED.instructions,
         updated_at = NOW()
       RETURNING *`,
      [
        upiId,
        upiName || 'PlayZone',
        qrImageUrl || null,
        minDeposit.toFixed(2),
        maxDeposit.toFixed(2),
        minWithdrawal.toFixed(2),
        maxWithdrawal.toFixed(2),
        instructions,
      ]
    );

    return res.json({
      success: true,
      message: 'Payment settings saved.',
      settings: formatPaymentSettings(upRes.rows[0]),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/payments/deposits', async (req, res, next) => {
  try {
    const status = String(req.query.status || 'pending').toLowerCase();
    const params = [];
    let where = '';
    if (['pending', 'approved', 'rejected'].includes(status)) {
      params.push(status);
      where = `WHERE d.status = $1`;
    }

    const rowsRes = await query(
      `SELECT d.id, d.user_id, d.amount, d.utr, d.note, d.screenshot_url,
              d.status, d.admin_note, d.reviewed_at, d.created_at,
              u.username, u.phone, u.email
         FROM deposit_requests d
         JOIN users u ON u.id = d.user_id
        ${where}
        ORDER BY d.created_at DESC
        LIMIT 100`,
      params
    );

    return res.json({
      deposits: rowsRes.rows.map((r) => ({ ...r, amount: Number(r.amount) })),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/payments/deposits/:id/review', async (req, res, next) => {
  try {
    const id = assertUuid(req.params.id, 'deposit ID');
    const decision = String(req.body?.decision || '').toLowerCase();
    const adminNote = req.body?.adminNote ? String(req.body.adminNote).trim().slice(0, 300) : null;

    if (decision !== 'approve' && decision !== 'reject') {
      throw createHttpError(400, 'Decision must be approve or reject.');
    }

    const outcome = await withTransaction(async (client) => {
      const depRes = await client.query(
        `SELECT * FROM deposit_requests WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const dep = depRes.rows[0];
      if (!dep) throw createHttpError(404, 'Deposit request not found.');
      if (dep.status !== 'pending') {
        throw createHttpError(409, `Deposit request is already ${dep.status}.`);
      }

      const amount = roundMoney(dep.amount);
      let balance = null;
      let transaction = null;

      if (decision === 'approve') {
        const creditRes = await executeAtomicWalletTransaction({
          userId: dep.user_id,
          type: 'deposit',
          amountDelta: amount,
          referenceId: `dep-req-${dep.id}`,
          status: 'completed',
          allowBanned: true,
          client,
        });
        balance = creditRes.balance;
        transaction = creditRes.transaction;
      }

      const nextStatus = decision === 'approve' ? 'approved' : 'rejected';
      const updRes = await client.query(
        `UPDATE deposit_requests
            SET status = $1,
                admin_note = $2,
                reviewed_by = $3,
                reviewed_at = NOW()
          WHERE id = $4
          RETURNING *`,
        [nextStatus, adminNote, req.user.id, dep.id]
      );

      return {
        userId: dep.user_id,
        deposit: { ...updRes.rows[0], amount },
        balance,
        transaction,
      };
    });

    const io = req.app.get('io');
    if (io && outcome.balance !== null) {
      io.to(`user:${outcome.userId}`).emit('wallet:update', {
        balance: outcome.balance,
        transaction: outcome.transaction,
      });
    }
    if (decision === 'approve') {
      tryQualifyReferral({ referredUserId: outcome.userId, io }).catch((err) => {
        console.warn('[referral] Deposit qualification failed:', err.message);
      });
    }

    return res.json({ success: true, ...outcome });
  } catch (err) {
    return next(err);
  }
});

router.get('/payments/withdrawals', async (req, res, next) => {
  try {
    const status = String(req.query.status || 'pending').toLowerCase();
    const params = [];
    let where = '';
    if (['pending', 'paid', 'rejected'].includes(status)) {
      params.push(status);
      where = `WHERE w.status = $1`;
    }

    const rowsRes = await query(
      `SELECT w.id, w.user_id, w.amount, w.payout_method, w.upi_id,
              w.account_holder, w.account_number, w.ifsc_code,
              w.status, w.admin_note, w.reviewed_at, w.created_at,
              u.username, u.phone, u.email
         FROM withdrawal_requests w
         JOIN users u ON u.id = w.user_id
        ${where}
        ORDER BY w.created_at DESC
        LIMIT 100`,
      params
    );

    return res.json({
      withdrawals: rowsRes.rows.map((r) => ({ ...r, amount: Number(r.amount) })),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/payments/withdrawals/:id/review', async (req, res, next) => {
  try {
    const id = assertUuid(req.params.id, 'withdrawal ID');
    const decision = String(req.body?.decision || '').toLowerCase();
    const adminNote = req.body?.adminNote ? String(req.body.adminNote).trim().slice(0, 300) : null;

    if (decision !== 'paid' && decision !== 'reject') {
      throw createHttpError(400, 'Decision must be paid or reject.');
    }

    const outcome = await withTransaction(async (client) => {
      const wdRes = await client.query(
        `SELECT * FROM withdrawal_requests WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const wd = wdRes.rows[0];
      if (!wd) throw createHttpError(404, 'Withdrawal request not found.');
      if (wd.status !== 'pending') {
        throw createHttpError(409, `Withdrawal request is already ${wd.status}.`);
      }

      const amount = roundMoney(wd.amount);
      let balance = null;
      let transaction = null;

      if (decision === 'paid') {
        await client.query(
          `UPDATE transactions SET status = 'completed' WHERE reference_id = $1`,
          [`wd-req-${wd.id}`]
        );
      } else {
        await client.query(
          `UPDATE transactions SET status = 'reversed' WHERE reference_id = $1`,
          [`wd-req-${wd.id}`]
        );
        const refundRes = await executeAtomicWalletTransaction({
          userId: wd.user_id,
          type: 'refund',
          amountDelta: amount,
          referenceId: `wd-refund-${wd.id}`,
          status: 'completed',
          allowBanned: true,
          client,
        });
        balance = refundRes.balance;
        transaction = refundRes.transaction;
      }

      const updRes = await client.query(
        `UPDATE withdrawal_requests
            SET status = $1,
                admin_note = $2,
                reviewed_by = $3,
                reviewed_at = NOW()
          WHERE id = $4
          RETURNING *`,
        [decision, adminNote, req.user.id, wd.id]
      );

      return {
        userId: wd.user_id,
        withdrawal: { ...updRes.rows[0], amount },
        balance,
        transaction,
      };
    });

    const io = req.app.get('io');
    if (io && outcome.balance !== null) {
      io.to(`user:${outcome.userId}`).emit('wallet:update', {
        balance: outcome.balance,
        transaction: outcome.transaction,
      });
    }

    return res.json({ success: true, ...outcome });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Referral Program Control & Audit
// ---------------------------------------------------------------------------
router.get('/referrals', async (_req, res, next) => {
  try {
    const [settings, statsRes, listRes] = await Promise.all([
      getReferralSettings(),
      query(
        `SELECT
           COUNT(*)::int AS total_referrals,
           COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_referrals,
           COUNT(*) FILTER (WHERE status <> 'completed')::int AS pending_referrals,
           COALESCE(SUM(bonus_amount) FILTER (WHERE status = 'completed'), 0)::numeric(14,2) AS total_bonus_paid
         FROM referrals`
      ),
      query(
        `SELECT r.id, r.referrer_id, r.referred_user_id, r.status, r.bonus_amount,
                r.first_deposit_at, r.first_bet_at, r.created_at, r.qualified_at,
                u1.username AS referrer_username, u1.referral_code AS referrer_code,
                u2.username AS referred_username
           FROM referrals r
           JOIN users u1 ON u1.id = r.referrer_id
           JOIN users u2 ON u2.id = r.referred_user_id
          ORDER BY r.created_at DESC
          LIMIT 100`
      ),
    ]);

    const s = statsRes.rows[0] || {};
    return res.json({
      settings,
      stats: {
        totalReferrals: Number(s.total_referrals || 0),
        completedReferrals: Number(s.completed_referrals || 0),
        pendingReferrals: Number(s.pending_referrals || 0),
        totalBonusPaid: roundMoney(s.total_bonus_paid || 0),
      },
      referrals: listRes.rows.map((r) => ({
        ...r,
        bonus_amount: roundMoney(r.bonus_amount),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/referrals/settings', async (req, res, next) => {
  try {
    const settings = await updateReferralSettings({
      enabled: req.body?.enabled,
      bonusAmount: req.body?.bonusAmount,
      minDepositAmount: req.body?.minDepositAmount,
    });
    return res.json({ success: true, settings });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Synchronized Live Table Timers, Modes & Manual Result Overrides
// ---------------------------------------------------------------------------
router.get('/live-tables', async (req, res, next) => {
  try {
    const engine = req.app.get('liveRoundEngine');
    const tables = engine ? engine.getAllAdminSnapshots() : [];
    const auditLogs = engine ? await engine.getRecentAuditLogs(40) : [];
    return res.json({ tables, auditLogs });
  } catch (err) {
    return next(err);
  }
});

router.patch('/live-tables/:gameKey/config', async (req, res, next) => {
  try {
    const engine = req.app.get('liveRoundEngine');
    const snapshot = await engine.updateConfig(
      req.params.gameKey,
      {
        timerEnabled: req.body?.timerEnabled,
        bettingDuration: req.body?.bettingDuration,
        lockDuration: req.body?.lockDuration,
        resultDuration: req.body?.resultDuration,
        mode: req.body?.mode,
        targetRtp: req.body?.targetRtp,
        paused: req.body?.paused,
      },
      req.user.id
    );
    return res.json({ success: true, table: snapshot });
  } catch (err) {
    return next(err);
  }
});

router.post('/live-tables/:gameKey/override', async (req, res, next) => {
  try {
    const engine = req.app.get('liveRoundEngine');
    const snapshot = await engine.setManualOverride(req.params.gameKey, {
      selection: req.body?.selection,
      adminId: req.user.id,
      adminUsername: req.user.username,
    });
    return res.json({ success: true, table: snapshot });
  } catch (err) {
    return next(err);
  }
});

router.post('/live-tables/:gameKey/next-round', async (req, res, next) => {
  try {
    const engine = req.app.get('liveRoundEngine');
    const snapshot = await engine.forceNextRound(req.params.gameKey, req.user.id);
    return res.json({ success: true, table: snapshot });
  } catch (err) {
    return next(err);
  }
});

router.get('/audit-logs', async (req, res, next) => {
  try {
    const engine = req.app.get('liveRoundEngine');
    const logs = engine ? await engine.getRecentAuditLogs(req.query.limit || 50) : [];
    return res.json({ logs });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Central 24-Game Registry Control (`game_configs` table — single source of truth)
// ---------------------------------------------------------------------------
router.get('/game-configs', async (req, res, next) => {
  try {
    const statsRes = await query(
      `SELECT game_type,
              COUNT(*)::int AS total_bets,
              COUNT(*) FILTER (WHERE status = 'won')::int AS total_wins,
              COALESCE(SUM(stake), 0)::numeric(14,2) AS total_volume,
              COALESCE(SUM(payout), 0)::numeric(14,2) AS total_payouts
         FROM bets
        GROUP BY game_type`
    );
    const statsMap = new Map(statsRes.rows.map((r) => [r.game_type, r]));
    const liveEngine = req.app.get('liveRoundEngine');
    const colourEngine = req.app.get('colorGameEngine');
    const liveMap = new Map(
      (liveEngine ? liveEngine.getAllAdminSnapshots() : []).map((t) => [t.gameKey, t])
    );

    const games = getAllGameConfigs().map((cfg) => {
      const s = statsMap.get(cfg.game_id) || {};
      const totalBets = Number(s.total_bets || 0);
      const totalWins = Number(s.total_wins || 0);
      const totalVolume = roundMoney(s.total_volume || 0);
      const totalPayouts = roundMoney(s.total_payouts || 0);
      return {
        ...cfg,
        stats: {
          totalBets,
          totalWins,
          actualWinRate: totalBets > 0 ? Math.round((totalWins / totalBets) * 1000) / 10 : 0,
          totalVolume,
          totalPayouts,
          netProfitLoss: roundMoney(totalVolume - totalPayouts),
          actualRtp: totalVolume > 0 ? Math.round((totalPayouts / totalVolume) * 1000) / 10 : 0,
        },
        liveTable: liveMap.get(cfg.game_id) || null,
      };
    });

    const colourSnap = colourEngine ? await colourEngine.getAdminSnapshot() : null;
    const auditLogs = liveEngine ? await liveEngine.getRecentAuditLogs(30) : [];
    return res.json({ games, colourSnap, auditLogs });
  } catch (err) {
    return next(err);
  }
});

router.put('/game-configs/bulk', async (req, res, next) => {
  try {
    const items = Array.isArray(req.body?.games) ? req.body.games : [];
    const saved = await bulkUpdateGameConfigs(items, req.user.id);
    const liveEngine = req.app.get('liveRoundEngine');
    const colourEngine = req.app.get('colorGameEngine');
    for (const s of saved) {
      if (liveEngine && liveEngine.GAME_KEYS.includes(s.game_id)) {
        await liveEngine.updateConfig(
          s.game_id,
          { mode: s.result_mode, targetRtp: s.target_rtp, paused: s.status !== 'LIVE' },
          req.user.id
        ).catch(() => {});
      }
      if (s.game_id === 'colour_prediction' && colourEngine) {
        await colourEngine.updateSettings({
          paused: s.status !== 'LIVE',
          adminId: req.user.id,
        }).catch(() => {});
      }
    }
    return res.json({ success: true, count: saved.length, games: saved });
  } catch (err) {
    return next(err);
  }
});

router.patch('/game-configs/:gameId', async (req, res, next) => {
  try {
    const gameId = req.params.gameId;
    const saved = await updateGameConfig(gameId, req.body || {}, req.user.id);
    const liveEngine = req.app.get('liveRoundEngine');
    const colourEngine = req.app.get('colorGameEngine');

    let liveTable = null;
    if (liveEngine && liveEngine.GAME_KEYS.includes(gameId)) {
      const timerPatch = {
        mode: saved.result_mode,
        targetRtp: saved.target_rtp,
        paused: saved.status !== 'LIVE',
      };
      if (req.body?.timerEnabled !== undefined) timerPatch.timerEnabled = Boolean(req.body.timerEnabled);
      if (req.body?.bettingDuration !== undefined) timerPatch.bettingDuration = Number(req.body.bettingDuration);
      if (req.body?.lockDuration !== undefined) timerPatch.lockDuration = Number(req.body.lockDuration);
      if (req.body?.resultDuration !== undefined) timerPatch.resultDuration = Number(req.body.resultDuration);
      liveTable = await liveEngine.updateConfig(gameId, timerPatch, req.user.id);
    }

    if (gameId === 'colour_prediction' && colourEngine) {
      const colPatch = { paused: saved.status !== 'LIVE' };
      if (req.body?.bettingDuration !== undefined) {
        colPatch.roundDuration = Number(req.body.bettingDuration);
      }
      await colourEngine.updateSettings({ ...colPatch, adminId: req.user.id });
    }

    return res.json({ success: true, game: saved, liveTable });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// App Download / APK Settings (PostgreSQL `app_settings` key: app_download_config)
// ---------------------------------------------------------------------------
router.get('/app-download', async (_req, res, next) => {
  try {
    const cfg = await getAppSetting('app_download_config', {});
    return res.json({
      config: {
        apk_download_enabled: Boolean(cfg?.apk_download_enabled),
        apk_download_url: String(cfg?.apk_download_url || ''),
        app_version: String(cfg?.app_version || 'v1.0.0'),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/app-download', async (req, res, next) => {
  try {
    const enabled = Boolean(req.body?.apk_download_enabled);
    const url = String(req.body?.apk_download_url || '').trim();
    const version = String(req.body?.app_version || 'v1.0.0').trim().slice(0, 24) || 'v1.0.0';

    if (url && !/^https?:\/\/\S+$/i.test(url)) {
      throw createHttpError(400, 'APK download URL must start with http:// or https://');
    }
    if (enabled && !url) {
      throw createHttpError(400, 'Provide a valid APK download URL before enabling direct APK download.');
    }

    const nextCfg = {
      apk_download_enabled: enabled,
      apk_download_url: url,
      app_version: version,
    };
    await setAppSetting('app_download_config', nextCfg, req.user.id);
    await query(
      `INSERT INTO admin_audit_logs (game_key, action, details, updated_by)
       VALUES ('app_download', 'UPDATE_APK_SETTINGS', $1::jsonb, $2::uuid)`,
      [JSON.stringify(nextCfg), req.user.id]
    ).catch(() => {});

    return res.json({ success: true, config: nextCfg });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Customer Support Contact Settings (PostgreSQL `app_settings` key: support_config)
// ---------------------------------------------------------------------------
const DEFAULT_SUPPORT_CONFIG = {
  email: 'king0921y@gmail.com',
  phone: '7372980921',
  timings: '10:00 AM – 10:00 PM IST',
};

router.get('/support-settings', async (_req, res, next) => {
  try {
    const cfg = await getAppSetting('support_config', {});
    return res.json({
      config: {
        email: String(cfg?.email || DEFAULT_SUPPORT_CONFIG.email),
        phone: String(cfg?.phone || DEFAULT_SUPPORT_CONFIG.phone),
        timings: String(cfg?.timings || DEFAULT_SUPPORT_CONFIG.timings),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/support-settings', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim();
    const digits = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);
    const timings =
      String(req.body?.timings || DEFAULT_SUPPORT_CONFIG.timings).trim().slice(0, 60) ||
      DEFAULT_SUPPORT_CONFIG.timings;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw createHttpError(400, 'Enter a valid support email address.');
    }
    if (digits.length !== 10) {
      throw createHttpError(400, 'Enter a valid 10-digit support phone/WhatsApp number.');
    }

    const nextCfg = { email, phone: digits, timings };
    await setAppSetting('support_config', nextCfg, req.user.id);
    await query(
      `INSERT INTO admin_audit_logs (game_key, action, details, updated_by)
       VALUES ('support', 'UPDATE_SUPPORT_SETTINGS', $1::jsonb, $2::uuid)`,
      [JSON.stringify(nextCfg), req.user.id]
    ).catch(() => {});

    return res.json({ success: true, config: nextCfg });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Admin Instant Alert Settings (PostgreSQL `app_settings` key: admin_alert_config)
// ---------------------------------------------------------------------------
router.get('/alert-settings', async (_req, res, next) => {
  try {
    const config = await getAdminAlertConfig();
    return res.json({ config });
  } catch (err) {
    return next(err);
  }
});

router.patch('/alert-settings', async (req, res, next) => {
  try {
    const rawEmail = req.body?.admin_email;
    if (rawEmail !== undefined && rawEmail !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(rawEmail).trim())) {
      throw createHttpError(400, 'Enter a valid admin alert email address.');
    }
    const config = await updateAdminAlertConfig(
      {
        enabled: req.body?.enabled,
        email_enabled: req.body?.email_enabled,
        admin_email: rawEmail,
        sound_enabled: req.body?.sound_enabled,
      },
      req.user.id
    );
    await query(
      `INSERT INTO admin_audit_logs (game_key, action, details, updated_by)
       VALUES ('admin_alerts', 'UPDATE_ALERT_SETTINGS', $1::jsonb, $2::uuid)`,
      [JSON.stringify(config), req.user.id]
    ).catch(() => {});
    return res.json({ success: true, config });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// User Reminders & Notifications (In-App + Email/Brevo + SMS/Fast2SMS)
// ---------------------------------------------------------------------------
router.get('/reminders', async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const rowsRes = await query(
      `SELECT r.id, r.target_label, r.user_id, r.broadcast_all, r.title, r.message,
              r.type, r.channels, r.results, r.created_at,
              u.username AS sent_by_username
         FROM reminder_logs r
         LEFT JOIN users u ON u.id = r.sent_by
        ORDER BY r.created_at DESC
        LIMIT $1`,
      [limit]
    );
    return res.json({ logs: rowsRes.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/reminders', async (req, res, next) => {
  try {
    const broadcastAll = Boolean(req.body?.broadcastAll);
    const rawUserId = req.body?.userId ? String(req.body.userId).trim() : '';
    const manualEmail = String(req.body?.targetEmail || '').trim();
    const manualPhone = String(req.body?.targetPhone || '').trim();
    const title = String(req.body?.title || '').trim().slice(0, 160);
    const message = String(req.body?.message || '').trim().slice(0, 1000);
    const rawType = String(req.body?.type || 'reminder').toLowerCase();
    const type = ['reminder', 'bonus', 'alert'].includes(rawType) ? rawType : 'reminder';

    const sendInApp = Boolean(req.body?.sendInApp);
    const sendEmail = Boolean(req.body?.sendEmail);
    const sendSms = Boolean(req.body?.sendSms);

    if (!title || !message) {
      throw createHttpError(400, 'Title and message are required.');
    }
    if (!sendInApp && !sendEmail && !sendSms) {
      throw createHttpError(400, 'Select at least one delivery channel (In-App, Email, or SMS).');
    }

    let targetUser = null;
    if (!broadcastAll && rawUserId) {
      assertUuid(rawUserId, 'user ID');
      const uRes = await query(
        `SELECT id, username, email, phone FROM users WHERE id = $1 LIMIT 1`,
        [rawUserId]
      );
      targetUser = uRes.rows[0] || null;
      if (!targetUser) {
        throw createHttpError(404, 'Selected user not found.');
      }
    }

    const singleEmail = manualEmail || targetUser?.email || '';
    const singlePhone = manualPhone || targetUser?.phone || '';

    if (!broadcastAll && !targetUser && !singleEmail && !singlePhone) {
      throw createHttpError(400, 'Select a user or enter a target email / phone number.');
    }

    const results = {
      inApp: false,
      email: sendEmail ? 'skipped' : 'skipped',
      sms: sendSms ? 'skipped' : 'skipped',
    };
    const meta = { emailSent: 0, emailFailed: 0, smsSent: 0, smsFailed: 0 };
    const io = req.app.get('io');

    // 1. In-App Notification
    if (sendInApp) {
      if (broadcastAll) {
        const ins = await query(
          `INSERT INTO notifications (user_id, title, message, type)
           VALUES (NULL, $1, $2, $3)
           RETURNING id, title, message, type, created_at`,
          [title, message, type]
        );
        results.inApp = true;
        if (io && ins.rows[0]) {
          io.emit('notification:new', { ...ins.rows[0], isBroadcast: true, isRead: false });
        }
      } else if (targetUser) {
        const ins = await query(
          `INSERT INTO notifications (user_id, title, message, type)
           VALUES ($1, $2, $3, $4)
           RETURNING id, title, message, type, created_at`,
          [targetUser.id, title, message, type]
        );
        results.inApp = true;
        if (io && ins.rows[0]) {
          io.to(`user:${targetUser.id}`).emit('notification:new', {
            ...ins.rows[0],
            isBroadcast: false,
            isRead: false,
          });
        }
      } else {
        // Manual email/phone without matched user account — cannot save user-bound In-App row
        results.inApp = false;
      }
    }

    // 2. Email (Brevo) & 3. SMS (Fast2SMS)
    if (broadcastAll) {
      if (sendEmail || sendSms) {
        const usersRes = await query(
          `SELECT id, email, phone FROM users WHERE is_banned = false ORDER BY created_at DESC LIMIT 200`
        );
        const emails = sendEmail
          ? Array.from(
              new Set(
                usersRes.rows
                  .map((u) => String(u.email || '').trim().toLowerCase())
                  .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
              )
            )
          : [];
        const phones = sendSms
          ? Array.from(
              new Set(
                usersRes.rows
                  .map((u) => String(u.phone || '').replace(/\D/g, '').slice(-10))
                  .filter((p) => /^[6-9]\d{9}$/.test(p))
              )
            )
          : [];

        if (sendEmail) {
          if (emails.length === 0) {
            results.email = 'skipped';
          } else {
            for (const em of emails) {
              const r = await sendReminderEmail({ to: em, title, message, type });
              if (r.status === 'sent') meta.emailSent += 1;
              else if (r.status === 'failed') meta.emailFailed += 1;
            }
            results.email = meta.emailSent > 0 ? 'sent' : meta.emailFailed > 0 ? 'failed' : 'skipped';
          }
        }

        if (sendSms) {
          if (phones.length === 0) {
            results.sms = 'skipped';
          } else {
            for (const ph of phones) {
              const r = await sendReminderSms({ phone: ph, message });
              if (r.status === 'sent') meta.smsSent += 1;
              else if (r.status === 'failed') meta.smsFailed += 1;
            }
            results.sms = meta.smsSent > 0 ? 'sent' : meta.smsFailed > 0 ? 'failed' : 'skipped';
          }
        }
      }
    } else {
      if (sendEmail) {
        const r = await sendReminderEmail({ to: singleEmail, title, message, type });
        results.email = r.status;
        if (r.status === 'sent') meta.emailSent = 1;
        else if (r.status === 'failed') meta.emailFailed = 1;
      }
      if (sendSms) {
        const r = await sendReminderSms({ phone: singlePhone, message });
        results.sms = r.status;
        if (r.status === 'sent') meta.smsSent = 1;
        else if (r.status === 'failed') meta.smsFailed = 1;
      }
    }

    const targetLabel = broadcastAll
      ? 'All Users (Broadcast)'
      : targetUser
        ? `${targetUser.username}${targetUser.phone ? ` (${targetUser.phone})` : targetUser.email ? ` (${targetUser.email})` : ''}`
        : singleEmail || singlePhone;

    const channels = { sendInApp, sendEmail, sendSms };
    const logRes = await query(
      `INSERT INTO reminder_logs (target_label, user_id, broadcast_all, title, message, type, channels, results, sent_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::uuid)
       RETURNING id, target_label, user_id, broadcast_all, title, message, type, channels, results, created_at`,
      [
        targetLabel.slice(0, 180),
        targetUser?.id || null,
        broadcastAll,
        title,
        message,
        type,
        JSON.stringify(channels),
        JSON.stringify({ ...results, ...meta }),
        req.user.id,
      ]
    );

    console.log(
      `[Admin Reminder] target="${targetLabel}" | inApp=${results.inApp} | email=${results.email} (${meta.emailSent} ok, ${meta.emailFailed} fail) | sms=${results.sms} (${meta.smsSent} ok, ${meta.smsFailed} fail)`
    );

    return res.json({
      success: true,
      results,
      meta,
      log: { ...logRes.rows[0], sent_by_username: req.user.username },
    });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Admin Support Ticket Inbox (In-App Chat with Screenshots)
// ---------------------------------------------------------------------------
router.get('/support/tickets', async (req, res, next) => {
  try {
    const status = String(req.query.status || 'all').trim().toLowerCase();
    const search = String(req.query.search || '').trim();
    const params = [];
    const where = [];

    if (['open', 'answered', 'closed'].includes(status)) {
      params.push(status);
      where.push(`t.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      where.push(
        `(t.subject ILIKE $${params.length} OR u.username ILIKE $${params.length} OR COALESCE(u.phone,'') ILIKE $${params.length} OR COALESCE(u.email,'') ILIKE $${params.length})`
      );
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [listRes, countRes] = await Promise.all([
      query(
        `SELECT t.id, t.user_id, t.subject, t.category, t.status, t.last_message_at, t.created_at,
                u.username, u.phone, u.email,
                (SELECT COUNT(*)::int FROM support_messages m WHERE m.ticket_id = t.id) AS message_count,
                (SELECT m.message FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
                (SELECT m.sender_role FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_sender
           FROM support_tickets t
           JOIN users u ON u.id = t.user_id
          ${whereSql}
          ORDER BY t.last_message_at DESC
          LIMIT 80`,
        params
      ),
      query(`SELECT COUNT(*)::int AS open_count FROM support_tickets WHERE status = 'open'`),
    ]);

    return res.json({
      tickets: listRes.rows,
      openCount: Number(countRes.rows[0]?.open_count || 0),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/support/tickets/:id', async (req, res, next) => {
  try {
    const id = assertUuid(req.params.id, 'ticket ID');
    const tRes = await query(
      `SELECT t.id, t.user_id, t.subject, t.category, t.status, t.last_message_at, t.created_at,
              u.username, u.phone, u.email, u.wallet_balance
         FROM support_tickets t
         JOIN users u ON u.id = t.user_id
        WHERE t.id = $1`,
      [id]
    );
    const ticket = tRes.rows[0];
    if (!ticket) {
      throw createHttpError(404, 'Support ticket not found.');
    }
    const mRes = await query(
      `SELECT id, ticket_id, sender_role, message, screenshot_url, created_at
         FROM support_messages
        WHERE ticket_id = $1
        ORDER BY created_at ASC`,
      [id]
    );
    return res.json({ ticket, messages: mRes.rows });
  } catch (err) {
    return next(err);
  }
});

router.post('/support/tickets/:id/reply', async (req, res, next) => {
  try {
    const id = assertUuid(req.params.id, 'ticket ID');
    const message = String(req.body?.message || '').trim().slice(0, 2000);
    const screenshotUrl = req.body?.screenshotUrl ? String(req.body.screenshotUrl).trim() : null;

    if (screenshotUrl) {
      if (screenshotUrl.length > 2_200_000) {
        throw createHttpError(400, 'Screenshot must be under 1.5 MB.');
      }
      if (!isSafeImageSource(screenshotUrl)) {
        throw createHttpError(400, 'Invalid screenshot format.');
      }
    }
    if (!message && !screenshotUrl) {
      throw createHttpError(400, 'Enter a reply message or attach a screenshot.');
    }

    const result = await withTransaction(async (client) => {
      const tRes = await client.query(
        `SELECT id, user_id, subject FROM support_tickets WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const ticket = tRes.rows[0];
      if (!ticket) {
        throw createHttpError(404, 'Support ticket not found.');
      }

      const mRes = await client.query(
        `INSERT INTO support_messages (ticket_id, sender_role, sender_id, message, screenshot_url)
         VALUES ($1, 'admin', $2, $3, $4)
         RETURNING id, ticket_id, sender_role, message, screenshot_url, created_at`,
        [id, req.user.id, message, screenshotUrl]
      );

      const uRes = await client.query(
        `UPDATE support_tickets
            SET status = 'answered', last_message_at = NOW()
          WHERE id = $1
          RETURNING id, user_id, subject, category, status, last_message_at, created_at`,
        [id]
      );

      // Push an in-app bell notification so player notices even when Support modal is closed
      const notifRes = await client.query(
        `INSERT INTO notifications (user_id, title, message, type)
         VALUES ($1, $2, $3, 'alert')
         RETURNING id, title, message, type, created_at`,
        [
          ticket.user_id,
          `Support Reply: ${ticket.subject}`.slice(0, 160),
          (message || 'Support attached a screenshot. Open Customer Support → Tickets to view.').slice(0, 500),
        ]
      );

      return { ticket: uRes.rows[0], msg: mRes.rows[0], notif: notifRes.rows[0] };
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${result.ticket.user_id}`).emit('support:reply', {
        ticketId: id,
        ticket: result.ticket,
        message: result.msg,
      });
      io.to(`user:${result.ticket.user_id}`).emit('notification:new', {
        ...result.notif,
        isBroadcast: false,
        isRead: false,
      });
    }

    return res.status(201).json({ success: true, ticket: result.ticket, message: result.msg });
  } catch (err) {
    return next(err);
  }
});

router.patch('/support/tickets/:id/status', async (req, res, next) => {
  try {
    const id = assertUuid(req.params.id, 'ticket ID');
    const status = String(req.body?.status || '').trim().toLowerCase();
    if (!['open', 'answered', 'closed'].includes(status)) {
      throw createHttpError(400, 'Invalid status.');
    }
    const r = await query(
      `UPDATE support_tickets SET status = $1 WHERE id = $2
       RETURNING id, user_id, subject, category, status, last_message_at, created_at`,
      [status, id]
    );
    if (!r.rows[0]) {
      throw createHttpError(404, 'Support ticket not found.');
    }
    return res.json({ success: true, ticket: r.rows[0] });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Generic Persistent App Settings (PostgreSQL `app_settings` table)
// ---------------------------------------------------------------------------
router.get('/app-settings', async (_req, res, next) => {
  try {
    const settings = await getAllAppSettings();
    return res.json({ settings });
  } catch (err) {
    return next(err);
  }
});

router.patch('/app-settings/:key', async (req, res, next) => {
  try {
    const setting = await setAppSetting(req.params.key, req.body?.value, req.user.id);
    return res.json({ success: true, setting });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
