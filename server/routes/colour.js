const express = require('express');
const { authenticate } = require('../middleware/auth');
const { isGamePaused } = require('../services/gameSettings');
const { createHttpError } = require('../utils/validators');

const router = express.Router();

/**
 * GET /api/colour/state
 * Current 60s round state + recent 20 history entries
 */
router.get('/state', (req, res) => {
  const engine = req.app.get('colorGameEngine');
  return res.json(engine.getPublicSnapshot());
});

/**
 * GET /api/colour/history
 * Recent 20 settled Colour Prediction rounds
 */
router.get('/history', async (req, res, next) => {
  try {
    const engine = req.app.get('colorGameEngine');
    const history = await engine.getHistory(req.query.limit || 20);
    return res.json({ history });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/colour/my-bets (JWT protected)
 */
router.get('/my-bets', authenticate, async (req, res, next) => {
  try {
    const engine = req.app.get('colorGameEngine');
    const bets = await engine.getUserBetsForCurrentRound(req.user.id);
    return res.json({ bets });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/colour/bet (JWT protected)
 * Body: { selection: 'green'|'red'|'violet'|'0'..'9', stake: number, roundId?: uuid }
 */
router.post('/bet', authenticate, async (req, res, next) => {
  try {
    if (isGamePaused('colour_prediction')) {
      throw createHttpError(403, 'Colour Prediction is temporarily paused by admin.');
    }
    const engine = req.app.get('colorGameEngine');
    const { selection, stake, amount, roundId } = req.body || {};
    const result = await engine.placeBet({
      userId: req.user.id,
      selection,
      stake: stake ?? amount,
      roundId,
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
