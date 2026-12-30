const { GAMES_CATALOG } = require('../data/gamesCatalog');
const { createHttpError } = require('../utils/validators');

// In-memory runtime toggle for pausing/resuming active games immediately.
const gamePauseState = new Map();

for (const game of GAMES_CATALOG) {
  gamePauseState.set(game.id, false);
}

function isGamePaused(gameId) {
  return Boolean(gamePauseState.get(gameId));
}

function setGamePaused(gameId, paused) {
  if (!gamePauseState.has(gameId)) {
    throw createHttpError(404, `Unknown game: ${gameId}`);
  }
  gamePauseState.set(gameId, Boolean(paused));
  return { id: gameId, paused: Boolean(paused) };
}

function getAllGameSettings() {
  return GAMES_CATALOG.filter((g) => g.status === 'live').map((g) => ({
    id: g.id,
    title: g.title,
    category: g.category,
    paused: Boolean(gamePauseState.get(g.id)),
  }));
}

module.exports = {
  isGamePaused,
  setGamePaused,
  getAllGameSettings,
};
