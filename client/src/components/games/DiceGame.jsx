import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, SlidersHorizontal } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, getArenaCenter, HAPTICS, spawnBurst, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import LiveRoundBanner, { useLiveTable } from './LiveRoundBanner';

export default function DiceGame({
  balance,
  socketRef,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [target, setTarget] = useState(50);
  const [condition, setCondition] = useState('over'); // 'over' | 'under'
  const [stake, setStake] = useState('50');
  const [rolling, setRolling] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const live = useLiveTable('dice', {
    socketRef,
    onBalanceChange,
    onNotify,
    onResult: (payload) => {
      const rd = payload?.resultData || {};
      if (rd.roll !== undefined) {
        soundManager.dice.roll();
        setLastOutcome({
          roll: Number(rd.roll),
          condition: rd.winner,
          target: 50,
          won: false,
          payout: 0,
          multiplier: 0,
        });
        loadHistory();
      }
    },
  });

  useEffect(() => {
    if (!live.timerEnabled) return;
    if (live.status === 'BETTING' || live.status === 'LOCKED' || live.status === 'PAUSED') {
      setLastOutcome(null);
      setRolling(false);
    }
  }, [live.timerEnabled, live.status, live.state?.roundId]);

  const winChance = condition === 'over' ? 100 - target : target;
  const multiplier = Math.floor((90 / winChance) * 100) / 100;

  const loadHistory = useCallback(async () => {
    try {
      const data = await playApi.getHistory('dice', 12);
      setHistory(data.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleRoll() {
    const amount = Number(stake);
    if (!amount || amount <= 0) {
      onNotify('Enter a valid stake.', 'error');
      return;
    }
    if (amount > balance) {
      onNotify('Insufficient wallet balance.', 'error');
      return;
    }

    if (live.timerEnabled) {
      if (!live.isBettingOpen) {
        onNotify('Betting is closed for this round.', 'error');
        return;
      }
      await live.placeLiveBet({ selection: condition, stake: amount });
      return;
    }

    const prevBalance = balance;
    soundManager.dice.roll();
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setRolling(true);
    try {
      const data = await playApi.dice({ target, condition, stake: amount });
      setLastOutcome(data.outcome);
      onBalanceChange(data.balance);
      setHistory((prev) => prependHistory(prev, data.bet));
      if (data.outcome.won) {
        soundManager.ui.win();
        feedbackWin(Number(data.outcome.multiplier) >= 3);
        onNotify(
          `Rolled ${data.outcome.roll.toFixed(2)} • Won +${formatMoney(data.outcome.payout)}`,
          'success'
        );
      } else {
        soundManager.ui.lose();
        const c = getArenaCenter();
        spawnBurst('sparks', { x: c.x, y: c.y, count: 10 });
        onNotify(`Rolled ${data.outcome.roll.toFixed(2)} — missed target.`, 'info');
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
      title="Dice"
      subtitle="Slide your target (5–95) and roll over or under"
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
              {Number(item.result_data?.roll ?? 0).toFixed(2)}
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
        <LiveRoundBanner live={live} />
        {/* Big Roll Display */}
        <div className="pz-slate-tray rounded-2xl border border-white/10 py-6 text-center">
          <div
            className={`font-mono text-5xl font-extrabold tracking-tight ${
              !lastOutcome
                ? 'text-white'
                : lastOutcome.won
                  ? 'text-emerald-400 drop-shadow-[0_0_20px_rgba(16,185,129,0.5)]'
                  : 'text-rose-400'
            }`}
          >
            {lastOutcome ? lastOutcome.roll.toFixed(2) : '50.00'}
          </div>
          <div className="mt-1.5 text-xs text-slate-400">
            {lastOutcome
              ? lastOutcome.won
                ? `Won +${formatMoney(lastOutcome.payout)} at ${lastOutcome.multiplier}×`
                : `Needed ${lastOutcome.condition.toUpperCase()} ${lastOutcome.target}`
              : 'Roll between 0.00 and 99.99'}
          </div>

          {/* Probability Track */}
          <div className="mx-auto mt-5 max-w-md px-5">
            <div className="relative h-3 w-full rounded-full bg-rose-500/35">
              {condition === 'over' ? (
                <div
                  className="absolute inset-y-0 right-0 rounded-r-full bg-gradient-to-r from-emerald-500 to-teal-300"
                  style={{ width: `${100 - target}%` }}
                />
              ) : (
                <div
                  className="absolute inset-y-0 left-0 rounded-l-full bg-gradient-to-r from-emerald-500 to-teal-300"
                  style={{ width: `${target}%` }}
                />
              )}

              {lastOutcome && (
                <div
                  className={`absolute -top-2 h-7 w-1.5 -translate-x-1/2 rounded-full ${
                    lastOutcome.won ? 'bg-emerald-300 shadow-[0_0_12px_#34D399]' : 'bg-rose-300'
                  }`}
                  style={{ left: `${Math.max(1, Math.min(99, lastOutcome.roll))}%` }}
                />
              )}
            </div>

            <input
              type="range"
              min="5"
              max="95"
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
              className="mt-3 w-full accent-emerald-400"
            />
            <div className="flex justify-between font-mono text-[10px] text-slate-500">
              <span>5</span>
              <span>Target: {target}</span>
              <span>95</span>
            </div>
          </div>
        </div>

        {/* Mode Toggle + Metrics */}
        <div className="grid grid-cols-2 gap-2.5">
          {['over', 'under'].map((cond) => (
            <button
              key={cond}
              type="button"
              onClick={() => setCondition(cond)}
              className={`rounded-2xl py-2.5 text-xs font-extrabold uppercase transition ${
                condition === cond
                  ? 'bg-emerald-500 text-[#06120D] ring-2 ring-emerald-200'
                  : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              Roll {cond} {target}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Multiplier</div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-emerald-300">
              {multiplier}×
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Win Chance</div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-white">{winChance}%</div>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Payout</div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-teal-300">
              {formatMoney((Number(stake) || 0) * multiplier)}
            </div>
          </div>
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={rolling} />

        <button
          type="button"
          disabled={live.timerEnabled ? !live.isBettingOpen || live.placing : rolling}
          onClick={handleRoll}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {(rolling || live.placing) ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <SlidersHorizontal className="h-4 w-4" />
          )}
          {live.timerEnabled
            ? live.isBettingOpen
              ? `Bet ${condition.toUpperCase()} 50 • ₹${formatMoney(Number(stake) || 0)}`
              : live.isLocked
                ? 'Betting Closed'
                : live.isResult
                  ? 'Rolling Result...'
                  : 'Table Paused'
            : rolling
              ? 'Rolling...'
              : `Roll ${condition.toUpperCase()} ${target}`}
        </button>
      </section>
    </GameShell>
  );
}
