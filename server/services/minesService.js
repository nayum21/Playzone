const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { assertValidStake, emitUserWallet } = require('./bettingService');
const { getGamePayoutScale } = require('./gameSettings');
const { createHttpError } = require('../utils/validators');

const GRID_SIZE = 25;
const HOUSE_EDGE_FACTOR = 0.92; // 8% edge

function combinations(n, k) {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let result = 1;
  const m = Math.min(k, n - k);
  for (let i = 1; i <= m; i += 1) {
    result = (result * (n - m + i)) / i;
  }
  return result;
}

function getMinesMultiplier(minesCount, revealedSafeCount) {
  if (revealedSafeCount <= 0) return 1;
  const totalComb = combinations(GRID_SIZE, revealedSafeCount);
  const safeComb = combinations(GRID_SIZE - minesCount, revealedSafeCount);
  if (safeComb <= 0) return 1;
  const scale = getGamePayoutScale('mines');
  const raw = (totalComb / safeComb) * HOUSE_EDGE_FACTOR * scale;
  return Math.max(1.01, Math.floor(raw * 100) / 100);
}

function pickMineIndices(minesCount) {
  const pool = Array.from({ length: GRID_SIZE }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, minesCount).sort((a, b) => a - b);
}

function toPublicMinesState({ round, bet, includeMines = false }) {
  const data = round.result_data || {};
  const revealedTiles = Array.isArray(data.revealedTiles) ? data.revealedTiles : [];
  const minesCount = Number(data.minesCount || 3);
  const multiplier = Number(data.multiplier || getMinesMultiplier(minesCount, revealedTiles.length));
  const stake = Number(bet.stake);

  const publicState = {
    roundId: round.id,
    betId: bet.id,
    status: round.status,
    betStatus: bet.status,
    stake,
    payout: Number(bet.payout),
    minesCount,
    revealedTiles,
    hitTile: data.hitTile ?? null,
    multiplier,
    nextMultiplier:
      revealedTiles.length + minesCount < GRID_SIZE
        ? getMinesMultiplier(minesCount, revealedTiles.length + 1)
        : multiplier,
    potentialPayout: roundMoney(stake * multiplier),
  };

  if (includeMines || round.status === 'settled') {
    publicState.mineIndices = Array.isArray(data.mineIndices) ? data.mineIndices : [];
  }

  return publicState;
}

async function getActiveMinesRound(userId) {
  const res = await query(
    `SELECT r.id AS r_id, r.game_type AS r_game_type, r.result_data AS r_result_data,
            r.status AS r_status, r.created_at AS r_created_at,
            b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
       FROM bets b
       JOIN game_rounds r ON r.id = b.round_id
      WHERE b.user_id = $1
        AND b.game_type = 'mines'
        AND r.status = 'open'
        AND b.status = 'placed'
      ORDER BY b.created_at DESC
      LIMIT 1`,
    [userId]
  );

  const row = res.rows[0];
  if (!row) return null;

  return toPublicMinesState({
    round: {
      id: row.r_id,
      status: row.r_status,
      result_data: row.r_result_data,
    },
    bet: {
      id: row.b_id,
      stake: row.b_stake,
      payout: row.b_payout,
      status: row.b_status,
    },
    includeMines: false,
  });
}

