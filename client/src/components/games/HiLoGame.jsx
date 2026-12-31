import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import PlayingCard from './PlayingCard';

function getLocalOdds(val) {
  const v = Math.max(1, Math.min(13, Number(val) || 7));
  const higherProb = (14 - v) / 13;
  const lowerProb = v / 13;
  return {
    higherMult: Math.max(1.05, Math.floor((0.9 / higherProb) * 100) / 100),
    lowerMult: Math.max(1.05, Math.floor((0.9 / lowerProb) * 100) / 100),
  };
}

const DEFAULT_START_CARD = {
  code: '7♠',
  rank: '7',
  value: 7,
  suit: 'spades',
  symbol: '♠',
  color: 'black',
};

export default function HiLoGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [currentCard, setCurrentCard] = useState(DEFAULT_START_CARD);
  const [busy, setBusy] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const odds = getLocalOdds(currentCard.value);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('hi_lo', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleGuess(direction) {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.cards.cardDeal();
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setBusy(true);
    try {
      const res = await playApi.hiLo({
        stake: amount,
        direction,
        currentValue: currentCard.value,
      });
      setLastOutcome(res.outcome);
      if (res.outcome.nextCard) {
        setCurrentCard(res.outcome.nextCard);
      }
      soundManager.cards.cardFlip();
      onBalanceChange(res.balance);
      setHistory((prev) => prependHistory(prev, res.bet));

      if (res.outcome.won) {
        soundManager.cards.winPot();
        feedbackWin(Number(res.outcome.oddsMultiplier) >= 3);
        onNotify(
          `Drew ${res.outcome.nextCard.code}! Won +${formatMoney(res.outcome.payout)}`,
          'success'
        );
      } else {
        soundManager.ui.lose();
        onNotify(`Drew ${res.outcome.nextCard.code}. Missed ${direction.toUpperCase()}.`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <GameShell
      title="Hi-Lo"
      subtitle="Call whether the next card is Higher/Equal or Lower/Equal"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
              {item.result_data?.nextCard?.code || '—'}
            </span>
            <span className="uppercase text-slate-400">{item.selection}</span>
          </div>
          <span
            className={`font-mono font-bold ${
              item.status === 'won' ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {item.status === 'won' ? `+${formatMoney(item.payout)}` : `-${formatMoney(item.stake)}`}
          </span>
        </div>
      )}
    >
      <section className="glass-card space-y-5 rounded-3xl border-white/[0.08] p-4 sm:p-6">
        <div className="pz-felt-royal flex flex-col items-center justify-center rounded-2xl border border-amber-300/20 py-6">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-widest text-amber-200/80">
            Current Card
          </div>
          <div key={currentCard.code} className="pz-card-deal-in">
            <PlayingCard
              size="lg"
              card={currentCard}
              highlight={lastOutcome ? (lastOutcome.won ? 'win' : 'lose') : 'none'}
            />
          </div>
          {lastOutcome && (
            <div
              className={`mt-4 rounded-xl px-4 py-1 text-xs font-extrabold uppercase ${
                lastOutcome.won
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              {lastOutcome.won
                ? `Won +${formatMoney(lastOutcome.payout)} (${lastOutcome.oddsMultiplier}×)`
                : `Missed (${lastOutcome.direction})`}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleGuess('higher')}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 py-4 text-[#06120D] shadow-emerald-sm transition hover:brightness-110 active:scale-95 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowUp className="h-5 w-5 stroke-[3]" />}
            <span className="text-sm font-extrabold uppercase">Higher / Same</span>
            <span className="font-mono text-xs font-bold">{odds.higherMult}×</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleGuess('lower')}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-gradient-to-br from-rose-500 to-pink-600 py-4 text-white shadow-lg transition hover:brightness-110 active:scale-95 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowDown className="h-5 w-5 stroke-[3]" />}
            <span className="text-sm font-extrabold uppercase">Lower / Same</span>
            <span className="font-mono text-xs font-bold">{odds.lowerMult}×</span>
          </button>
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={busy} />
      </section>
    </GameShell>
  );
}
