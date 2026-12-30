// Plinko symmetric payout slots for 8, 12, and 16 rows across 3 risk tiers.
const PLINKO_MULTIPLIERS = {
  8: {
    low: [5.0, 1.9, 1.0, 0.9, 0.5, 0.9, 1.0, 1.9, 5.0],
    medium: [12, 2.8, 1.2, 0.6, 0.4, 0.6, 1.2, 2.8, 12],
    high: [26, 3.6, 1.4, 0.3, 0.1, 0.3, 1.4, 3.6, 26],
  },
  12: {
    low: [9.0, 2.8, 1.5, 1.2, 1.0, 0.9, 0.5, 0.9, 1.0, 1.2, 1.5, 2.8, 9.0],
    medium: [30, 10, 3.6, 1.8, 1.0, 0.5, 0.3, 0.5, 1.0, 1.8, 3.6, 10, 30],
    high: [60, 16, 5, 2, 1.0, 0.3, 0.1, 0.3, 1.0, 2, 5, 16, 60],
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

// Spin Wheel segments (12 slices — ~89.2% RTP)
const SPIN_WHEEL_SEGMENTS = [
  { id: 0, label: '0×', multiplier: 0, color: '#334155' },
  { id: 1, label: '1.5×', multiplier: 1.5, color: '#10B981' },
  { id: 2, label: '0.5×', multiplier: 0.5, color: '#F59E0B' },
  { id: 3, label: '2×', multiplier: 2, color: '#06B6D4' },
  { id: 4, label: '0×', multiplier: 0, color: '#334155' },
  { id: 5, label: '1.2×', multiplier: 1.2, color: '#14B8A6' },
  { id: 6, label: '0×', multiplier: 0, color: '#334155' },
  { id: 7, label: '0.5×', multiplier: 0.5, color: '#F59E0B' },
  { id: 8, label: '5×', multiplier: 5, color: '#EC4899' },
  { id: 9, label: '0×', multiplier: 0, color: '#334155' },
  { id: 10, label: '0×', multiplier: 0, color: '#334155' },
  { id: 11, label: '0×', multiplier: 0, color: '#334155' },
];

module.exports = {
  PLINKO_MULTIPLIERS,
  ROULETTE_RED_NUMBERS,
  ROULETTE_WHEEL_ORDER,
  getRouletteColor,
  SPIN_WHEEL_SEGMENTS,
};