async function startMinesRound({ userId, stake, minesCount, io }) {
  const safeStake = assertValidStake(stake);
  const mines = Math.floor(Number(minesCount));
  if (!Number.isInteger(mines) || mines < 1 || mines > 24) {
    throw createHttpError(400, 'Mines count must be between 1 and 24.');
  }

  const existing = await getActiveMinesRound(userId);
  if (existing) {
    throw createHttpError(409, 'Finish or cash out your current Mines game first.', {
      activeGame: existing,
    });
  }

  const mineIndices = pickMineIndices(mines);
  const initialData = {
    minesCount: mines,
    mineIndices,
    revealedTiles: [],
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
       VALUES ('mines', $1::jsonb, 'open')
       RETURNING id, status, result_data`,
      [JSON.stringify(initialData)]
    );
    const round = roundRes.rows[0];

    const betRes = await client.query(
      `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
       VALUES ($1, $2, $3, 'mines', $4, $5, 0, 'placed')
       RETURNING id, stake, payout, status`,
      [betId, userId, round.id, `mines:${mines}`, safeStake.toFixed(2)]
    );

    return {
      game: toPublicMinesState({ round, bet: betRes.rows[0], includeMines: false }),
      balance: debitRes.balance,
      transaction: debitRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

async function revealMinesTile({ userId, roundId, tileIndex, io }) {
  const tile = Math.floor(Number(tileIndex));
  if (!Number.isInteger(tile) || tile < 0 || tile >= GRID_SIZE) {
    throw createHttpError(400, 'Tile index must be between 0 and 24.');
  }
  if (!roundId) {
    throw createHttpError(400, 'roundId is required.');
  }

  const result = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.user_id AS b_user_id, b.stake AS b_stake,
              b.payout AS b_payout, b.status AS b_status
         FROM game_rounds r
         JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1
          AND b.user_id = $2
          AND r.game_type = 'mines'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );

    const row = lockedRes.rows[0];
    if (!row) {
      throw createHttpError(404, 'Mines game not found.');
    }
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'This Mines round is already finished.');
    }

    const data = row.r_result_data || {};
    const mineIndices = Array.isArray(data.mineIndices) ? data.mineIndices : [];
    const revealedTiles = Array.isArray(data.revealedTiles) ? [...data.revealedTiles] : [];
    const minesCount = Number(data.minesCount || 3);
    const stake = roundMoney(row.b_stake);

    if (revealedTiles.includes(tile)) {
      throw createHttpError(400, 'Tile already revealed.');
    }

    // Hit a mine -> instant loss, reveal board
    if (mineIndices.includes(tile)) {
      const nextData = {
        ...data,
        revealedTiles,
        hitTile: tile,
        multiplier: 0,
      };
      await client.query(
        `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
        [JSON.stringify(nextData), row.r_id]
      );
      await client.query(
        `UPDATE bets SET status = 'lost', payout = 0 WHERE id = $1`,
        [row.b_id]
      );
      const userBalRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);
      return {
        hitMine: true,
        cleared: false,
        game: toPublicMinesState({
          round: { id: row.r_id, status: 'settled', result_data: nextData },
          bet: { id: row.b_id, stake, payout: 0, status: 'lost' },
          includeMines: true,
        }),
        balance: roundMoney(userBalRes.rows[0]?.wallet_balance || 0),
        transaction: null,
      };
    }

    // Safe gem!
    revealedTiles.push(tile);
    const nextMultiplier = getMinesMultiplier(minesCount, revealedTiles.length);
    const allSafeCleared = revealedTiles.length >= GRID_SIZE - minesCount;

    if (allSafeCleared) {
      const payout = roundMoney(stake * nextMultiplier);
      const nextData = {
        ...data,
        revealedTiles,
        multiplier: nextMultiplier,
        hitTile: null,
      };
      await client.query(
        `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
        [JSON.stringify(nextData), row.r_id]
      );
      await client.query(
        `UPDATE bets SET status = 'won', payout = $1, selection = $2 WHERE id = $3`,
        [payout.toFixed(2), `mines:${minesCount}|gems:${revealedTiles.length}`, row.b_id]
      );
      const creditRes = await executeAtomicWalletTransaction({
        userId,
        type: 'win',
        amountDelta: payout,
        referenceId: `win-bet-${row.b_id}`,
        client,
      });
      return {
        hitMine: false,
        cleared: true,
        game: toPublicMinesState({
          round: { id: row.r_id, status: 'settled', result_data: nextData },
          bet: { id: row.b_id, stake, payout, status: 'won' },
          includeMines: true,
        }),
        balance: creditRes.balance,
        transaction: creditRes.transaction,
      };
    }

    // Still playing
    const nextData = {
      ...data,
      revealedTiles,
      multiplier: nextMultiplier,
      hitTile: null,
    };
    await client.query(
      `UPDATE game_rounds SET result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextData), row.r_id]
    );
    await client.query(
      `UPDATE bets SET selection = $1 WHERE id = $2`,
      [`mines:${minesCount}|gems:${revealedTiles.length}`, row.b_id]
    );
    const userBalRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);

    return {
      hitMine: false,
      cleared: false,
      game: toPublicMinesState({
        round: { id: row.r_id, status: 'open', result_data: nextData },
        bet: { id: row.b_id, stake, payout: 0, status: 'placed' },
        includeMines: false,
      }),
      balance: roundMoney(userBalRes.rows[0]?.wallet_balance || 0),
      transaction: null,
    };
  });

  if (result.transaction) {
    emitUserWallet(io, userId, result.balance, result.transaction);
  }
  return result;
}

async function cashoutMinesRound({ userId, roundId, io }) {
  if (!roundId) {
    throw createHttpError(400, 'roundId is required.');
  }

  const result = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.user_id AS b_user_id, b.stake AS b_stake,
              b.payout AS b_payout, b.status AS b_status
         FROM game_rounds r
         JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1
          AND b.user_id = $2
          AND r.game_type = 'mines'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );

    const row = lockedRes.rows[0];
    if (!row) {
      throw createHttpError(404, 'Mines game not found.');
    }
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'This Mines round has already been settled.');
    }

    const data = row.r_result_data || {};
    const revealedTiles = Array.isArray(data.revealedTiles) ? data.revealedTiles : [];
    if (revealedTiles.length === 0) {
      throw createHttpError(400, 'Reveal at least one safe tile before cashing out.');
    }

    const minesCount = Number(data.minesCount || 3);
    const multiplier = getMinesMultiplier(minesCount, revealedTiles.length);
    const stake = roundMoney(row.b_stake);
    const payout = roundMoney(stake * multiplier);

    const finalData = {
      ...data,
      multiplier,
      cashedOut: true,
    };

    await client.query(
      `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(finalData), row.r_id]
    );
    await client.query(
      `UPDATE bets SET status = 'won', payout = $1, selection = $2 WHERE id = $3`,
      [payout.toFixed(2), `mines:${minesCount}|gems:${revealedTiles.length}`, row.b_id]
    );

    const creditRes = await executeAtomicWalletTransaction({
      userId,
      type: 'win',
      amountDelta: payout,
      referenceId: `win-bet-${row.b_id}`,
      client,
    });

    return {
      game: toPublicMinesState({
        round: { id: row.r_id, status: 'settled', result_data: finalData },
        bet: { id: row.b_id, stake, payout, status: 'won' },
        includeMines: true,
      }),
      balance: creditRes.balance,
      transaction: creditRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

module.exports = {
  GRID_SIZE,
  getMinesMultiplier,
  getActiveMinesRound,
  startMinesRound,
  revealMinesTile,
  cashoutMinesRound,
};
