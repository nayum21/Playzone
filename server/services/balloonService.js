const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { assertValidStake, emitUserWallet } = require('./bettingService');
const { getGamePayoutScale } = require('./gameSettings');
const { createHttpError } = require('../utils/validators');

const BALLOON_MULTIPLIERS = [
  1.0, 1.2, 1.48, 1.85, 2.35, 3.0, 3.9, 5.1, 6.8, 9.2, 13.0, 19.0, 30.0,
];
const MAX_PUMPS = BALLOON_MULTIPLIERS.length - 1; // 12

function getBalloonMultiplier(pumps) {
  const idx = Math.min(Math.max(0, pumps), MAX_PUMPS);
  if (idx === 0) return 1;
  return Math.max(1.01, Math.round(BALLOON_MULTIPLIERS[idx] * getGamePayoutScale('balloon_pop') * 100) / 100);
}

function pickPopAtPump() {
  // Secret pump number (1..12) weighted so early pumps are safer
  for (let p = 1; p < MAX_PUMPS; p += 1) {
    const popChancePct = 24 + p * 3; // rises gently from 27% to 57%
    if (crypto.randomInt(0, 100) < popChancePct) {
      return p;
    }
  }
  return MAX_PUMPS;
}

function toPublicBalloonState({ round, bet, revealPopAt = false }) {
  const data = round.result_data || {};
  const pumps = Number(data.pumps || 0);
  const multiplier = getBalloonMultiplier(pumps);
  const stake = roundMoney(bet.stake);

  const out = {
    roundId: round.id,
    betId: bet.id,
    status: round.status,
    betStatus: bet.status,
    pumps,
    maxPumps: MAX_PUMPS,
    popped: Boolean(data.popped),
    stake,
    payout: roundMoney(bet.payout || 0),
    multiplier: data.popped ? 0 : multiplier,
    nextMultiplier: pumps < MAX_PUMPS ? getBalloonMultiplier(pumps + 1) : multiplier,
    potentialPayout: roundMoney(stake * multiplier),
  };

  if (revealPopAt || round.status === 'settled') {
    out.popAtPump = Number(data.popAtPump || 0);
  }
  return out;
}

