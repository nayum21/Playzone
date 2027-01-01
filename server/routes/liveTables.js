const express = require('express');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Public list of all live timed table game snapshots
router.get('/games', (req, res) => {
  const engine = req.app.get('liveRoundEngine');
  if (!engine) return res.json({ games: [] });
  return res.json({ games: engine.getAllPublicSnapshots() });
});

// Public live state for one timed table
router.get('/:gameKey/state', (req, res) => {
  const engine = req.app.get('liveRoundEngine');
  const snap = engine?.getPublicSnapshot(req.params.gameKey);
  if (!snap) return res.status(404).json({ error: 'Live table not found.' });
  return res.json(snap);
});

// Current authenticated user's bets for the active round
router.get('/:gameKey/my-bets', authenticate, async (req, res, next) => {
  try {
    const engine = req.app.get('liveRoundEngine');
    const bets = await engine.getUserBetsForCurrentRound(req.params.gameKey, req.user.id);
    return res.json({ bets });
  } catch (err) {
    return next(err);
  }
});

// Place atomic bet strictly during BETTING phase
router.post('/:gameKey/bet', authenticate, async (req, res, next) => {
  try {
    const engine = req.app.get('liveRoundEngine');
    const result = await engine.placeBet({
      gameKey: req.params.gameKey,
      userId: req.user.id,
      selection: req.body?.selection,
      stake: req.body?.stake ?? req.body?.amount,
      roundId: req.body?.roundId,
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
