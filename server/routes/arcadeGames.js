const crypto = require('crypto');
const express = require('express');
const { authenticate } = require('../middleware/auth');
const { GAME_CATEGORIES, GAMES_CATALOG } = require('../data/gamesCatalog');
const {
  executeInstantGameRound,
  getUserGameHistory,
} = require('../services/bettingService');
const {
  getActiveMinesRound,
  startMinesRound,
  revealMinesTile,
  cashoutMinesRound,
  getMinesMultiplier,
} = require('../services/minesService');
const { createShuffledDeck } = require('../services/deckUtils');
const { isGamePaused } = require('../services/gameSettings');
const { assertGameBetAllowed, getAllGameConfigs } = require('../services/gameRegistryService');
const {
  getActiveAviatorFlight,
  startAviatorFlight,
  checkAviatorFlight,
  cashoutAviatorFlight,
} = require('../services/aviatorService');
const { evaluateTeenPattiHand, compareTeenPattiHands } = require('../services/teenPattiUtils');
const {
  PLINKO_MULTIPLIERS,
  getRouletteColor,
  SPIN_WHEEL_SEGMENTS,
} = require('../services/batch2Configs');
const {
  getActiveTowerGame,
  startTowerGame,
  climbTowerFloor,
  cashoutTowerGame,
} = require('../services/towerService');
const { playBaccaratRound } = require('../services/baccaratUtils');
const {
  getActiveBlackjackGame,
  startBlackjackGame,
  blackjackAction,
} = require('../services/blackjackService');
const { getHiLoOdds } = require('../services/hiloService');
const { KENO_GRID_SIZE, KENO_DRAW_COUNT, getKenoMultiplier } = require('../services/kenoConfig');
const {
  simulateQuickLudo,
  simulateSnakesAndLadders,
  CRICKET_MARKETS,
  bowlDelivery,
  generateScratchCard,
} = require('../services/arcadeServices');
const {
  getActivePenalty,
  startPenalty,
  kickPenalty,
  cashoutPenalty,
} = require('../services/penaltyService');
const {
  getActiveBalloon,
  startBalloon,
  pumpBalloon,
  cashoutBalloon,
} = require('../services/balloonService');
const { roundMoney } = require('../services/walletService');
const { createHttpError } = require('../utils/validators');

const router = express.Router();

// Public catalog of all 24 PlayZone games in 4 categories with live status/limits
router.get('/catalog', (_req, res) => {
  const cfgMap = new Map(getAllGameConfigs().map((c) => [c.game_id, c]));
  res.json({
    categories: GAME_CATEGORIES,
    games: GAMES_CATALOG.map((g) => {
      const c = cfgMap.get(g.id);
      return {
        ...g,
        liveStatus: c?.status || 'LIVE',
        minBet: c?.min_bet ?? 1,
        maxBet: c?.max_bet ?? 100000,
        platformFeePct: c?.platform_fee_pct ?? 0,
        isTimedLive: Boolean(c?.isTimedLive),
      };
    }),
  });
});

// Helper route: Dice multiplier preview
router.get('/mines/multipliers', (req, res) => {
  const minesCount = Math.max(1, Math.min(24, Number(req.query.mines) || 3));
  const table = [];
  for (let gems = 1; gems <= 25 - minesCount; gems += 1) {
    table.push({ gems, multiplier: getMinesMultiplier(minesCount, gems) });
  }
  res.json({ minesCount, table });
});

// All gameplay routes below require JWT auth
router.use(authenticate);

function ensureActive(gameId, stake = undefined) {
  if (stake !== undefined) {
    assertGameBetAllowed(gameId, stake);
    return;
  }
  if (isGamePaused(gameId)) {
    throw createHttpError(403, 'This game is temporarily under maintenance by admin.');
  }
}

