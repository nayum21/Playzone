import React, { useCallback, useEffect, useState } from 'react';
import { Club, Loader2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackImpact, feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import PlayingCard from './PlayingCard';

const OUTCOME_LABELS = {
  blackjack: 'BLACKJACK! (3:2)',
  player_win: 'YOU WIN!',
  dealer_bust: 'DEALER BUST — YOU WIN!',
  push: 'PUSH — STAKE REFUNDED',
  bust: 'BUST — OVER 21',
  dealer_win: 'DEALER WINS',
  dealer_blackjack: 'DEALER BLACKJACK',
};

export default function BlackjackGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [game, setGame] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);

  const loadState = useCallback(async () => {
    try {
      const [activeRes, histRes] = await Promise.all([
        playApi.blackjackActive(),
        playApi.getHistory('blackjack', 12),
      ]);
      if (activeRes.game) setGame(activeRes.game);
      setHistory(histRes.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const isOpen = game?.status === 'open';

  async function handleStart() {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.cards.chipBet();
    soundManager.cards.cardDeal();
    onBalanceChange(roundCoins(balance - amount));
    setBusy(true);
    try {
      const res = await playApi.blackjackStart({ stake: amount });
      setGame(res.game);
      onBalanceChange(res.balance);
      if (res.game.status === 'settled') {
        if (res.game.betStatus === 'won') {
          soundManager.cards.winPot();
          feedbackWin(res.game.outcome === 'blackjack');
        } else if (res.game.betStatus === 'refunded') {
          soundManager.ui.coin();
        } else {
          soundManager.ui.lose();
          if (res.game.outcome === 'bust') feedbackImpact('shockwave', 3);
        }
        onNotify(OUTCOME_LABELS[res.game.outcome] || 'Hand complete', res.game.betStatus === 'won' ? 'success' : 'info');
        loadState();
      } else {
        soundManager.cards.cardFlip();
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      if (err.data?.activeGame) setGame(err.data.activeGame);
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(action) {
    if (!isOpen || busy) return;
    setBusy(true);
    if (action === 'double') soundManager.cards.chipBet();
    if (action === 'hit' || action === 'double') soundManager.cards.cardDeal();
    triggerHaptic(HAPTICS.tap);
    try {
      const res = await playApi.blackjackAction({ roundId: game.roundId, action });
      setGame(res.game);
      onBalanceChange(res.balance);
      if (res.game.status === 'settled') {
        if (res.game.betStatus === 'won') {
          soundManager.cards.winPot();
          feedbackWin(res.game.outcome === 'blackjack');
          onNotify(`${OUTCOME_LABELS[res.game.outcome]} +${formatMoney(res.game.payout)}`, 'success');
        } else if (res.game.betStatus === 'refunded') {
          soundManager.ui.coin();
          onNotify('Push! Stake refunded.', 'info');
        } else {
          soundManager.ui.lose();
          if (res.game.outcome === 'bust') feedbackImpact('shockwave', 3.2);
          onNotify(OUTCOME_LABELS[res.game.outcome] || 'Dealer wins.', 'info');
        }
        loadState();
      } else {
        soundManager.cards.cardFlip();
      }
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <GameShell
      title="Blackjack"
      subtitle="Get closer to 21 than the Dealer • Hit, Stand, or Double"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <span className="font-semibold uppercase text-slate-300">
            {item.result_data?.outcome || item.status}
          </span>
          <span
            className={`font-mono font-bold ${
              item.status === 'won'
                ? 'text-emerald-300'
                : item.status === 'refunded'
                  ? 'text-sky-300'
                  : 'text-rose-300'
            }`}
          >
            {item.status === 'won'
              ? `+${formatMoney(item.payout)}`
              : item.status === 'refunded'
                ? 'Push'
                : `-${formatMoney(item.stake)}`}
          </span>
        </div>
      )}
    >
      <section className="glass-card space-y-5 rounded-3xl border-white/[0.08] p-4 sm:p-6">
        <div className="pz-felt-emerald relative space-y-5 overflow-hidden rounded-2xl border border-amber-300/20 p-4">
          {/* Dealer */}
          <div className="flex flex-col items-center">
            <div className="mb-2 flex items-center gap-2 text-xs font-extrabold uppercase text-slate-300">
              <span>Dealer</span>
              {game && (
                <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-white">
                  {game.dealerTotal}
                  {game.dealerHiddenCount > 0 ? '+' : ''}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {game
                ? [
                    ...game.dealerCards.map((c, i) => <PlayingCard key={`d-${i}`} size="md" card={c} />),
                    ...Array.from({ length: game.dealerHiddenCount }, (_, i) => (
                      <PlayingCard key={`h-${i}`} size="md" faceDown />
                    )),
                  ]
                : [<PlayingCard key="p0" size="md" faceDown />, <PlayingCard key="p1" size="md" faceDown />]}
            </div>
          </div>

          {game?.status === 'settled' && game.outcome && (
            <div className="text-center">
              <span
                className={`inline-block rounded-xl px-4 py-1.5 text-xs font-extrabold uppercase ${
                  game.betStatus === 'won'
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                    : game.betStatus === 'refunded'
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {OUTCOME_LABELS[game.outcome] || game.outcome}
              </span>
            </div>
          )}

          {/* Player */}
          <div className="flex flex-col items-center">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {game
                ? game.playerCards.map((c, i) => (
                    <PlayingCard
                      key={`u-${i}`}
                      size="md"
                      card={c}
                      highlight={
                        game.status === 'settled' && game.betStatus === 'won' ? 'win' : 'none'
                      }
                    />
                  ))
                : [<PlayingCard key="u0" size="md" faceDown />, <PlayingCard key="u1" size="md" faceDown />]}
            </div>
            <div className="mt-2 flex items-center gap-2 text-xs font-extrabold uppercase text-emerald-300">
              <span>You</span>
              {game && (
                <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-white">
                  {game.playerTotal}
                </span>
              )}
            </div>
          </div>
        </div>

        {isOpen ? (
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction('hit')}
              className="rounded-2xl bg-emerald-500 py-3.5 text-sm font-extrabold text-[#06120D] transition hover:brightness-110 disabled:opacity-50"
            >
              Hit
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction('stand')}
              className="rounded-2xl bg-amber-400 py-3.5 text-sm font-extrabold text-[#1C1202] transition hover:brightness-110 disabled:opacity-50"
            >
              Stand
            </button>
            <button
              type="button"
              disabled={busy || !game.canDouble || balance < game.stake}
              onClick={() => handleAction('double')}
              className="rounded-2xl bg-violet-500 py-3.5 text-sm font-extrabold text-white transition hover:brightness-110 disabled:opacity-40"
            >
              Double
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <StakeControl value={stake} onChange={setStake} balance={balance} disabled={busy} />
            <button
              type="button"
              disabled={busy}
              onClick={handleStart}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Club className="h-4 w-4" />}
              Deal Hand • Stake {formatMoney(Number(stake) || 0)}
            </button>
          </div>
        )}
      </section>
    </GameShell>
  );
}
