import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Trophy } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { prependHistory, roundCoins, sleep } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

const OUTCOMES = [
  { id: '0', label: '0', sub: 'Dot Ball', mult: 2.6, style: 'bg-slate-700/60 text-slate-100 ring-white/20' },
  { id: '1', label: '1', sub: 'Single', mult: 3.0, style: 'bg-sky-500/20 text-sky-200 ring-sky-400/35' },
  { id: '2', label: '2', sub: 'Double', mult: 5.5, style: 'bg-teal-500/20 text-teal-200 ring-teal-400/35' },
  { id: '4', label: '4', sub: 'Four!', mult: 7.5, style: 'bg-emerald-500/25 text-emerald-200 ring-emerald-400/45' },
  { id: '6', label: '6', sub: 'SIX!', mult: 12.0, style: 'bg-amber-500/25 text-amber-200 ring-amber-400/45' },
  { id: 'wicket', label: 'W', sub: 'Wicket!', mult: 9.5, style: 'bg-rose-500/25 text-rose-200 ring-rose-400/45' },
];

export default function CricketBbbGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [selection, setSelection] = useState('4');
  const [stake, setStake] = useState('50');
  const [bowling, setBowling] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const activeOpt = OUTCOMES.find((o) => o.id === selection) || OUTCOMES[0];

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('cricket_bbb', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleBowl() {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.cricket.batHit();
    onBalanceChange(roundCoins(balance - amount));
    setBowling(true);
    try {
      const [res] = await Promise.all([
        playApi.cricketBbb({ selection, stake: amount }),
        sleep(220),
      ]);
      setLastOutcome(res.outcome);
      onBalanceChange(res.balance);
      setHistory((prev) => prependHistory(prev, res.bet));

      if (res.outcome.outcome === 'wicket') {
        soundManager.cricket.wicket();
      } else if (res.outcome.outcome === '4' || res.outcome.outcome === '6' || res.outcome.won) {
        soundManager.cricket.boundary();
      }

      if (res.outcome.won) {
        onNotify(`${res.outcome.label} • Won +${formatMoney(res.outcome.payout)}!`, 'success');
      } else {
        onNotify(`Delivery: ${res.outcome.label}`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setBowling(false);
    }
  }

  return (
    <GameShell
      title="Cricket Ball-by-Ball"
      subtitle="Call the next delivery outcome: 0, 1, 2, 4, 6, or Wicket"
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
              {item.result_data?.outcome === 'wicket' ? 'W' : item.result_data?.outcome}
            </span>
            <span className="text-slate-400">Pick: {item.selection.toUpperCase()}</span>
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
      <section className="glass-card space-y-5 rounded-3xl border-emerald-500/20 p-5 sm:p-6">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.07] bg-gradient-to-br from-emerald-950/60 via-[#0B0E14] to-amber-950/40 py-7">
          <div
            className={`flex h-24 w-24 items-center justify-center rounded-full border-4 font-mono text-3xl font-extrabold shadow-2xl ${
              bowling
                ? 'animate-bounce border-amber-300 bg-rose-600 text-white'
                : lastOutcome?.outcome === 'wicket'
                  ? 'border-rose-300 bg-rose-600 text-white'
                  : lastOutcome?.outcome === '6'
                    ? 'border-amber-300 bg-amber-500 text-[#1C1202]'
                    : lastOutcome?.outcome === '4'
                      ? 'border-emerald-300 bg-emerald-500 text-[#06120D]'
                      : 'border-white/25 bg-white/10 text-white'
            }`}
          >
            {bowling ? '•' : lastOutcome ? (lastOutcome.outcome === 'wicket' ? 'W' : lastOutcome.outcome) : '6'}
          </div>
          <div className="mt-3 text-xs font-extrabold uppercase tracking-wider text-slate-300">
            {bowling
              ? 'Bowler running in...'
              : lastOutcome
                ? `${lastOutcome.label} ${lastOutcome.won ? `• WON +${formatMoney(lastOutcome.payout)}` : ''}`
                : 'Predict the next ball'}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {OUTCOMES.map((o) => (
            <button
              key={o.id}
              type="button"
              disabled={bowling}
              onClick={() => setSelection(o.id)}
              className={`rounded-2xl py-3.5 text-center ring-1 transition active:scale-95 ${o.style} ${
                selection === o.id ? 'ring-2 ring-white scale-[1.02]' : 'opacity-85'
              }`}
            >
              <div className="font-mono text-lg font-extrabold">{o.label}</div>
              <div className="text-[10px] font-semibold opacity-90">{o.sub}</div>
              <div className="mt-0.5 font-mono text-[11px] font-bold">{o.mult}×</div>
            </button>
          ))}
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={bowling} />

        <button
          type="button"
          disabled={bowling}
          onClick={handleBowl}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-60"
        >
          {bowling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />}
          {bowling
            ? 'Bowling...'
            : `Bet ${activeOpt.sub.toUpperCase()} • Win ${formatMoney((Number(stake) || 0) * activeOpt.mult)}`}
        </button>
      </section>
    </GameShell>
  );
}
