const { createShuffledDeck } = require('./deckUtils');

function baccaratCardValue(card) {
  if (card.value >= 10) return 0; // 10, J, Q, K = 0
  return card.value; // A = 1, 2-9 = face value
}

function handTotal(cards) {
  return cards.reduce((sum, c) => sum + baccaratCardValue(c), 0) % 10;
}

/**
 * Standard Punto Banco 2-to-3 card drawing rules.
 */
function playBaccaratRound() {
  const deck = createShuffledDeck();
  let ptr = 0;
  const draw = () => deck[ptr++];

  const playerCards = [draw(), draw()];
  const bankerCards = [draw(), draw()];

  let playerTotal = handTotal(playerCards);
  let bankerTotal = handTotal(bankerCards);

  const isNatural = playerTotal >= 8 || bankerTotal >= 8;

  if (!isNatural) {
    let playerThirdValue = null;
    if (playerTotal <= 5) {
      const p3 = draw();
      playerCards.push(p3);
      playerThirdValue = baccaratCardValue(p3);
      playerTotal = handTotal(playerCards);
    }

    if (playerThirdValue === null) {
      // Player stood on 6 or 7: Banker draws on 0-5
      if (bankerTotal <= 5) {
        bankerCards.push(draw());
        bankerTotal = handTotal(bankerCards);
      }
    } else {
      // Standard Banker 3rd card tableau
      const shouldBankerDraw =
        bankerTotal <= 2 ||
        (bankerTotal === 3 && playerThirdValue !== 8) ||
        (bankerTotal === 4 && playerThirdValue >= 2 && playerThirdValue <= 7) ||
        (bankerTotal === 5 && playerThirdValue >= 4 && playerThirdValue <= 7) ||
        (bankerTotal === 6 && (playerThirdValue === 6 || playerThirdValue === 7));

      if (shouldBankerDraw) {
        bankerCards.push(draw());
        bankerTotal = handTotal(bankerCards);
      }
    }
  }

  const winner =
    playerTotal > bankerTotal ? 'player' : bankerTotal > playerTotal ? 'banker' : 'tie';

  return {
    playerCards,
    bankerCards,
    playerTotal,
    bankerTotal,
    winner,
    isNatural,
  };
}

module.exports = {
  baccaratCardValue,
  handTotal,
  playBaccaratRound,
};
