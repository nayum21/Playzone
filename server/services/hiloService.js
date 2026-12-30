const { roundMoney } = require('./walletService');

// Probability of next card (from fresh rank 1..13) being >= or <= current rank
function getHiLoOdds(currentRankValue) {
  const v = Math.max(1, Math.min(13, Number(currentRankValue) || 7));
  const higherCount = 14 - v; // ranks v..13 (inclusive = equal pushes win)
  const lowerCount = v;       // ranks 1..v (inclusive)
  const higherProb = higherCount / 13;
  const lowerProb = lowerCount / 13;
  const edge = 0.96;

  return {
    higherMultiplier: Math.max(1.05, Math.floor((edge / higherProb) * 100) / 100),
    lowerMultiplier: Math.max(1.05, Math.floor((edge / lowerProb) * 100) / 100),
    higherChance: roundMoney(higherProb * 100),
    lowerChance: roundMoney(lowerProb * 100),
  };
}

module.exports = {
  getHiLoOdds,
};
