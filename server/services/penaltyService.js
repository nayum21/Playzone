const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { assertValidStake, emitUserWallet } = require('./bettingService');
const { getGamePayoutScale } = require('./gameSettings');
const { createHttpError } = require('../utils/validators');

const DIRECTIONS = ['left', 'center', 'right'];
const MAX_SHOTS = 5;
const SHOT_MULTIPLIERS = [1, 1.38, 2.0, 2.95, 4.35, 6.4];

function getShotMultiplier(goals) {
  const idx = Math.min(Math.max(0, goals), MAX_SHOTS);
  if (idx === 0) return 1;
  return Math.max(1.01, Math.round(SHOT_MULTIPLIERS[idx] * getGamePayoutScale('penalty_shootout') * 100) / 100);
}

function toPublicPenaltyState({ round, bet }) {
  const data = round.result_data || {};
  const shots = Array.isArray(data.shots) ? data.shots : [];
  const goals = shots.filter((s) => s.scored).length;
  const multiplier = getShotMultiplier(goals);
  const stake = roundMoney(bet.stake);

  return {
    roundId: round.id,
    betId: bet.id,
    status: round.status,
    betStatus: bet.status,
    stake,
    payout: roundMoney(bet.payout || 0),
    shots,
    goals,
    maxShots: MAX_SHOTS,
    multiplier: round.status === 'settled' && bet.status === 'lost' ? 0 : multiplier,
    nextMultiplier: goals < MAX_SHOTS ? getShotMultiplier(goals + 1) : multiplier,
    potentialPayout: roundMoney(stake * multiplier),
  };
}

