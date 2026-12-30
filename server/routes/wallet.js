const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  getWalletBalance,
  getWalletTransactions,
  executeAtomicWalletTransaction,
  roundMoney,
} = require('../services/walletService');
const { createHttpError } = require('../utils/validators');

const router = express.Router();

// All wallet routes require valid JWT authentication
router.use(authenticate);

/**
 * GET /api/wallet/balance
 */
router.get('/balance', async (req, res, next) => {
  try {
    const data = await getWalletBalance(req.user.id);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/wallet/transactions?limit=25&offset=0&type=bet
 */
router.get('/transactions', async (req, res, next) => {
  try {
    const data = await getWalletTransactions(req.user.id, {
      limit: req.query.limit,
      offset: req.query.offset,
      type: req.query.type || null,
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/wallet/demo-topup (admin-only testing helper)
 * Requires valid JWT + role === 'admin' (403 for regular users),
 * AND ENABLE_DEMO_TOPUP=true.
 */
router.post('/demo-topup', requireRole('admin'), async (req, res, next) => {
  try {
    if (process.env.ENABLE_DEMO_TOPUP !== 'true') {
      throw createHttpError(403, 'Demo top-up is disabled in this environment.');
    }

    const amount = roundMoney(req.body?.amount ?? 1000);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 50000) {
      throw createHttpError(400, 'Amount must be between 1 and 50,000.');
    }

    const result = await executeAtomicWalletTransaction({
      userId: req.user.id,
      type: 'bonus',
      amountDelta: amount,
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${req.user.id}`).emit('wallet:update', {
        balance: result.balance,
        transaction: result.transaction,
      });
    }

    return res.json({
      success: true,
      balance: result.balance,
      transaction: result.transaction,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