// Shared per-user history endpoint for any of the 24 games
router.get('/:gameType/history', async (req, res, next) => {
  try {
    const history = await getUserGameHistory(
      req.user.id,
      req.params.gameType,
      req.query.limit || 15
    );
    return res.json({ history });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 1. COIN FLIP (1.96x payout)
// ---------------------------------------------------------------------------
router.post('/coin-flip', async (req, res, next) => {
  try {
    ensureActive('coin_flip');
    const selection = String(req.body?.selection || '').toLowerCase();
    if (selection !== 'heads' && selection !== 'tails') {
      throw createHttpError(400, 'Selection must be heads or tails.');
    }

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'coin_flip',
      selection,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const flip = crypto.randomInt(0, 2) === 0 ? 'heads' : 'tails';
        const won = flip === selection;
        const multiplier = won ? 1.85 : 0;
        const payout = won ? roundMoney(stake * multiplier) : 0;
        return {
          won,
          multiplier,
          payout,
          resultData: { flip, selection },
          publicResult: { flip, selection },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 2. 7 UP 7 DOWN (down 2-6: 2x | seven 7: 5x | up 8-12: 2x)
// ---------------------------------------------------------------------------
router.post('/seven-up-down', async (req, res, next) => {
  try {
    ensureActive('seven_up_down');
    const selection = String(req.body?.selection || '').toLowerCase();
    if (!['down', 'seven', 'up'].includes(selection)) {
      throw createHttpError(400, 'Selection must be down, seven, or up.');
    }

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'seven_up_down',
      selection,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const die1 = crypto.randomInt(1, 7);
        const die2 = crypto.randomInt(1, 7);
        const total = die1 + die2;
        const bucket = total < 7 ? 'down' : total === 7 ? 'seven' : 'up';
        const won = bucket === selection;
        const multiplier = won ? (bucket === 'seven' ? 5 : 2) : 0;
        const payout = won ? roundMoney(stake * multiplier) : 0;
        return {
          won,
          multiplier,
          payout,
          resultData: { die1, die2, total, bucket, selection },
          publicResult: { die1, die2, total, bucket, selection },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 3. DICE (0.00 - 99.99, over / under target 5..95, 2% edge)
// ---------------------------------------------------------------------------
router.post('/dice', async (req, res, next) => {
  try {
    ensureActive('dice');
    const condition = String(req.body?.condition || 'over').toLowerCase();
    const target = Math.floor(Number(req.body?.target));
    if (condition !== 'over' && condition !== 'under') {
      throw createHttpError(400, 'Condition must be over or under.');
    }
    if (!Number.isInteger(target) || target < 5 || target > 95) {
      throw createHttpError(400, 'Target must be an integer between 5 and 95.');
    }

    const winChance = condition === 'over' ? 100 - target : target;
    const multiplier = Math.floor((90 / winChance) * 100) / 100;

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'dice',
      selection: `${condition}:${target}`,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const roll = crypto.randomInt(0, 10000) / 100;
        const won = condition === 'over' ? roll > target : roll < target;
        const payout = won ? roundMoney(stake * multiplier) : 0;
        return {
          won,
          multiplier: won ? multiplier : 0,
          payout,
          resultData: { roll, target, condition, winChance, multiplier },
          publicResult: { roll, target, condition, winChance, multiplier: won ? multiplier : 0 },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 4. DRAGON TIGER (dragon: 2x | tiger: 2x | tie: 8x)
// ---------------------------------------------------------------------------
router.post('/dragon-tiger', async (req, res, next) => {
  try {
    ensureActive('dragon_tiger');
    const selection = String(req.body?.selection || '').toLowerCase();
    if (!['dragon', 'tiger', 'tie'].includes(selection)) {
      throw createHttpError(400, 'Selection must be dragon, tiger, or tie.');
    }

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'dragon_tiger',
      selection,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const deck = createShuffledDeck();
        const dragonCard = deck[0];
        const tigerCard = deck[1];
        const winner =
          dragonCard.value > tigerCard.value
            ? 'dragon'
            : tigerCard.value > dragonCard.value
              ? 'tiger'
              : 'tie';
        const won = winner === selection;
        const multiplier = won ? (winner === 'tie' ? 8 : 2) : 0;
        const payout = won ? roundMoney(stake * multiplier) : 0;
        return {
          won,
          multiplier,
          payout,
          resultData: { dragonCard, tigerCard, winner, selection },
          publicResult: { dragonCard, tigerCard, winner, selection },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 5. ANDAR BAHAR (andar: 1.9x | bahar: 2x)
// ---------------------------------------------------------------------------
router.post('/andar-bahar', async (req, res, next) => {
  try {
    ensureActive('andar_bahar');
    const selection = String(req.body?.selection || '').toLowerCase();
    if (selection !== 'andar' && selection !== 'bahar') {
      throw createHttpError(400, 'Selection must be andar or bahar.');
    }

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'andar_bahar',
      selection,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const deck = createShuffledDeck();
        const jokerCard = deck[0];
        const sequence = [];
        let winner = 'andar';

        for (let i = 1; i < deck.length; i += 1) {
          const card = deck[i];
          const side = i % 2 === 1 ? 'andar' : 'bahar';
          const matched = card.value === jokerCard.value;
          sequence.push({ side, card, matched });
          if (matched) {
            winner = side;
            break;
          }
        }

        const won = winner === selection;
        const multiplier = won ? (winner === 'andar' ? 1.9 : 2) : 0;
        const payout = won ? roundMoney(stake * multiplier) : 0;

        return {
          won,
          multiplier,
          payout,
          resultData: {
            jokerCard,
            winner,
            cardsDealt: sequence.length,
            winningCard: sequence[sequence.length - 1]?.card || null,
            sequence,
          },
          publicResult: {
            jokerCard,
            winner,
            cardsDealt: sequence.length,
            sequence,
            selection,
          },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 6. MINES (Interactive 5x5 server-authoritative game)
// ---------------------------------------------------------------------------
router.get('/mines/active', async (req, res, next) => {
  try {
    const game = await getActiveMinesRound(req.user.id);
    return res.json({ game });
  } catch (err) {
    return next(err);
  }
});

router.post('/mines/start', async (req, res, next) => {
  try {
    ensureActive('mines', req.body?.stake ?? req.body?.amount);
    const result = await startMinesRound({
      userId: req.user.id,
      stake: req.body?.stake ?? req.body?.amount,
      minesCount: req.body?.minesCount ?? 3,
      io: req.app.get('io'),
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    if (err.activeGame) {
      return res.status(err.status || 409).json({
        error: err.message,
        activeGame: err.activeGame,
      });
    }
    return next(err);
  }
});

router.post('/mines/reveal', async (req, res, next) => {
  try {
    const result = await revealMinesTile({
      userId: req.user.id,
      roundId: req.body?.roundId,
      tileIndex: req.body?.tileIndex,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

router.post('/mines/cashout', async (req, res, next) => {
  try {
    const result = await cashoutMinesRound({
      userId: req.user.id,
      roundId: req.body?.roundId,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 7. AVIATOR (Server-authoritative interactive crash game)
// ---------------------------------------------------------------------------
router.get('/aviator/active', async (req, res, next) => {
  try {
    const flight = await getActiveAviatorFlight(req.user.id);
    return res.json({ flight });
  } catch (err) {
    return next(err);
  }
});

router.post('/aviator/start', async (req, res, next) => {
  try {
    ensureActive('aviator', req.body?.stake ?? req.body?.amount);
    const result = await startAviatorFlight({
      userId: req.user.id,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    if (err.activeFlight) {
      return res.status(err.status || 409).json({
        error: err.message,
        activeFlight: err.activeFlight,
      });
    }
    return next(err);
  }
});

router.post('/aviator/check', async (req, res, next) => {
  try {
    const result = await checkAviatorFlight({
      userId: req.user.id,
      roundId: req.body?.roundId,
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

router.post('/aviator/cashout', async (req, res, next) => {
  try {
    const result = await cashoutAviatorFlight({
      userId: req.user.id,
      roundId: req.body?.roundId,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 8. PLINKO (8 or 12 rows, low / medium / high risk)
// ---------------------------------------------------------------------------
router.post('/plinko', async (req, res, next) => {
  try {
    ensureActive('plinko');
    const rows = Number(req.body?.rows) === 12 ? 12 : 8;
    const risk = String(req.body?.risk || 'medium').toLowerCase();
    if (!['low', 'medium', 'high'].includes(risk)) {
      throw createHttpError(400, 'Risk must be low, medium, or high.');
    }

    const multipliers = PLINKO_MULTIPLIERS[rows][risk];

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'plinko',
      selection: `${rows}r-${risk}`,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const path = [];
        let slotIndex = 0;
        for (let i = 0; i < rows; i += 1) {
          const dir = crypto.randomInt(0, 2); // 0 = left, 1 = right
          path.push(dir);
          slotIndex += dir;
        }
        const multiplier = multipliers[slotIndex] ?? 0;
        const payout = roundMoney(stake * multiplier);
        const won = payout >= stake;
        return {
          won: payout > 0,
          status: won ? 'won' : payout > 0 ? 'won' : 'lost',
          multiplier,
          payout,
          resultData: { rows, risk, slotIndex, path, multiplier },
          publicResult: { rows, risk, slotIndex, path, multiplier, multipliers },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 9. LIMBO (targetMultiplier 1.01 - 100 vs random rolled multiplier)
// ---------------------------------------------------------------------------
router.post('/limbo', async (req, res, next) => {
  try {
    ensureActive('limbo');
    const targetMultiplier = roundMoney(req.body?.targetMultiplier);
    if (!Number.isFinite(targetMultiplier) || targetMultiplier < 1.01 || targetMultiplier > 100) {
      throw createHttpError(400, 'Target multiplier must be between 1.01 and 100.');
    }

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'limbo',
      selection: `target@${targetMultiplier.toFixed(2)}x`,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const r = crypto.randomInt(0, 10000) / 10000;
        const rolledMultiplier =
          r < 0.1
            ? 1.0
            : Math.min(1000, Math.max(1.0, Math.floor((0.9 / (1 - r)) * 100) / 100));
        const won = rolledMultiplier >= targetMultiplier;
        const payout = won ? roundMoney(stake * targetMultiplier) : 0;
        return {
          won,
          multiplier: won ? targetMultiplier : 0,
          payout,
          resultData: { targetMultiplier, rolledMultiplier, won },
          publicResult: { targetMultiplier, rolledMultiplier, won },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 10. TEEN PATTI (3-card Player vs Dealer showdown, 2x payout, push refunds)
// ---------------------------------------------------------------------------
router.post('/teen-patti', async (req, res, next) => {
  try {
    ensureActive('teen_patti');

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'teen_patti',
      selection: 'player',
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const deck = createShuffledDeck();
        const playerCards = deck.slice(0, 3);
        const dealerCards = deck.slice(3, 6);
        const playerHand = evaluateTeenPattiHand(playerCards);
        const dealerHand = evaluateTeenPattiHand(dealerCards);
        const cmp = compareTeenPattiHands(playerHand, dealerHand);

        const winner = cmp > 0 ? 'player' : cmp < 0 ? 'dealer' : 'tie';
        const won = winner === 'player';
        const status = winner === 'player' ? 'won' : winner === 'tie' ? 'refunded' : 'lost';
        const multiplier = winner === 'player' ? 1.85 : winner === 'tie' ? 1 : 0;
        const payout = winner === 'player' ? roundMoney(stake * 1.85) : winner === 'tie' ? stake : 0;

        return {
          won,
          status,
          multiplier,
          payout,
          resultData: {
            playerCards,
            dealerCards,
            playerRank: playerHand.label,
            dealerRank: dealerHand.label,
            winner,
          },
          publicResult: {
            playerCards,
            dealerCards,
            playerRank: playerHand.label,
            dealerRank: dealerHand.label,
            winner,
          },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 11. ROULETTE (European single-zero 0-36)
// ---------------------------------------------------------------------------
router.post('/roulette', async (req, res, next) => {
  try {
    ensureActive('roulette');
    const betType = String(req.body?.betType || '').toLowerCase();
    const validTypes = ['red', 'black', 'odd', 'even', 'low', 'high', 'number'];
    if (!validTypes.includes(betType)) {
      throw createHttpError(400, 'Invalid roulette bet type.');
    }

    let pickedNumber = null;
    let selectionLabel = betType;
    if (betType === 'number') {
      pickedNumber = Math.floor(Number(req.body?.number));
      if (!Number.isInteger(pickedNumber) || pickedNumber < 0 || pickedNumber > 36) {
        throw createHttpError(400, 'Number must be between 0 and 36.');
      }
      selectionLabel = `num:${pickedNumber}`;
    }

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'roulette',
      selection: selectionLabel,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const winningNumber = crypto.randomInt(0, 37);
        const winningColor = getRouletteColor(winningNumber);

        let won = false;
        let multiplier = 0;

        if (betType === 'number' && winningNumber === pickedNumber) {
          won = true;
          multiplier = 36;
        } else if (betType === 'red' && winningColor === 'red') {
          won = true;
          multiplier = 2;
        } else if (betType === 'black' && winningColor === 'black') {
          won = true;
          multiplier = 2;
        } else if (betType === 'odd' && winningNumber > 0 && winningNumber % 2 === 1) {
          won = true;
          multiplier = 2;
        } else if (betType === 'even' && winningNumber > 0 && winningNumber % 2 === 0) {
          won = true;
          multiplier = 2;
        } else if (betType === 'low' && winningNumber >= 1 && winningNumber <= 18) {
          won = true;
          multiplier = 2;
        } else if (betType === 'high' && winningNumber >= 19 && winningNumber <= 36) {
          won = true;
          multiplier = 2;
        }

        const payout = won ? roundMoney(stake * multiplier) : 0;
        return {
          won,
          multiplier,
          payout,
          resultData: { winningNumber, winningColor, betType, pickedNumber },
          publicResult: { winningNumber, winningColor, betType, pickedNumber },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 12. SPIN WHEEL (12 multiplier segments up to 10x)
// ---------------------------------------------------------------------------
router.post('/spin-wheel', async (req, res, next) => {
  try {
    ensureActive('spin_wheel');

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'spin_wheel',
      selection: 'spin',
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const segmentIndex = crypto.randomInt(0, SPIN_WHEEL_SEGMENTS.length);
        const segment = SPIN_WHEEL_SEGMENTS[segmentIndex];
        const payout = roundMoney(stake * segment.multiplier);
        const won = payout > 0;
        return {
          won,
          multiplier: segment.multiplier,
          payout,
          resultData: { segmentIndex, label: segment.label, multiplier: segment.multiplier },
          publicResult: { segmentIndex, segment },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 13. TOWER (8 floors × 3 tiles, easy / hard, server-authoritative)
// ---------------------------------------------------------------------------
router.get('/tower/active', async (req, res, next) => {
  try {
    const game = await getActiveTowerGame(req.user.id);
    return res.json({ game });
  } catch (err) {
    return next(err);
  }
});

router.post('/tower/start', async (req, res, next) => {
  try {
    ensureActive('tower', req.body?.stake ?? req.body?.amount);
    const result = await startTowerGame({
      userId: req.user.id,
      stake: req.body?.stake ?? req.body?.amount,
      difficulty: req.body?.difficulty || 'easy',
      io: req.app.get('io'),
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    if (err.activeGame) {
      return res.status(err.status || 409).json({
        error: err.message,
        activeGame: err.activeGame,
      });
    }
    return next(err);
  }
});

router.post('/tower/climb', async (req, res, next) => {
  try {
    const result = await climbTowerFloor({
      userId: req.user.id,
      roundId: req.body?.roundId,
      tileIndex: req.body?.tileIndex,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

router.post('/tower/cashout', async (req, res, next) => {
  try {
    const result = await cashoutTowerGame({
      userId: req.user.id,
      roundId: req.body?.roundId,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 14. BACCARAT (Punto Banco 2-to-3 card drawing rules)
// ---------------------------------------------------------------------------
router.post('/baccarat', async (req, res, next) => {
  try {
    ensureActive('baccarat');
    const selection = String(req.body?.selection || '').toLowerCase();
    if (!['player', 'banker', 'tie'].includes(selection)) {
      throw createHttpError(400, 'Selection must be player, banker, or tie.');
    }

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'baccarat',
      selection,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const dealt = playBaccaratRound();
        let won = false;
        let status = 'lost';
        let multiplier = 0;
        let payout = 0;

        if (dealt.winner === selection) {
          won = true;
          status = 'won';
          multiplier = selection === 'tie' ? 9 : selection === 'banker' ? 1.95 : 2;
          payout = roundMoney(stake * multiplier);
        } else if (dealt.winner === 'tie' && (selection === 'player' || selection === 'banker')) {
          status = 'refunded';
          multiplier = 1;
          payout = stake;
        }

        return {
          won,
          status,
          multiplier,
          payout,
          resultData: { ...dealt, selection },
          publicResult: { ...dealt, selection },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 15. BLACKJACK (Player vs Dealer: Hit / Stand / Double)
// ---------------------------------------------------------------------------
router.get('/blackjack/active', async (req, res, next) => {
  try {
    const game = await getActiveBlackjackGame(req.user.id);
    return res.json({ game });
  } catch (err) {
    return next(err);
  }
});

router.post('/blackjack/start', async (req, res, next) => {
  try {
    ensureActive('blackjack', req.body?.stake ?? req.body?.amount);
    const result = await startBlackjackGame({
      userId: req.user.id,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    if (err.activeGame) {
      return res.status(err.status || 409).json({
        error: err.message,
        activeGame: err.activeGame,
      });
    }
    return next(err);
  }
});

router.post('/blackjack/action', async (req, res, next) => {
  try {
    const result = await blackjackAction({
      userId: req.user.id,
      roundId: req.body?.roundId,
      action: req.body?.action,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 16. HI-LO (Higher/Equal or Lower/Equal vs current card, dynamic odds)
// ---------------------------------------------------------------------------
router.post('/hi-lo', async (req, res, next) => {
  try {
    ensureActive('hi_lo');
    const direction = String(req.body?.direction || '').toLowerCase();
    if (direction !== 'higher' && direction !== 'lower') {
      throw createHttpError(400, 'Direction must be higher or lower.');
    }

    const deck = createShuffledDeck();
    const rawCurrentValue = Number(req.body?.currentValue);
    let currentCard = null;
    let nextCard = deck[0];

    if (Number.isInteger(rawCurrentValue) && rawCurrentValue >= 1 && rawCurrentValue <= 13) {
      currentCard = { value: rawCurrentValue };
      // pick a card distinct from placeholder rank check if desired
      nextCard = deck[0];
    } else {
      currentCard = deck[0];
      nextCard = deck[1];
    }

    const odds = getHiLoOdds(currentCard.value);
    const multiplier = direction === 'higher' ? odds.higherMultiplier : odds.lowerMultiplier;

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'hi_lo',
      selection: `${direction}@${currentCard.value}`,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const won =
          direction === 'higher'
            ? nextCard.value >= currentCard.value
            : nextCard.value <= currentCard.value;
        const payout = won ? roundMoney(stake * multiplier) : 0;
        return {
          won,
          multiplier: won ? multiplier : 0,
          payout,
          resultData: {
            currentValue: currentCard.value,
            nextCard,
            direction,
            oddsMultiplier: multiplier,
          },
          publicResult: {
            currentValue: currentCard.value,
            nextCard,
            direction,
            oddsMultiplier: multiplier,
          },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 17. KENO (Pick 1–10 numbers from 1–40, draw 10 random numbers)
// ---------------------------------------------------------------------------
router.post('/keno', async (req, res, next) => {
  try {
    ensureActive('keno');
    const rawPicks = Array.isArray(req.body?.picks) ? req.body.picks : [];
    const uniquePicks = [...new Set(rawPicks.map((n) => Math.floor(Number(n))))]
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= KENO_GRID_SIZE)
      .sort((a, b) => a - b);

    if (uniquePicks.length < 1 || uniquePicks.length > 10) {
      throw createHttpError(400, 'Select between 1 and 10 unique numbers (1–40).');
    }

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'keno',
      selection: `picks:${uniquePicks.join(',')}`,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const pool = Array.from({ length: KENO_GRID_SIZE }, (_, i) => i + 1);
        for (let i = pool.length - 1; i > 0; i -= 1) {
          const j = crypto.randomInt(0, i + 1);
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        const drawn = pool.slice(0, KENO_DRAW_COUNT).sort((a, b) => a - b);
        const drawnSet = new Set(drawn);
        const hits = uniquePicks.filter((n) => drawnSet.has(n));
        const multiplier = getKenoMultiplier(uniquePicks.length, hits.length);
        const payout = roundMoney(stake * multiplier);
        const won = payout > 0;

        return {
          won,
          multiplier,
          payout,
          resultData: { picks: uniquePicks, drawn, hits, hitCount: hits.length, multiplier },
          publicResult: { picks: uniquePicks, drawn, hits, hitCount: hits.length, multiplier },
        };
      },
    });

    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 18. QUICK LUDO (Race to 20 vs Bot, 1.96x win, tie refunds)
// ---------------------------------------------------------------------------
router.post('/quick-ludo', async (req, res, next) => {
  try {
    ensureActive('quick_ludo');
    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'quick_ludo',
      selection: 'race',
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const race = simulateQuickLudo();
        const won = race.winner === 'player';
        const status = won ? 'won' : race.winner === 'tie' ? 'refunded' : 'lost';
        const multiplier = won ? 1.8 : race.winner === 'tie' ? 1 : 0;
        const payout = won ? roundMoney(stake * 1.8) : race.winner === 'tie' ? stake : 0;
        return {
          won,
          status,
          multiplier,
          payout,
          resultData: race,
          publicResult: race,
        };
      },
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 19. SNAKES & LADDERS (5x5 board, 5 rolls, up to 4x)
// ---------------------------------------------------------------------------
router.post('/snakes-ladders', async (req, res, next) => {
  try {
    ensureActive('snakes_ladders');
    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'snakes_ladders',
      selection: 'climb',
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const run = simulateSnakesAndLadders();
        const payout = roundMoney(stake * run.multiplier);
        const won = payout > 0;
        return {
          won,
          multiplier: run.multiplier,
          payout,
          resultData: {
            finalPos: run.finalPos,
            multiplier: run.multiplier,
            steps: run.steps,
          },
          publicResult: run,
        };
      },
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 20. PENALTY SHOOTOUT (5-shot interactive streak vs goalkeeper)
// ---------------------------------------------------------------------------
router.get('/penalty-shootout/active', async (req, res, next) => {
  try {
    const game = await getActivePenalty(req.user.id);
    return res.json({ game });
  } catch (err) {
    return next(err);
  }
});

router.post('/penalty-shootout/start', async (req, res, next) => {
  try {
    ensureActive('penalty_shootout', req.body?.stake ?? req.body?.amount);
    const result = await startPenalty({
      userId: req.user.id,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    if (err.activeGame) {
      return res.status(err.status || 409).json({
        error: err.message,
        activeGame: err.activeGame,
      });
    }
    return next(err);
  }
});

router.post('/penalty-shootout/kick', async (req, res, next) => {
  try {
    const result = await kickPenalty({
      userId: req.user.id,
      roundId: req.body?.roundId,
      direction: req.body?.direction,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

router.post('/penalty-shootout/cashout', async (req, res, next) => {
  try {
    const result = await cashoutPenalty({
      userId: req.user.id,
      roundId: req.body?.roundId,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 21. CRICKET BALL-BY-BALL (0, 1, 2, 4, 6, wicket)
// ---------------------------------------------------------------------------
router.post('/cricket-bbb', async (req, res, next) => {
  try {
    ensureActive('cricket_bbb');
    const selection = String(req.body?.selection || '').toLowerCase();
    const cfg = CRICKET_MARKETS[selection];
    if (!cfg) {
      throw createHttpError(400, 'Selection must be 0, 1, 2, 4, 6, or wicket.');
    }

    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'cricket_bbb',
      selection,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const delivery = bowlDelivery();
        const won = delivery.outcome === selection;
        const multiplier = won ? cfg.multiplier : 0;
        const payout = won ? roundMoney(stake * multiplier) : 0;
        return {
          won,
          multiplier,
          payout,
          resultData: { ...delivery, selection },
          publicResult: { ...delivery, selection },
        };
      },
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 22. BALLOON POP (Interactive pump & cashout up to 30x)
// ---------------------------------------------------------------------------
router.get('/balloon-pop/active', async (req, res, next) => {
  try {
    const game = await getActiveBalloon(req.user.id);
    return res.json({ game });
  } catch (err) {
    return next(err);
  }
});

router.post('/balloon-pop/start', async (req, res, next) => {
  try {
    ensureActive('balloon_pop', req.body?.stake ?? req.body?.amount);
    const result = await startBalloon({
      userId: req.user.id,
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    if (err.activeGame) {
      return res.status(err.status || 409).json({
        error: err.message,
        activeGame: err.activeGame,
      });
    }
    return next(err);
  }
});

router.post('/balloon-pop/pump', async (req, res, next) => {
  try {
    const result = await pumpBalloon({
      userId: req.user.id,
      roundId: req.body?.roundId,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

router.post('/balloon-pop/cashout', async (req, res, next) => {
  try {
    const result = await cashoutBalloon({
      userId: req.user.id,
      roundId: req.body?.roundId,
      io: req.app.get('io'),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// 23. SCRATCH CARDS (3x3 interactive foil card, match 3 to win up to 50x)
// ---------------------------------------------------------------------------
router.post('/scratch-cards', async (req, res, next) => {
  try {
    ensureActive('scratch_cards');
    const result = await executeInstantGameRound({
      userId: req.user.id,
      gameType: 'scratch_cards',
      selection: 'card',
      stake: req.body?.stake ?? req.body?.amount,
      io: req.app.get('io'),
      computeOutcome: (stake) => {
        const card = generateScratchCard();
        const payout = roundMoney(stake * card.multiplier);
        return {
          won: card.won,
          multiplier: card.multiplier,
          payout,
          resultData: card,
          publicResult: card,
        };
      },
    });
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
