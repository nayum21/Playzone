/**
 * Shared helpers for zero-lag optimistic game actions.
 */
export function roundCoins(value) {
  return Math.max(0, Math.round((Number(value) + Number.EPSILON) * 100) / 100);
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function prependHistory(prev, bet, max = 12) {
  if (!bet) return prev;
  const deduped = prev.filter((item) => item.id !== bet.id);
  return [bet, ...deduped].slice(0, max);
}
