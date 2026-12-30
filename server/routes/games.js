const express = require('express');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/colour-prediction', (req, res) => {
  const engine = req.app.get('colorGameEngine');
  return res.json(engine.getPublicSnapshot());
});

router.get('/colour-prediction/my-bets', authenticate, async (req, res, next) => {
  try {
    const engine = req.app.get('colorGameEngine');
    const bets = await engine.getUserBetsForCurrentRound(req.user.id);
    return res.json({ bets });
  } catch (err) {
    return next(err);
  }
});

router.post('/colour-prediction/bet', authenticate, async (req, res, next) => {
  try {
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