async function getActiveBalloon(userId) {
  const res = await query(
    `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
            b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
       FROM bets b JOIN game_rounds r ON r.id = b.round_id
      WHERE b.user_id = $1 AND b.game_type = 'balloon_pop' AND r.status = 'open' AND b.status = 'placed'
      ORDER BY b.created_at DESC LIMIT 1`,
    [userId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return toPublicBalloonState({
    round: { id: row.r_id, status: row.r_status, result_data: row.r_result_data },
    bet: { id: row.b_id, stake: row.b_stake, payout: row.b_payout, status: row.b_status },
  });
}

async function startBalloon({ userId, stake, io }) {
  const safeStake = assertValidStake(stake);
  const existing = await getActiveBalloon(userId);
  if (existing) {
    throw createHttpError(409, 'Finish or cash out your current balloon first.', {
      activeGame: existing,
    });
  }

  const popAtPump = pickPopAtPump();
  const result = await withTransaction(async (client) => {
    const betId = crypto.randomUUID();
    const debitRes = await executeAtomicWalletTransaction({
      userId,
      type: 'bet',
      amountDelta: -safeStake,
      referenceId: `bet-${betId}`,
      client,
    });

    const initialData = { pumps: 0, popAtPump, popped: false };
    const roundRes = await client.query(
      `INSERT INTO game_rounds (game_type, result_data, status)
       VALUES ('balloon_pop', $1::jsonb, 'open')
       RETURNING id, status, result_data`,
      [JSON.stringify(initialData)]
    );
    const round = roundRes.rows[0];

    const betRes = await client.query(
      `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
       VALUES ($1, $2, $3, 'balloon_pop', 'inflate', $4, 0, 'placed')
       RETURNING id, stake, payout, status`,
      [betId, userId, round.id, safeStake.toFixed(2)]
    );

    return {
      game: toPublicBalloonState({ round, bet: betRes.rows[0] }),
      balance: debitRes.balance,
      transaction: debitRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

async function pumpBalloon({ userId, roundId, io }) {
  if (!roundId) throw createHttpError(400, 'roundId is required.');

  const result = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
         FROM game_rounds r JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'balloon_pop'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );
    const row = lockedRes.rows[0];
    if (!row) throw createHttpError(404, 'Balloon round not found.');
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'Balloon round already settled.');
    }

    const data = row.r_result_data || {};
    const nextPump = Number(data.pumps || 0) + 1;
    const popAtPump = Number(data.popAtPump || 1);
    const stake = roundMoney(row.b_stake);

    if (nextPump >= popAtPump) {
      const nextData = { ...data, pumps: nextPump, popped: true };
      await client.query(
        `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
        [JSON.stringify(nextData), row.r_id]
      );
      await client.query(
        `UPDATE bets SET status = 'lost', payout = 0, selection = $1 WHERE id = $2`,
        [`popped@${nextPump}`, row.b_id]
      );
      const balRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);
      return {
        popped: true,
        maxed: false,
        game: toPublicBalloonState({
          round: { id: row.r_id, status: 'settled', result_data: nextData },
          bet: { id: row.b_id, stake, payout: 0, status: 'lost' },
          revealPopAt: true,
        }),
        balance: roundMoney(balRes.rows[0]?.wallet_balance || 0),
        transaction: null,
      };
    }

    if (nextPump >= MAX_PUMPS) {
      const multiplier = getBalloonMultiplier(MAX_PUMPS);
      const payout = roundMoney(stake * multiplier);
      const nextData = { ...data, pumps: nextPump, popped: false, multiplier };
      await client.query(
        `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
        [JSON.stringify(nextData), row.r_id]
      );
      await client.query(
        `UPDATE bets SET status = 'won', payout = $1, selection = $2 WHERE id = $3`,
        [payout.toFixed(2), `max@${multiplier}x`, row.b_id]
      );
      const creditRes = await executeAtomicWalletTransaction({
        userId,
        type: 'win',
        amountDelta: payout,
        referenceId: `win-bet-${row.b_id}`,
        client,
      });
      return {
        popped: false,
        maxed: true,
        game: toPublicBalloonState({
          round: { id: row.r_id, status: 'settled', result_data: nextData },
          bet: { id: row.b_id, stake, payout, status: 'won' },
          revealPopAt: true,
        }),
        balance: creditRes.balance,
        transaction: creditRes.transaction,
      };
    }

    const nextData = { ...data, pumps: nextPump, popped: false };
    await client.query(
      `UPDATE game_rounds SET result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextData), row.r_id]
    );
    const balRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);
    return {
      popped: false,
      maxed: false,
      game: toPublicBalloonState({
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

async function cashoutBalloon({ userId, roundId, io }) {
  if (!roundId) throw createHttpError(400, 'roundId is required.');

  const result = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
         FROM game_rounds r JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'balloon_pop'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );
    const row = lockedRes.rows[0];
    if (!row) throw createHttpError(404, 'Balloon round not found.');
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'Balloon round already settled.');
    }

    const data = row.r_result_data || {};
    const pumps = Number(data.pumps || 0);
    if (pumps === 0) throw createHttpError(400, 'Pump the balloon at least once first.');

    const multiplier = getBalloonMultiplier(pumps);
    const stake = roundMoney(row.b_stake);
    const payout = roundMoney(stake * multiplier);
    const nextData = { ...data, cashedOut: true, multiplier };

    await client.query(
      `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextData), row.r_id]
    );
    await client.query(
      `UPDATE bets SET status = 'won', payout = $1, selection = $2 WHERE id = $3`,
      [payout.toFixed(2), `cashout@${multiplier}x`, row.b_id]
    );

    const creditRes = await executeAtomicWalletTransaction({
      userId,
      type: 'win',
      amountDelta: payout,
      referenceId: `win-bet-${row.b_id}`,
      client,
    });

    return {
      game: toPublicBalloonState({
        round: { id: row.r_id, status: 'settled', result_data: nextData },
        bet: { id: row.b_id, stake, payout, status: 'won' },
        revealPopAt: true,
      }),
      balance: creditRes.balance,
      transaction: creditRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

module.exports = {
  BALLOON_MULTIPLIERS,
  getActiveBalloon,
  startBalloon,
  pumpBalloon,
  cashoutBalloon,
};
