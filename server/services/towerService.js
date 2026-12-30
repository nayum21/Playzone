const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { assertValidStake, emitUserWallet } = require('./bettingService');
const { getGamePayoutScale } = require('./gameSettings');
const { createHttpError } = require('../utils/validators');

const FLOORS = 8;
const TILES_PER_FLOOR = 3;
const HOUSE_EDGE = 0.92;

function getTowerConfig(difficulty = 'easy') {
  const diff = difficulty === 'hard' ? 'hard' : 'easy';
  const trapsPerFloor = diff === 'hard' ? 2 : 1; // easy: 2 safe of 3; hard: 1 safe of 3
  const safeProb = (TILES_PER_FLOOR - trapsPerFloor) / TILES_PER_FLOOR;
  return { difficulty: diff, trapsPerFloor, safeProb };
}

function getTowerMultiplier(difficulty, floorCleared) {
  if (floorCleared <= 0) return 1;
  const { safeProb } = getTowerConfig(difficulty);
  const raw = (HOUSE_EDGE * getGamePayoutScale('tower')) / Math.pow(safeProb, floorCleared);
  return Math.max(1.01, Math.floor(raw * 100) / 100);
}

function generateTowerLayout(difficulty) {
  const { trapsPerFloor } = getTowerConfig(difficulty);
  const floors = [];
  for (let f = 0; f < FLOORS; f += 1) {
    const idxs = [0, 1, 2];
    for (let i = idxs.length - 1; i > 0; i -= 1) {
      const j = crypto.randomInt(0, i + 1);
      [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
    }
    floors.push(idxs.slice(0, trapsPerFloor).sort((a, b) => a - b));
  }
  return floors;
}

function toPublicTowerState({ round, bet, includeTraps = false }) {
  const data = round.result_data || {};
  const picks = Array.isArray(data.picks) ? data.picks : [];
  const difficulty = data.difficulty || 'easy';
  const currentFloor = picks.length;
  const multiplier = Number(data.multiplier || getTowerMultiplier(difficulty, currentFloor));
  const stake = roundMoney(bet.stake);

  const out = {
    roundId: round.id,
    betId: bet.id,
    status: round.status,
    betStatus: bet.status,
    difficulty,
    floors: FLOORS,
    tilesPerFloor: TILES_PER_FLOOR,
    currentFloor,
    picks,
    hitTile: data.hitTile ?? null,
    stake,
    payout: roundMoney(bet.payout || 0),
    multiplier,
    nextMultiplier:
      currentFloor < FLOORS ? getTowerMultiplier(difficulty, currentFloor + 1) : multiplier,
    potentialPayout: roundMoney(stake * multiplier),
  };

  if (includeTraps || round.status === 'settled') {
    out.traps = Array.isArray(data.traps) ? data.traps : [];
  }
  return out;
}

async function getActiveTowerGame(userId) {
  const res = await query(
    `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
            b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
       FROM bets b
       JOIN game_rounds r ON r.id = b.round_id
      WHERE b.user_id = $1 AND b.game_type = 'tower' AND r.status = 'open' AND b.status = 'placed'
      ORDER BY b.created_at DESC
      LIMIT 1`,
    [userId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return toPublicTowerState({
    round: { id: row.r_id, status: row.r_status, result_data: row.r_result_data },
    bet: { id: row.b_id, stake: row.b_stake, payout: row.b_payout, status: row.b_status },
  });
}

async function startTowerGame({ userId, stake, difficulty = 'easy', io }) {
  const safeStake = assertValidStake(stake);
  const cfg = getTowerConfig(difficulty);
  const existing = await getActiveTowerGame(userId);
  if (existing) {
    throw createHttpError(409, 'Finish or cash out your current Tower run first.', {
      activeGame: existing,
    });
  }

  const traps = generateTowerLayout(cfg.difficulty);
  const initialData = {
    difficulty: cfg.difficulty,
    traps,
    picks: [],
    multiplier: 1,
    hitTile: null,
  };

  const result = await withTransaction(async (client) => {
    const betId = crypto.randomUUID();
    const debitRes = await executeAtomicWalletTransaction({
      userId,
      type: 'bet',
      amountDelta: -safeStake,
      referenceId: `bet-${betId}`,
      client,
    });

    const roundRes = await client.query(
      `INSERT INTO game_rounds (game_type, result_data, status)
       VALUES ('tower', $1::jsonb, 'open')
       RETURNING id, status, result_data`,
      [JSON.stringify(initialData)]
    );
    const round = roundRes.rows[0];

    const betRes = await client.query(
      `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
       VALUES ($1, $2, $3, 'tower', $4, $5, 0, 'placed')
       RETURNING id, stake, payout, status`,
      [betId, userId, round.id, `tower:${cfg.difficulty}`, safeStake.toFixed(2)]
    );

    return {
      game: toPublicTowerState({ round, bet: betRes.rows[0] }),
      balance: debitRes.balance,
      transaction: debitRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

async function climbTowerFloor({ userId, roundId, tileIndex, io }) {
  const tile = Math.floor(Number(tileIndex));
  if (!Number.isInteger(tile) || tile < 0 || tile >= TILES_PER_FLOOR) {
    throw createHttpError(400, 'Tile index must be 0, 1, or 2.');
  }
  if (!roundId) throw createHttpError(400, 'roundId is required.');

  const result = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
         FROM game_rounds r
         JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'tower'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );
    const row = lockedRes.rows[0];
    if (!row) throw createHttpError(404, 'Tower game not found.');
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'Tower game is already settled.');
    }

    const data = row.r_result_data || {};
    const difficulty = data.difficulty || 'easy';
    const traps = Array.isArray(data.traps) ? data.traps : [];
    const picks = Array.isArray(data.picks) ? [...data.picks] : [];
    const floorIdx = picks.length;
    const stake = roundMoney(row.b_stake);

    if (floorIdx >= FLOORS) {
      throw createHttpError(409, 'All floors already cleared.');
    }

    const floorTraps = traps[floorIdx] || [];
    if (floorTraps.includes(tile)) {
      const nextData = { ...data, picks, hitTile: { floor: floorIdx, tile }, multiplier: 0 };
      await client.query(
        `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
        [JSON.stringify(nextData), row.r_id]
      );
      await client.query(`UPDATE bets SET status = 'lost', payout = 0 WHERE id = $1`, [row.b_id]);
      const balRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);
      return {
        hitTrap: true,
        cleared: false,
        game: toPublicTowerState({
          round: { id: row.r_id, status: 'settled', result_data: nextData },
          bet: { id: row.b_id, stake, payout: 0, status: 'lost' },
          includeTraps: true,
        }),
        balance: roundMoney(balRes.rows[0]?.wallet_balance || 0),
        transaction: null,
      };
    }

    picks.push(tile);
    const multiplier = getTowerMultiplier(difficulty, picks.length);
    const clearedAll = picks.length >= FLOORS;

    if (clearedAll) {
      const payout = roundMoney(stake * multiplier);
      const nextData = { ...data, picks, multiplier, hitTile: null };
      await client.query(
        `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
        [JSON.stringify(nextData), row.r_id]
      );
      await client.query(
        `UPDATE bets SET status = 'won', payout = $1, selection = $2 WHERE id = $3`,
        [payout.toFixed(2), `tower:${difficulty}|f${picks.length}`, row.b_id]
      );
      const creditRes = await executeAtomicWalletTransaction({
        userId,
        type: 'win',
        amountDelta: payout,
        referenceId: `win-bet-${row.b_id}`,
        client,
      });
      return {
        hitTrap: false,
        cleared: true,
        game: toPublicTowerState({
          round: { id: row.r_id, status: 'settled', result_data: nextData },
          bet: { id: row.b_id, stake, payout, status: 'won' },
          includeTraps: true,
        }),
        balance: creditRes.balance,
        transaction: creditRes.transaction,
      };
    }

    const nextData = { ...data, picks, multiplier, hitTile: null };
    await client.query(
      `UPDATE game_rounds SET result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextData), row.r_id]
    );
    await client.query(
      `UPDATE bets SET selection = $1 WHERE id = $2`,
      [`tower:${difficulty}|f${picks.length}`, row.b_id]
    );
    const balRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);

    return {
      hitTrap: false,
      cleared: false,
      game: toPublicTowerState({
        round: { id: row.r_id, status: 'open', result_data: nextData },
        bet: { id: row.b_id, stake, payout: 0, status: 'placed' },
      }),
      balance: roundMoney(balRes.rows[0]?.wallet_balance || 0),
      transaction: null,
    };
  });

  if (result.transaction) emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

async function cashoutTowerGame({ userId, roundId, io }) {
  if (!roundId) throw createHttpError(400, 'roundId is required.');

  const result = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
         FROM game_rounds r
         JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'tower'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );
    const row = lockedRes.rows[0];
    if (!row) throw createHttpError(404, 'Tower game not found.');
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'Tower game is already settled.');
    }

    const data = row.r_result_data || {};
    const picks = Array.isArray(data.picks) ? data.picks : [];
    if (picks.length === 0) {
      throw createHttpError(400, 'Clear at least one floor before cashing out.');
    }

    const difficulty = data.difficulty || 'easy';
    const multiplier = getTowerMultiplier(difficulty, picks.length);
    const stake = roundMoney(row.b_stake);
    const payout = roundMoney(stake * multiplier);
    const finalData = { ...data, multiplier, cashedOut: true };

    await client.query(
      `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(finalData), row.r_id]
    );
    await client.query(
      `UPDATE bets SET status = 'won', payout = $1, selection = $2 WHERE id = $3`,
      [payout.toFixed(2), `tower:${difficulty}|f${picks.length}`, row.b_id]
    );

    const creditRes = await executeAtomicWalletTransaction({
      userId,
      type: 'win',
      amountDelta: payout,
      referenceId: `win-bet-${row.b_id}`,
      client,
    });

    return {
      game: toPublicTowerState({
        round: { id: row.r_id, status: 'settled', result_data: finalData },
        bet: { id: row.b_id, stake, payout, status: 'won' },
        includeTraps: true,
      }),
      balance: creditRes.balance,
      transaction: creditRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

module.exports = {
  FLOORS,
  TILES_PER_FLOOR,
  getTowerMultiplier,
  getActiveTowerGame,
  startTowerGame,
  climbTowerFloor,
  cashoutTowerGame,
};
