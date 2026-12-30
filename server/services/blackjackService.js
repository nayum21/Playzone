const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const { executeAtomicWalletTransaction, roundMoney } = require('./walletService');
const { assertValidStake, emitUserWallet } = require('./bettingService');
const { createShuffledDeck } = require('./deckUtils');
const { getGamePayoutScale } = require('./gameSettings');
const { createHttpError } = require('../utils/validators');

function evaluateBlackjack(cards) {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.value === 1) {
      total += 11;
      aces += 1;
    } else if (card.value >= 10) {
      total += 10;
    } else {
      total += card.value;
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

function toPublicBlackjackState({ round, bet, revealDealer = false }) {
  const data = round.result_data || {};
  const playerCards = data.playerCards || [];
  const dealerCards = data.dealerCards || [];
  const showAll = revealDealer || round.status === 'settled';

  return {
    roundId: round.id,
    betId: bet.id,
    status: round.status,
    betStatus: bet.status,
    stake: roundMoney(bet.stake),
    payout: roundMoney(bet.payout || 0),
    playerCards,
    playerTotal: evaluateBlackjack(playerCards),
    dealerCards: showAll ? dealerCards : [dealerCards[0]].filter(Boolean),
    dealerHiddenCount: showAll ? 0 : Math.max(0, dealerCards.length - 1),
    dealerTotal: showAll
      ? evaluateBlackjack(dealerCards)
      : dealerCards[0]
        ? evaluateBlackjack([dealerCards[0]])
        : 0,
    canDouble: round.status === 'open' && playerCards.length === 2 && !data.doubled,
    outcome: data.outcome || null,
    doubled: Boolean(data.doubled),
  };
}

async function getActiveBlackjackGame(userId) {
  const res = await query(
    `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
            b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
       FROM bets b
       JOIN game_rounds r ON r.id = b.round_id
      WHERE b.user_id = $1 AND b.game_type = 'blackjack' AND r.status = 'open' AND b.status = 'placed'
      ORDER BY b.created_at DESC
      LIMIT 1`,
    [userId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return toPublicBlackjackState({
    round: { id: row.r_id, status: row.r_status, result_data: row.r_result_data },
    bet: { id: row.b_id, stake: row.b_stake, payout: row.b_payout, status: row.b_status },
  });
}

async function settleDealerTurn(client, { userId, roundId, betId, stake, data }) {
  const playerCards = data.playerCards;
  const dealerCards = [...data.dealerCards];
  const deck = [...data.deck];

  const playerTotal = evaluateBlackjack(playerCards);
  let dealerTotal = evaluateBlackjack(dealerCards);

  if (playerTotal <= 21) {
    while (dealerTotal < 17 && deck.length > 0) {
      dealerCards.push(deck.shift());
      dealerTotal = evaluateBlackjack(dealerCards);
    }
  }

  let outcome = 'dealer_win';
  let betStatus = 'lost';
  let payout = 0;

  if (playerTotal > 21) {
    outcome = 'bust';
    betStatus = 'lost';
    payout = 0;
  } else if (dealerTotal > 21 || playerTotal > dealerTotal) {
    outcome = dealerTotal > 21 ? 'dealer_bust' : 'player_win';
    betStatus = 'won';
    payout = roundMoney(stake * Math.max(1.01, Math.round(2 * getGamePayoutScale('blackjack') * 100) / 100));
  } else if (playerTotal === dealerTotal) {
    outcome = 'push';
    betStatus = 'refunded';
    payout = stake;
  }

  const finalData = {
    ...data,
    dealerCards,
    deck,
    playerTotal,
    dealerTotal,
    outcome,
  };

  await client.query(
    `UPDATE game_rounds SET status = 'settled', result_data = $1::jsonb WHERE id = $2`,
    [JSON.stringify(finalData), roundId]
  );
  await client.query(
    `UPDATE bets SET status = $1, payout = $2, stake = $3 WHERE id = $4`,
    [betStatus, payout.toFixed(2), stake.toFixed(2), betId]
  );

  let balance = null;
  let creditTx = null;
  if (payout > 0) {
    const creditType = betStatus === 'refunded' ? 'refund' : 'win';
    const creditRes = await executeAtomicWalletTransaction({
      userId,
      type: creditType,
      amountDelta: payout,
      referenceId: `${creditType}-bet-${betId}`,
      client,
    });
    balance = creditRes.balance;
    creditTx = creditRes.transaction;
  } else {
    const balRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);
    balance = roundMoney(balRes.rows[0]?.wallet_balance || 0);
  }

  return {
    game: toPublicBlackjackState({
      round: { id: roundId, status: 'settled', result_data: finalData },
      bet: { id: betId, stake, payout, status: betStatus },
      revealDealer: true,
    }),
    balance,
    transaction: creditTx,
  };
}

async function startBlackjackGame({ userId, stake, io }) {
  const safeStake = assertValidStake(stake);
  const existing = await getActiveBlackjackGame(userId);
  if (existing) {
    throw createHttpError(409, 'Finish your active Blackjack hand first.', {
      activeGame: existing,
    });
  }

  const deck = createShuffledDeck();
  const playerCards = [deck.shift(), deck.shift()];
  const dealerCards = [deck.shift(), deck.shift()];
  const playerTotal = evaluateBlackjack(playerCards);
  const dealerTotal = evaluateBlackjack(dealerCards);

  const playerBJ = playerTotal === 21;
  const dealerBJ = dealerTotal === 21;

  const result = await withTransaction(async (client) => {
    const betId = crypto.randomUUID();
    const debitRes = await executeAtomicWalletTransaction({
      userId,
      type: 'bet',
      amountDelta: -safeStake,
      referenceId: `bet-${betId}`,
      client,
    });

    if (playerBJ || dealerBJ) {
      let outcome = 'dealer_blackjack';
      let betStatus = 'lost';
      let payout = 0;

      if (playerBJ && dealerBJ) {
        outcome = 'push';
        betStatus = 'refunded';
        payout = safeStake;
      } else if (playerBJ) {
        outcome = 'blackjack';
        betStatus = 'won';
        payout = roundMoney(safeStake * Math.max(1.01, Math.round(2.5 * getGamePayoutScale('blackjack') * 100) / 100));
      }

      const finalData = {
        playerCards,
        dealerCards,
        deck,
        playerTotal,
        dealerTotal,
        outcome,
        doubled: false,
      };
      const roundRes = await client.query(
        `INSERT INTO game_rounds (game_type, result_data, status)
         VALUES ('blackjack', $1::jsonb, 'settled')
         RETURNING id, status, result_data`,
        [JSON.stringify(finalData)]
      );
      const round = roundRes.rows[0];
      const betRes = await client.query(
        `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
         VALUES ($1, $2, $3, 'blackjack', $4, $5, $6, $7)
         RETURNING id, stake, payout, status`,
        [betId, userId, round.id, outcome, safeStake.toFixed(2), payout.toFixed(2), betStatus]
      );

      let balance = debitRes.balance;
      let creditTx = null;
      if (payout > 0) {
        const creditType = betStatus === 'refunded' ? 'refund' : 'win';
        const creditRes = await executeAtomicWalletTransaction({
          userId,
          type: creditType,
          amountDelta: payout,
          referenceId: `${creditType}-bet-${betId}`,
          client,
        });
        balance = creditRes.balance;
        creditTx = creditRes.transaction;
      }

      return {
        game: toPublicBlackjackState({ round, bet: betRes.rows[0], revealDealer: true }),
        balance,
        transaction: creditTx || debitRes.transaction,
      };
    }

    const openData = { playerCards, dealerCards, deck, doubled: false, outcome: null };
    const roundRes = await client.query(
      `INSERT INTO game_rounds (game_type, result_data, status)
       VALUES ('blackjack', $1::jsonb, 'open')
       RETURNING id, status, result_data`,
      [JSON.stringify(openData)]
    );
    const round = roundRes.rows[0];
    const betRes = await client.query(
      `INSERT INTO bets (id, user_id, round_id, game_type, selection, stake, payout, status)
       VALUES ($1, $2, $3, 'blackjack', 'hand', $4, 0, 'placed')
       RETURNING id, stake, payout, status`,
      [betId, userId, round.id, safeStake.toFixed(2)]
    );

    return {
      game: toPublicBlackjackState({ round, bet: betRes.rows[0] }),
      balance: debitRes.balance,
      transaction: debitRes.transaction,
    };
  });

  emitUserWallet(io, userId, result.balance, result.transaction);
  return result;
}

async function blackjackAction({ userId, roundId, action, io }) {
  const act = String(action || '').toLowerCase();
  if (!['hit', 'stand', 'double'].includes(act)) {
    throw createHttpError(400, 'Action must be hit, stand, or double.');
  }
  if (!roundId) throw createHttpError(400, 'roundId is required.');

  const result = await withTransaction(async (client) => {
    const lockedRes = await client.query(
      `SELECT r.id AS r_id, r.status AS r_status, r.result_data AS r_result_data,
              b.id AS b_id, b.stake AS b_stake, b.payout AS b_payout, b.status AS b_status
         FROM game_rounds r
         JOIN bets b ON b.round_id = r.id
        WHERE r.id = $1 AND b.user_id = $2 AND r.game_type = 'blackjack'
        FOR UPDATE OF r, b`,
      [roundId, userId]
    );
    const row = lockedRes.rows[0];
    if (!row) throw createHttpError(404, 'Blackjack hand not found.');
    if (row.r_status !== 'open' || row.b_status !== 'placed') {
      throw createHttpError(409, 'Blackjack hand is already settled.');
    }

    const data = row.r_result_data || {};
    const deck = [...data.deck];
    const playerCards = [...data.playerCards];
    let stake = roundMoney(row.b_stake);

    if (act === 'stand') {
      return settleDealerTurn(client, {
        userId,
        roundId: row.r_id,
        betId: row.b_id,
        stake,
        data,
      });
    }

    if (act === 'double') {
      if (playerCards.length !== 2 || data.doubled) {
        throw createHttpError(400, 'Double is only available on your first two cards.');
      }
      await executeAtomicWalletTransaction({
        userId,
        type: 'bet',
        amountDelta: -stake,
        referenceId: `double-bet-${row.b_id}`,
        client,
      });
      stake = roundMoney(stake * 2);
      playerCards.push(deck.shift());
      const doubledData = { ...data, deck, playerCards, doubled: true };
      return settleDealerTurn(client, {
        userId,
        roundId: row.r_id,
        betId: row.b_id,
        stake,
        data: doubledData,
      });
    }

    // HIT
    playerCards.push(deck.shift());
    const playerTotal = evaluateBlackjack(playerCards);
    const nextData = { ...data, deck, playerCards };

    if (playerTotal >= 21) {
      return settleDealerTurn(client, {
        userId,
        roundId: row.r_id,
        betId: row.b_id,
        stake,
        data: nextData,
      });
    }

    await client.query(
      `UPDATE game_rounds SET result_data = $1::jsonb WHERE id = $2`,
      [JSON.stringify(nextData), row.r_id]
    );
    const balRes = await client.query(`SELECT wallet_balance FROM users WHERE id = $1`, [userId]);

    return {
      game: toPublicBlackjackState({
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

module.exports = {
  evaluateBlackjack,
  getActiveBlackjackGame,
  startBlackjackGame,
  blackjackAction,
};
