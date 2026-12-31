import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Zap } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackImpact, feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

const TARGET_PRESETS = [1.5, 2, 5, 10, 25];

export default function LimboGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [target, setTarget] = useState('2.00');
  const [stake, setStake] = useState('50');
  const [rolling, setRolling] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const numericTarget = Math.min(100, Math.max(1.01, Number(target) || 2));
  const winChance = Math.min(90, Math.round((90 / numericTarget) * 100) / 100);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('limbo', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handlePlay() {
    const amount = Number(stake);
    if (!amount || amount <= 0) {
      onNotify('Enter a valid stake.', 'error');
      return;
    }
    if (amount > balance) {
      onNotify('Insufficient wallet balance.', 'error');
      return;
    }
    if (numericTarget < 1.01 || numericTarget > 100) {
      onNotify('Target multiplier must be between 1.01 and 100.', 'error');
      return;
    }

    const prevBalance = balance;
    soundManager.crash.takeoff();
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setRolling(true);
    try {
      const res = await playApi.limbo({ stake: amount, targetMultiplier: numericTarget });
      setLastOutcome(res.outcome);
      onBalanceChange(res.balance);
      setHistory((prev) => prependHistory(prev, res.bet));

      if (res.outcome.won) {
        soundManager.crash.cashout();
        feedbackWin(numericTarget >= 5);
        onNotify(
          `Rolled ${res.outcome.rolledMultiplier.toFixed(2)}× • Won +${formatMoney(res.outcome.payout)}!`,
          'success'
        );
      } else {
        soundManager.crash.crash();
        feedbackImpact('shockwave', 3.2);
        onNotify(
          `Rolled ${res.outcome.rolledMultiplier.toFixed(2)}× (needed ${numericTarget.toFixed(2)}×)`,
          'info'
        );
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setRolling(false);
    }
  }

  return (
    <GameShell
      title="Limbo"
      subtitle="Set your target multiplier (1.01×–100×) and beat the instant roll"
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
              {Number(item.result_data?.rolledMultiplier ?? 1).toFixed(2)}×
            </span>
            <span className="text-slate-400">Target: {item.selection}</span>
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
      <section className="pz-arcade-glass space-y-5 rounded-3xl border border-cyan-400/20 p-4 sm:p-6">
        <div className="rounded-2xl border border-white/[0.07] bg-[#0B0E14]/75 py-8 text-center">
          <div
            className={`font-mono text-5xl font-extrabold tracking-tight sm:text-6xl ${
              !lastOutcome
                ? 'text-white'
                : lastOutcome.won
                  ? 'text-emerald-400 drop-shadow-[0_0_24px_rgba(16,185,129,0.5)]'
                  : 'text-rose-400'
            }`}
          >
            {lastOutcome ? `${lastOutcome.rolledMultiplier.toFixed(2)}×` : '1.00×'}
          </div>
          <div className="mt-2 text-xs font-semibold text-slate-400">
            {lastOutcome
              ? lastOutcome.won
                ? `Beat ${lastOutcome.targetMultiplier.toFixed(2)}× • Won +${formatMoney(lastOutcome.payout)}`
                : `Missed target ${lastOutcome.targetMultiplier.toFixed(2)}×`
              : 'Pick a target and hit Play'}
          </div>
        </div>

        {/* Target Multiplier */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-slate-400">
              Target Multiplier
            </span>
            <span className="font-mono text-emerald-300">Win Chance: {winChance}%</span>
          </div>
          <input
            type="number"
            min="1.01"
            max="100"
            step="0.1"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="w-full rounded-2xl border border-white/15 bg-[#0B0E14] px-4 py-3 font-mono text-base font-extrabold text-white outline-none focus:border-emerald-400/60"
          />
          <div className="grid grid-cols-5 gap-1.5">
            {TARGET_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setTarget(String(p.toFixed(2)))}
                className={`rounded-xl py-1.5 font-mono text-xs font-bold transition ${
                  numericTarget === p
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                    : 'border border-white/10 bg-white/[0.04] text-slate-300'
                }`}
              >
                {p}×
              </button>
            ))}
          </div>
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={rolling} />

        <button
          type="button"
          disabled={rolling}
          onClick={handlePlay}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {rolling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
          {rolling
            ? 'Rolling...'
            : `Play Limbo • Win ${formatMoney((Number(stake) || 0) * numericTarget)}`}
        </button>
      </section>
    </GameShell>
  );
}
