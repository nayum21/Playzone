import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins, sleep } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

export default function CoinFlipGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [selection, setSelection] = useState('heads');
  const [stake, setStake] = useState('50');
  const [flipping, setFlipping] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const loadHistory = useCallback(async () => {
    try {
      const data = await playApi.getHistory('coin_flip', 12);
      setHistory(data.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleFlip() {
    const amount = Number(stake);
    if (!amount || amount <= 0) {
      onNotify('Enter a valid stake.', 'error');
      return;
    }
    if (amount > balance) {
      onNotify('Insufficient wallet balance.', 'error');
      return;
    }

    const prevBalance = balance;
    soundManager.dice.coinFlip();
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setFlipping(true);
    try {
      const [data] = await Promise.all([
        playApi.coinFlip({ selection, stake: amount }),
        sleep(680),
      ]);
      setLastOutcome(data.outcome);
      onBalanceChange(data.balance);
      setHistory((prev) => prependHistory(prev, data.bet));
      if (data.outcome.won) {
        soundManager.ui.win();
        feedbackWin(false);
        onNotify(`Won +${formatMoney(data.outcome.payout)}! Landed ${data.outcome.flip.toUpperCase()}`, 'success');
      } else {
        soundManager.ui.lose();
        onNotify(`Landed ${data.outcome.flip.toUpperCase()}. Try again!`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setFlipping(false);
    }
  }

  const face = flipping ? null : lastOutcome?.flip || selection;

  return (
    <GameShell
      title="Coin Flip"
      subtitle="Call Heads or Tails — instant 1.85× payout"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
              {item.result_data?.flip || '—'}
            </span>
            <span className="text-slate-400">Pick: {item.selection}</span>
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
      <section className="glass-card rounded-3xl border-white/[0.08] p-4 text-center sm:p-6">
        <div className="pz-slate-tray flex flex-col items-center justify-center rounded-2xl border border-amber-300/15 py-7">
          <div
            className={`relative flex h-32 w-32 items-center justify-center rounded-full border-[5px] font-mono text-4xl font-extrabold shadow-2xl ${
              flipping
                ? 'pz-coin-flip-3d border-amber-200 bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-700 text-[#221502]'
                : face === 'heads'
                  ? 'border-amber-200/90 bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-700 text-[#221502] shadow-[0_14px_32px_rgba(245,158,11,0.38)]'
                  : 'border-rose-300/90 bg-gradient-to-br from-rose-300 via-rose-500 to-red-900 text-white shadow-[0_14px_32px_rgba(225,29,72,0.35)]'
            }`}
          >
            <span className="flex h-[82%] w-[82%] items-center justify-center rounded-full border border-dashed border-black/25">
              {flipping ? '★' : face === 'heads' ? 'H' : 'T'}
            </span>
          </div>
          <div
            className={`mt-3 h-2.5 w-20 rounded-full bg-black/55 transition-transform duration-300 ${
              flipping ? 'scale-50 opacity-35' : 'scale-100 opacity-80'
            }`}
          />

          {lastOutcome && !flipping && (
            <div
              className={`mt-4 rounded-xl px-4 py-1.5 text-xs font-extrabold ${
                lastOutcome.won
                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/35'
                  : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30'
              }`}
            >
              {lastOutcome.won
                ? `Landed ${lastOutcome.flip.toUpperCase()} • Won +${formatMoney(lastOutcome.payout)}`
                : `Landed ${lastOutcome.flip.toUpperCase()} • Better luck next flip`}
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          {['heads', 'tails'].map((side) => (
            <button
              key={side}
              type="button"
              disabled={flipping}
              onClick={() => setSelection(side)}
              className={`rounded-2xl py-3.5 text-sm font-extrabold uppercase tracking-wide transition active:scale-95 ${
                selection === side
                  ? side === 'heads'
                    ? 'bg-amber-400 text-[#1C1202] shadow-lg ring-2 ring-amber-200'
                    : 'bg-slate-200 text-[#0B0E14] shadow-lg ring-2 ring-white'
                  : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              {side} • 1.85×
            </button>
          ))}
        </div>

        <div className="mt-5 text-left">
          <StakeControl value={stake} onChange={setStake} balance={balance} disabled={flipping} />
        </div>

        <button
          type="button"
          disabled={flipping}
          onClick={handleFlip}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {flipping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {flipping
            ? 'Flipping...'
            : `Flip Coin • Win ${formatMoney((Number(stake) || 0) * 1.85)}`}
        </button>
      </section>
    </GameShell>
  );
}
