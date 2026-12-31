import React, { useCallback, useEffect, useState } from 'react';
import { Grid3X3, Loader2, Shuffle, Trash2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

export default function KenoGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [picks, setPicks] = useState([3, 7, 14, 21, 33]);
  const [drawn, setDrawn] = useState([]);
  const [drawing, setDrawing] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('keno', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  function toggleNumber(n) {
    if (drawing) return;
    setPicks((prev) => {
      if (prev.includes(n)) return prev.filter((x) => x !== n);
      if (prev.length >= 10) {
        onNotify('Maximum 10 lucky numbers allowed.', 'error');
        return prev;
      }
      return [...prev, n].sort((a, b) => a - b);
    });
    soundManager.wheel.numberPop(n);
    triggerHaptic([8]);
  }

  function quickPick() {
    if (drawing) return;
    const pool = Array.from({ length: 40 }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    setPicks(pool.slice(0, 6).sort((a, b) => a - b));
    setDrawn([]);
    setLastOutcome(null);
  }

  async function handleDraw() {
    const amount = Number(stake);
    if (picks.length === 0) return onNotify('Pick at least 1 number (up to 10).', 'error');
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.wheel.ballDrop();
    onBalanceChange(roundCoins(balance - amount));
    setDrawing(true);
    try {
      const res = await playApi.keno({ stake: amount, picks });
      const drawnNums = res.outcome.drawn || [];
      setDrawn(drawnNums);
      drawnNums.slice(0, 4).forEach((num, idx) => {
        setTimeout(() => soundManager.wheel.numberPop(num), idx * 45);
      });
      setLastOutcome(res.outcome);
      onBalanceChange(res.balance);
      setHistory((prev) => prependHistory(prev, res.bet));

      if (res.outcome.won) {
        soundManager.wheel.winHit();
        feedbackWin(Number(res.outcome.multiplier) >= 5);
        onNotify(
          `${res.outcome.hitCount} hits! Won +${formatMoney(res.outcome.payout)} (${res.outcome.multiplier}×)`,
          'success'
        );
      } else {
        soundManager.ui.lose();
        onNotify(`${res.outcome.hitCount} hits — no payout this draw.`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setDrawing(false);
    }
  }

  const pickSet = new Set(picks);
  const drawnSet = new Set(drawn);

  return (
    <GameShell
      title="Keno"
      subtitle="Pick 1–10 lucky numbers from 1–40 • Match drawn numbers for up to 100×"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <span className="text-slate-300">
            <strong className="text-white">{item.result_data?.hitCount ?? 0}</strong> /{' '}
            {(item.result_data?.picks || []).length} hits • {item.result_data?.multiplier || 0}×
          </span>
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
      <section className="pz-arcade-glass space-y-4 rounded-3xl border border-sky-400/20 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-300">
            Selected: <span className="font-mono text-emerald-300">{picks.length} / 10</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={quickPick}
              disabled={drawing}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Auto Pick
            </button>
            <button
              type="button"
              onClick={() => {
                setPicks([]);
                setDrawn([]);
                setLastOutcome(null);
              }}
              disabled={drawing}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-bold text-slate-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        {/* 1-40 Number Grid */}
        <div className="grid grid-cols-8 gap-1.5">
          {Array.from({ length: 40 }, (_, i) => {
            const num = i + 1;
            const picked = pickSet.has(num);
            const isDrawn = drawnSet.has(num);
            const isHit = picked && isDrawn;

            return (
              <button
                key={num}
                type="button"
                disabled={drawing}
                onClick={() => toggleNumber(num)}
                className={`flex aspect-square items-center justify-center rounded-lg border font-mono text-xs font-extrabold transition active:scale-95 ${
                  isHit
                    ? 'border-emerald-300 bg-emerald-400 text-[#06120D] shadow-[0_0_16px_rgba(52,211,153,0.7)]'
                    : picked
                      ? 'border-sky-400/70 bg-sky-500/25 text-sky-200'
                      : isDrawn
                        ? 'border-rose-400/40 bg-rose-500/20 text-rose-200'
                        : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25'
                }`}
              >
                {num}
              </button>
            );
          })}
        </div>

        {lastOutcome && (
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14]/70 px-3.5 py-2.5 text-center text-xs font-extrabold">
            <span className={lastOutcome.won ? 'text-emerald-300' : 'text-slate-300'}>
              {lastOutcome.hitCount} Match(es) • {lastOutcome.multiplier}× • Payout{' '}
              {formatMoney(lastOutcome.payout)}
            </span>
          </div>
        )}

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={drawing} />

        <button
          type="button"
          disabled={drawing || picks.length === 0}
          onClick={handleDraw}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-50"
        >
          {drawing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Grid3X3 className="h-4 w-4" />}
          {drawing ? 'Drawing 10 Numbers...' : `Play Keno • Stake ${formatMoney(Number(stake) || 0)}`}
        </button>
      </section>
    </GameShell>
  );
}