async function getActivePenalty(userId) {
  const res = await query(
    `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
            b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
       FROM bets b
       JOIN game_rounds r ON r.id = b.round_id
      WHERE b.user_id = $1 AND b.game_type = 'penalty_shootout' AND r.status = 'open' AND b.status = 'placed'
      ORDER BY b.created_at DESC LIMIT 1`,
    [userId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return toPublicPenaltyState({
    round: { id: row.r_id, status: row.r_status, result_data: row.r_result_data },
    bet: { id: row.b_id, stake: row.b_stake, payout: row.b_payout, status: row.b_status },
  });
}

async function startPenalty({ userId, stake, io }) {
  const safeStake = assertValidStake(stake);
  const existing = await getActivePenalty(userId);
  if (existing) {
    throw createHttpError(409, 'Finish or cash out your current shootout first.', {
      activeGame: existing,
    });
  }

  const result = await withTransaction(async (client) => {
    const betId = crypto.randomUUID();
    const debitRes = await executeAtomicWalletTransaction({
      userId,
      type: 'bet',
      amountDelta: -safeStake,
      referenceId: `bet-${betId}`,
      client,
    });

    const initialData = { shots: [] };
    const roundRes = await client.query(
      `INSERT INTO game_rounds (game_type, result_data, status)
       VALUES ('penalty_shootout', $1::jsonb, 'open')
       RETURNING id, status, result_data`,
      [JSON.stringify(initialData)]
    );
    const round = roundRes.rows[0];

    const betRes = await client.query(
      `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
       VALUES ($1, $2, $3, 'penalty_shootout', 'shootout', $4, 0, 'placed')
       RETURNING id, stake, payout, status`,
      [betId, userId, round.id, safeStake.toFixed(2)]
    );

    return {
      game: toPublicPenaltyState({ round, bet: betRes.rows[0] }),
      balance: debitRes.balance,
      transaction: debitRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

async function kickPenalty({ userId, roundId, direction, io }) {
  const dir = String(direction || '').toLowerCase();
  if (!DIRECTIONS.includes(dir)) {
    throw createHttpError(400, 'Direction must be left, center, or right.');
  }
  if (!roundId) throw createHttpError(400, 'roundId is required.');

  const result = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
         FROM game_rounds r JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'penalty_shootout'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );
    const row = lockedRes.rows[0];
    if (!row) throw createHttpError(404, 'Shootout not found.');
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'Shootout already settled.');
    }

    const data = row.r_result_data || {};
    const shots = Array.isArray(data.shots) ? [...data.shots] : [];
    const stake = roundMoney(row.b_stake);

    const keeperDive = DIRECTIONS[crypto.randomInt(0, 3)];
    const scored = keeperDive !== dir;
    shots.push({ direction: dir, keeperDive, scored });

    if (!scored) {
      const nextData = { shots, saved: true };
      await client.query(
        `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
        [JSON.stringify(nextData), row.r_id]
      );
      await client.query(
        `UPDATE bets SET status = 'lost', payout = 0, selection = $1 WHERE id = $2`,
        [`goals:${shots.filter((s) => s.scored).length}`, row.b_id]
      );
      const balRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);
      return {
        saved: true,
        wonAll: false,
        lastShot: shots[shots.length - 1],
        game: toPublicPenaltyState({
          round: { id: row.r_id, status: 'settled', result_data: nextData },
          bet: { id: row.b_id, stake, payout: 0, status: 'lost' },
        }),
        balance: roundMoney(balRes.rows[0]?.wallet_balance || 0),
        transaction: null,
      };
    }

    const goals = shots.length;
    if (goals >= MAX_SHOTS) {
      const multiplier = getShotMultiplier(MAX_SHOTS);
      const payout = roundMoney(stake * multiplier);
      const nextData = { shots, completed: true, multiplier };
      await client.query(
        `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
        [JSON.stringify(nextData), row.r_id]
      );
      await client.query(
        `UPDATE bets SET status = 'won', payout = $1, selection = $2 WHERE id = $3`,
        [payout.toFixed(2), `goals:${goals}`, row.b_id]
      );
      const creditRes = await executeAtomicWalletTransaction({
        userId,
        type: 'win',
        amountDelta: payout,
        referenceId: `win-bet-${row.b_id}`,
        client,
      });
      return {
        saved: false,
        wonAll: true,
        lastShot: shots[shots.length - 1],
        game: toPublicPenaltyState({
          round: { id: row.r_id, status: 'settled', result_data: nextData },
          bet: { id: row.b_id, stake, payout, status: 'won' },
        }),
        balance: creditRes.balance,
        transaction: creditRes.transaction,
      };
    }

    const nextData = { shots };
    await client.query(
      `UPDATE game_rounds SET result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextData), row.r_id]
    );
    const balRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);
    return {
      saved: false,
      wonAll: false,
      lastShot: shots[shots.length - 1],
      game: toPublicPenaltyState({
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

async function cashoutPenalty({ userId, roundId, io }) {
  if (!roundId) throw createHttpError(400, 'roundId is required.');

  const result = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
         FROM game_rounds r JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'penalty_shootout'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );
    const row = lockedRes.rows[0];
    if (!row) throw createHttpError(404, 'Shootout not found.');
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'Shootout already settled.');
    }

    const data = row.r_result_data || {};
    const shots = Array.isArray(data.shots) ? data.shots : [];
    const goals = shots.filter((s) => s.scored).length;
    if (goals === 0) throw createHttpError(400, 'Score at least 1 goal before cashing out.');

    const multiplier = getShotMultiplier(goals);
    const stake = roundMoney(row.b_stake);
    const payout = roundMoney(stake * multiplier);
    const nextData = { shots, cashedOut: true, multiplier };

    await client.query(
      `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextData), row.r_id]
    );
    await client.query(
      `UPDATE bets SET status = 'won', payout = $1, selection = $2 WHERE id = $3`,
      [payout.toFixed(2), `goals:${goals}`, row.b_id]
    );

    const creditRes = await executeAtomicWalletTransaction({
      userId,
      type: 'win',
      amountDelta: payout,
      referenceId: `win-bet-${row.b_id}`,
      client,
    });

    return {
      game: toPublicPenaltyState({
        round: { id: row.r_id, status: 'settled', result_data: nextData },
        bet: { id: row.b_id, stake, payout, status: 'won' },
      }),
      balance: creditRes.balance,
      transaction: creditRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

module.exports = {
  SHOT_MULTIPLIERS,
  getActivePenalty,
  startPenalty,
  kickPenalty,
  cashoutPenalty,
};
