/**
 * Teen Patti 3-card hand ranking & comparison helper.
 * Ace ranks high (14) except in A-2-3 (second highest sequence after A-K-Q in classic rules).
 *
 * Ranks (higher is better):
 *  6 - Trail (Three of a Kind)
 *  5 - Pure Sequence (Straight Flush)
 *  4 - Sequence (Straight)
 *  3 - Color (Flush)
 *  2 - Pair (Two of a Kind)
 *  1 - High Card
 */
function cardPower(card) {
  return card.value === 1 ? 14 : card.value;
}

function isSequence(powersDesc) {
  // Standard descending sequence (e.g. [14,13,12] or [9,8,7])
  if (powersDesc[0] - powersDesc[1] === 1 && powersDesc[1] - powersDesc[2] === 1) {
    return { ok: true, seqStrength: powersDesc[0] };
  }
  // A-2-3 special sequence (second highest in Indian Teen Patti)
  if (powersDesc[0] === 14 && powersDesc[1] === 3 && powersDesc[2] === 2) {
    return { ok: true, seqStrength: 13.5 };
  }
  return { ok: false, seqStrength: 0 };
}

function evaluateTeenPattiHand(cards) {
  const powers = cards.map(cardPower).sort((a, b) => b - a);
  const suits = new Set(cards.map((c) => c.suit));
  const isFlush = suits.size === 1;
  const seq = isSequence(powers);

  // 6: Trail (Three of a kind)
  if (powers[0] === powers[1] && powers[1] === powers[2]) {
    return { rank: 6, label: 'Trail (Trio)', tiebreak: [powers[0], 0, 0] };
  }
  // 5: Pure Sequence (Straight Flush)
  if (isFlush && seq.ok) {
    return { rank: 5, label: 'Pure Sequence', tiebreak: [seq.seqStrength, 0, 0] };
  }
  // 4: Sequence (Straight)
  if (seq.ok) {
    return { rank: 4, label: 'Sequence', tiebreak: [seq.seqStrength, 0, 0] };
  }
  // 3: Color (Flush)
  if (isFlush) {
    return { rank: 3, label: 'Color (Flush)', tiebreak: powers };
  }
  // 2: Pair
  if (powers[0] === powers[1]) {
    return { rank: 2, label: 'Pair', tiebreak: [powers[0], powers[2], 0] };
  }
  if (powers[1] === powers[2]) {
    return { rank: 2, label: 'Pair', tiebreak: [powers[1], powers[0], 0] };
  }
  // 1: High Card
  return { rank: 1, label: 'High Card', tiebreak: powers };
}

function compareTeenPattiHands(handA, handB) {
  if (handA.rank !== handB.rank) return handA.rank > handB.rank ? 1 : -1;
  for (let i = 0; i < 3; i += 1) {
    if (handA.tiebreak[i] !== handB.tiebreak[i]) {
      return handA.tiebreak[i] > handB.tiebreak[i] ? 1 : -1;
    }
  }
  return 0;
}

module.exports = {
  evaluateTeenPattiHand,
  compareTeenPattiHands,
};
