// Keno payout tables for 1–10 selected numbers from a 1–40 grid (10 drawn).
const KENO_GRID_SIZE = 40;
const KENO_DRAW_COUNT = 10;

const KENO_PAYOUTS = {
  1: { 1: 3.5 },
  2: { 1: 1.0, 2: 8.0 },
  3: { 2: 3.0, 3: 24.0 },
  4: { 2: 1.5, 3: 8.0, 4: 45.0 },
  5: { 2: 1.2, 3: 4.0, 4: 18.0, 5: 65.0 },
  6: { 3: 2.5, 4: 10.0, 5: 35.0, 6: 80.0 },
  7: { 3: 1.8, 4: 6.0, 5: 20.0, 6: 50.0, 7: 95.0 },
  8: { 4: 4.0, 5: 12.0, 6: 35.0, 7: 70.0, 8: 100.0 },
  9: { 4: 3.0, 5: 8.0, 6: 25.0, 7: 55.0, 8: 85.0, 9: 100.0 },
  10: { 4: 2.0, 5: 6.0, 6: 18.0, 7: 40.0, 8: 75.0, 9: 90.0, 10: 100.0 },
};

function getKenoMultiplier(picksCount, hitsCount) {
  return Number(KENO_PAYOUTS[picksCount]?.[hitsCount] || 0);
}

module.exports = {
  KENO_GRID_SIZE,
  KENO_DRAW_COUNT,
  KENO_PAYOUTS,
  getKenoMultiplier,
};
