const crypto = require('crypto');

// ---------------------------------------------------------------------------
// 1. QUICK LUDO (Sprint race to 20 against bot)
// ---------------------------------------------------------------------------
const LUDO_FINISH = 20;

function simulateQuickLudo() {
  let playerPos = 0;
  let botPos = 0;
  const turns = [];

  for (let round = 1; round <= 15; round += 1) {
    const playerRoll = crypto.randomInt(1, 7);
    const botRoll = crypto.randomInt(1, 7);
    playerPos = Math.min(LUDO_FINISH, playerPos + playerRoll);
    botPos = Math.min(LUDO_FINISH, botPos + botRoll);

    turns.push({ round, playerRoll, botRoll, playerPos, botPos });

    if (playerPos >= LUDO_FINISH || botPos >= LUDO_FINISH) break;
  }

  const winner =
    playerPos >= LUDO_FINISH && botPos >= LUDO_FINISH
      ? 'tie'
      : playerPos >= LUDO_FINISH
        ? 'player'
        : botPos >= LUDO_FINISH
          ? 'bot'
          : playerPos > botPos
            ? 'player'
            : botPos > playerPos
              ? 'bot'
              : 'tie';

  return { finish: LUDO_FINISH, playerPos, botPos, winner, turns };
}

// ---------------------------------------------------------------------------
// 2. SNAKES & LADDERS (5x5 board 1..25, 5 dice rolls)
// ---------------------------------------------------------------------------
const SNAKES = { 19: 8, 24: 12, 16: 4 };
const LADDERS = { 3: 11, 6: 17, 14: 22 };
const SL_FINISH = 25;
const SL_ROLLS = 5;

function simulateSnakesAndLadders() {
  let pos = 1;
  const steps = [];

  for (let r = 1; r <= SL_ROLLS; r += 1) {
    const roll = crypto.randomInt(1, 7);
    const rawPos = Math.min(SL_FINISH, pos + roll);
    let finalPos = rawPos;
    let event = null;

    if (LADDERS[rawPos]) {
      finalPos = LADDERS[rawPos];
      event = { type: 'ladder', from: rawPos, to: finalPos };
    } else if (SNAKES[rawPos]) {
      finalPos = SNAKES[rawPos];
      event = { type: 'snake', from: rawPos, to: finalPos };
    }

    pos = finalPos;
    steps.push({ rollNumber: r, dice: roll, rawPos, finalPos, event });
    if (pos >= SL_FINISH) break;
  }

  let multiplier = 0;
  if (pos >= SL_FINISH) multiplier = 4;
  else if (pos >= 20) multiplier = 2;
  else if (pos >= 15) multiplier = 1.2;

  return { finalPos: pos, multiplier, steps, snakes: SNAKES, ladders: LADDERS };
}

// ---------------------------------------------------------------------------
// 3. CRICKET BALL-BY-BALL (weighted T20 delivery outcomes)
// ---------------------------------------------------------------------------
const CRICKET_MARKETS = {
  '0': { label: 'Dot (0)', weight: 35, multiplier: 2.6 },
  '1': { label: 'Single (1)', weight: 30, multiplier: 3.0 },
  '2': { label: 'Double (2)', weight: 14, multiplier: 5.5 },
  '4': { label: 'Four (4)', weight: 10, multiplier: 7.5 },
  '6': { label: 'Six (6)', weight: 5, multiplier: 12.0 },
  wicket: { label: 'Wicket!', weight: 6, multiplier: 9.5 },
};

function bowlDelivery() {
  const entries = Object.entries(CRICKET_MARKETS);
  const totalWeight = entries.reduce((sum, [, cfg]) => sum + cfg.weight, 0);
  let pick = crypto.randomInt(0, totalWeight);
  for (const [key, cfg] of entries) {
    if (pick < cfg.weight) {
      return { outcome: key, label: cfg.label };
    }
    pick -= cfg.weight;
  }
  return { outcome: '0', label: 'Dot (0)' };
}

// ---------------------------------------------------------------------------
// 4. SCRATCH CARDS (9-panel grid, match 3 identical symbols to win)
// ---------------------------------------------------------------------------
const SCRATCH_TIERS = [
  { mult: 0, weight: 46 },
  { mult: 0.5, weight: 18 },
  { mult: 1.5, weight: 14 },
  { mult: 2, weight: 10 },
  { mult: 3, weight: 6 },
  { mult: 5, weight: 3.5 },
  { mult: 10, weight: 1.8 },
  { mult: 25, weight: 0.5 },
  { mult: 50, weight: 0.2 },
];

const SCRATCH_POOL = [0.5, 1.5, 2, 3, 5, 10, 25, 50];

function pickWeightedScratchPrize() {
  const scaled = SCRATCH_TIERS.map((t) => ({ ...t, w: Math.round(t.weight * 10) }));
  const total = scaled.reduce((s, t) => s + t.w, 0);
  let r = crypto.randomInt(0, total);
  for (const tier of scaled) {
    if (r < tier.w) return tier.mult;
    r -= tier.w;
  }
  return 0;
}

function generateScratchCard() {
  const winningMult = pickWeightedScratchPrize();
  const tiles = [];

  if (winningMult > 0) {
    // Place exactly 3 copies of the winning multiplier + 6 non-matching distractors (max 2 each)
    tiles.push(winningMult, winningMult, winningMult);
    const counts = new Map();
    const others = SCRATCH_POOL.filter((m) => m !== winningMult);
    while (tiles.length < 9) {
      const candidate = others[crypto.randomInt(0, others.length)];
      const used = counts.get(candidate) || 0;
      if (used < 2) {
        tiles.push(candidate);
        counts.set(candidate, used + 1);
      }
    }
  } else {
    // No 3-of-a-kind match (max 2 per multiplier)
    const counts = new Map();
    while (tiles.length < 9) {
      const candidate = SCRATCH_POOL[crypto.randomInt(0, SCRATCH_POOL.length)];
      const used = counts.get(candidate) || 0;
      if (used < 2) {
        tiles.push(candidate);
        counts.set(candidate, used + 1);
      }
    }
  }

  // Shuffle 9 tiles with CSPRNG
  for (let i = tiles.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }

  return { tiles, multiplier: winningMult, won: winningMult > 0 };
}

module.exports = {
  simulateQuickLudo,
  SNAKES,
  LADDERS,
  simulateSnakesAndLadders,
  CRICKET_MARKETS,
  bowlDelivery,
  generateScratchCard,
};
