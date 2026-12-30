const GAME_CATEGORIES = [
  { id: 'crash_fast', label: 'Crash & Fast' },
  { id: 'card_table', label: 'Card & Table' },
  { id: 'prediction_wheel', label: 'Prediction & Wheel' },
  { id: 'arcade_sports', label: 'Arcade & Sports' },
];

const GAMES_CATALOG = [
  // Crash & Fast (6) — ALL LIVE!
  { id: 'aviator', title: 'Aviator', category: 'crash_fast', status: 'live', maxMultiplier: '100x' },
  { id: 'mines', title: 'Mines', category: 'crash_fast', status: 'live', maxMultiplier: '24x' },
  { id: 'plinko', title: 'Plinko', category: 'crash_fast', status: 'live', maxMultiplier: '130x' },
  { id: 'limbo', title: 'Limbo', category: 'crash_fast', status: 'live', maxMultiplier: '100x' },
  { id: 'dice', title: 'Dice', category: 'crash_fast', status: 'live', maxMultiplier: '19.6x' },
  { id: 'tower', title: 'Tower', category: 'crash_fast', status: 'live', maxMultiplier: '50x' },

  // Card & Table (6)
  { id: 'dragon_tiger', title: 'Dragon Tiger', category: 'card_table', status: 'live', maxMultiplier: '8x' },
  { id: 'andar_bahar', title: 'Andar Bahar', category: 'card_table', status: 'live', maxMultiplier: '2x' },
  { id: 'teen_patti', title: 'Teen Patti', category: 'card_table', status: 'live', maxMultiplier: '2x' },
  { id: 'baccarat', title: 'Baccarat', category: 'card_table', status: 'live', maxMultiplier: '9x' },
  { id: 'blackjack', title: 'Blackjack', category: 'card_table', status: 'live', maxMultiplier: '2.5x' },
  { id: 'hi_lo', title: 'Hi-Lo', category: 'card_table', status: 'live', maxMultiplier: '50x' },

  // Prediction & Wheel (6)
  { id: 'colour_prediction', title: 'Colour Prediction', category: 'prediction_wheel', status: 'live', maxMultiplier: '9x' },
  { id: 'roulette', title: 'Roulette', category: 'prediction_wheel', status: 'live', maxMultiplier: '36x' },
  { id: 'spin_wheel', title: 'Spin Wheel', category: 'prediction_wheel', status: 'live', maxMultiplier: '10x' },
  { id: 'keno', title: 'Keno', category: 'prediction_wheel', status: 'live', maxMultiplier: '100x' },
  { id: 'seven_up_down', title: '7 Up 7 Down', category: 'prediction_wheel', status: 'live', maxMultiplier: '5x' },
  { id: 'coin_flip', title: 'Coin Flip', category: 'prediction_wheel', status: 'live', maxMultiplier: '1.96x' },

  // Arcade & Sports (6) — ALL LIVE!
  { id: 'quick_ludo', title: 'Quick Ludo', category: 'arcade_sports', status: 'live', maxMultiplier: '1.96x' },
  { id: 'snakes_ladders', title: 'Snakes & Ladders', category: 'arcade_sports', status: 'live', maxMultiplier: '4x' },
  { id: 'penalty_shootout', title: 'Penalty Shootout', category: 'arcade_sports', status: 'live', maxMultiplier: '7.36x' },
  { id: 'cricket_bbb', title: 'Cricket Ball-by-Ball', category: 'arcade_sports', status: 'live', maxMultiplier: '12x' },
  { id: 'balloon_pop', title: 'Balloon Pop', category: 'arcade_sports', status: 'live', maxMultiplier: '30x' },
  { id: 'scratch_cards', title: 'Scratch Cards', category: 'arcade_sports', status: 'live', maxMultiplier: '50x' },
];

const VALID_GAME_TYPES = new Set(GAMES_CATALOG.map((g) => g.id));

module.exports = {
  GAME_CATEGORIES,
  GAMES_CATALOG,
  VALID_GAME_TYPES,
};
