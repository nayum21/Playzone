const crypto = require('crypto');
const express = require('express');
const { query, withTransaction } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { executeAtomicWalletTransaction, roundMoney } = require('../services/walletService');
const { getPaymentSettings, isSafeImageSource } = require('../services/paymentService');
const { createHttpError } = require('../utils/validators');
const { notifyAdminsOfPayment } = require('../services/adminAlertService');

const router = express.Router();

const UTR_REGEX = /^[0-9]{12}$/;
const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

router.use(authenticate);

/**
 * GET /api/payments/settings
 * Returns admin-configurable platform UPI ID, QR code URL, and limits.
 */
router.get('/settings', async (_req, res, next) => {
  try {
    const settings = await getPaymentSettings();
    return res.json({ settings });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/payments/deposits
 * Body: { amount, utr, note?, screenshotUrl? }
 * Creates a pending deposit request while strictly preventing duplicate 12-digit UTRs.
 */
router.post('/deposits', async (req, res, next) => {
  try {
    const settings = await getPaymentSettings();
    const amount = roundMoney(req.body?.amount);
    const utr = String(req.body?.utr || '').replace(/\s+/g, '');
    const note = req.body?.note ? String(req.body.note).trim().slice(0, 400) : null;
    const screenshotUrl = req.body?.screenshotUrl
      ? String(req.body.screenshotUrl).trim()
      : null;

    if (!Number.isFinite(amount) || amount < settings.min_deposit || amount > settings.max_deposit) {
      throw createHttpError(
        400,
        `Deposit amount must be between ${settings.min_deposit} and ${settings.max_deposit}.`
      );
    }
    if (!UTR_REGEX.test(utr)) {
      throw createHttpError(400, 'Enter a valid 12-digit numeric UTR / reference number.');
    }
    if (screenshotUrl && !isSafeImageSource(screenshotUrl)) {
      throw createHttpError(
        400,
        'Screenshot must be an https image URL or PNG/JPG/WEBP image under 1.2 MB.'
      );
    }

    // Explicit pre-check for friendly duplicate message (DB UNIQUE index enforces atomicity)
    const dupRes = await query(`SELECT id FROM deposit_requests WHERE utr = $1 LIMIT 1`, [utr]);
    if (dupRes.rows[0]) {
      throw createHttpError(409, 'This 12-digit UTR number has already been submitted.');
    }

    const insertRes = await query(
      `INSERT INTO deposit_requests (user_id, amount, utr, note, screenshot_url, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       RETURNING id, user_id, amount, utr, note, screenshot_url, status, admin_note, created_at, reviewed_at`,
      [req.user.id, amount.toFixed(2), utr, note, screenshotUrl]
    );

    const row = insertRes.rows[0];
    notifyAdminsOfPayment(req.app.get('io'), {
      kind: 'deposit',
      id: row.id,
      username: req.user.username,
      amount: Number(row.amount),
      detail: `UTR: ${row.utr}`,
      createdAt: row.created_at,
    });
    return res.status(201).json({
      success: true,
      message: 'Deposit request submitted! Awaiting admin approval.',
      deposit: {
        ...row,
        amount: Number(row.amount),
      },
    });
  } catch (err) {
    if (err.code === '23505') {
      return next(createHttpError(409, 'This 12-digit UTR number has already been submitted.'));
    }
    return next(err);
  }
});

/**
 * GET /api/payments/deposits
 * User's own deposit request history.
 */
router.get('/deposits', async (req, res, next) => {
  try {
    const resRows = await query(
      `SELECT id, amount, utr, note, screenshot_url, status, admin_note, created_at, reviewed_at
         FROM deposit_requests
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 50`,
      [req.user.id]
    );
    return res.json({
      deposits: resRows.rows.map((row) => ({ ...row, amount: Number(row.amount) })),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/payments/withdrawals
 * Body: { amount, payoutMethod: 'upi'|'bank', upiId?, accountHolder?, accountNumber?, ifscCode? }
 * Atomically holds/deducts amount via SELECT ... FOR UPDATE and creates a pending request.
 */
router.post('/withdrawals', async (req, res, next) => {
  try {
    const settings = await getPaymentSettings();
    const amount = roundMoney(req.body?.amount);
    const payoutMethod = String(req.body?.payoutMethod || 'upi').toLowerCase();

    if (
      !Number.isFinite(amount) ||
      amount < settings.min_withdrawal ||
      amount > settings.max_withdrawal
    ) {
      throw createHttpError(
        400,
        `Withdrawal amount must be between ${settings.min_withdrawal} and ${settings.max_withdrawal}.`
      );
    }

    if (payoutMethod !== 'upi' && payoutMethod !== 'bank') {
      throw createHttpError(400, 'Payout method must be upi or bank.');
    }

    let upiId = null;
    let accountHolder = null;
    let accountNumber = null;
    let ifscCode = null;

    if (payoutMethod === 'upi') {
      upiId = String(req.body?.upiId || '').trim();
      if (!UPI_REGEX.test(upiId)) {
        throw createHttpError(400, 'Enter a valid UPI ID (e.g. name@okaxis).');
      }
    } else {
      accountHolder = String(req.body?.accountHolder || '').trim().slice(0, 100);
      accountNumber = String(req.body?.accountNumber || '').replace(/\s+/g, '');
      ifscCode = String(req.body?.ifscCode || '').trim().toUpperCase();

      if (!accountHolder) {
        throw createHttpError(400, 'Account holder name is required.');
      }
      if (!/^[0-9]{9,20}$/.test(accountNumber)) {
        throw createHttpError(400, 'Enter a valid bank account number (9–20 digits).');
      }
      if (!IFSC_REGEX.test(ifscCode)) {
        throw createHttpError(400, 'Enter a valid 11-character IFSC code (e.g. HDFC0001234).');
      }
    }

    const result = await withTransaction(async (client) => {
      const requestId = crypto.randomUUID();
      // Hold/deduct amount atomically with SELECT ... FOR UPDATE on users
      const debitRes = await executeAtomicWalletTransaction({
        userId: req.user.id,
        type: 'withdrawal',
        amountDelta: -amount,
        referenceId: `wd-req-${requestId}`,
        status: 'pending',
        client,
      });

      const insRes = await client.query(
        `INSERT INTO withdrawal_requests
           (id, user_id, amount, payout_method, upi_id, account_holder, account_number, ifsc_code, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
         RETURNING id, amount, payout_method, upi_id, account_holder, account_number, ifsc_code, status, admin_note, created_at, reviewed_at`,
        [requestId, req.user.id, amount.toFixed(2), payoutMethod, upiId, accountHolder, accountNumber, ifscCode]
      );

      const row = insRes.rows[0];
      return {
        withdrawal: { ...row, amount: Number(row.amount) },
        balance: debitRes.balance,
        transaction: debitRes.transaction,
      };
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('wallet:update', {
        balance: result.balance,
        transaction: result.transaction,
      });
    }
    notifyAdminsOfPayment(io, {
      kind: 'withdrawal',
      id: result.withdrawal.id,
      username: req.user.username,
      amount: result.withdrawal.amount,
      detail:
        result.withdrawal.payout_method === 'upi'
          ? `UPI: ${result.withdrawal.upi_id}`
          : `Bank: ${result.withdrawal.account_number}`,
      createdAt: result.withdrawal.created_at,
    });

    return res.status(201).json({
      success: true,
      message: 'Withdrawal request submitted. Amount held pending admin payout.',
      ...result,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/payments/withdrawals
 * User's own withdrawal request history.
 */
router.get('/withdrawals', async (req, res, next) => {
  try {
    const resRows = await query(
      `SELECT id, amount, payout_method, upi_id, account_holder, account_number, ifsc_code, status, admin_note, created_at, reviewed_at
         FROM withdrawal_requests
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 50`,
      [req.user.id]
    );
    return res.json({
      withdrawals: resRows.rows.map((row) => ({ ...row, amount: Number(row.amount) })),
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
