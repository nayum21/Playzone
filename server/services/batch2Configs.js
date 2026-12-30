// Plinko symmetric payout slots for 8, 12, and 16 rows across 3 risk tiers.
const PLINKO_MULTIPLIERS = {
  8: {
    low: [5.6, 2.1, 1.1, 1, 0.5, 1, 1.1, 2.1, 5.6],
    medium: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13],
    high: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29],
  },
  12: {
    low: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
    medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
    high: [130, 26, 9, 4, 1.5, 0.4, 0.2, 0.4, 1.5, 4, 9, 26, 130],
  },
};

// European single-zero roulette red numbers
const ROULETTE_RED_NUMBERS = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

// Wheel order (European single-zero 37 pockets)
const ROULETTE_WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];

function getRouletteColor(num) {
  if (num === 0) return 'green';
  return ROULETTE_RED_NUMBERS.has(num) ? 'red' : 'black';
}

// Spin Wheel segments (12 slices)
const SPIN_WHEEL_SEGMENTS = [
  { id: 0, label: '0×', multiplier: 0, color: '#334155' },
  { id: 1, label: '1.5×', multiplier: 1.5, color: '#10B981' },
  { id: 2, label: '0.5×', multiplier: 0.5, color: '#F59E0B' },
  { id: 3, label: '2×', multiplier: 2, color: '#06B6D4' },
  { id: 4, label: '0×', multiplier: 0, color: '#334155' },
  { id: 5, label: '3×', multiplier: 3, color: '#8B5CF6' },
  { id: 6, label: '0.5×', multiplier: 0.5, color: '#F59E0B' },
  { id: 7, label: '1.2×', multiplier: 1.2, color: '#14B8A6' },
  { id: 8, label: '5×', multiplier: 5, color: '#EC4899' },
  { id: 9, label: '0×', multiplier: 0, color: '#334155' },
  { id: 10, label: '2×', multiplier: 2, color: '#06B6D4' },
  { id: 11, label: '10×', multiplier: 10, color: '#EAB308' },
];

module.exports = {
  PLINKO_MULTIPLIERS,
  ROULETTE_RED_NUMBERS,
  ROULETTE_WHEEL_ORDER,
  getRouletteColor,
  SPIN_WHEEL_SEGMENTS,
};
