import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Triangle } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, getArenaCenter, HAPTICS, spawnBurst, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

const MULTIPLIERS_MAP = {
  8: {
    low: [5.0, 1.9, 1.0, 0.9, 0.5, 0.9, 1.0, 1.9, 5.0],
    medium: [12, 2.8, 1.2, 0.6, 0.4, 0.6, 1.2, 2.8, 12],
    high: [26, 3.6, 1.4, 0.3, 0.1, 0.3, 1.4, 3.6, 26],
  },
  12: {
    low: [9.0, 2.8, 1.5, 1.2, 1.0, 0.9, 0.5, 0.9, 1.0, 1.2, 1.5, 2.8, 9.0],
    medium: [30, 10, 3.6, 1.8, 1.0, 0.5, 0.3, 0.5, 1.0, 1.8, 3.6, 10, 30],
    high: [60, 16, 5, 2, 1.0, 0.3, 0.1, 0.3, 1.0, 2, 5, 16, 60],
  },
};

function slotColor(mult) {
  if (mult >= 10) return 'bg-rose-500 text-white border-rose-300/60';
  if (mult >= 3) return 'bg-amber-500 text-[#1C1202] border-amber-200/60';
  if (mult >= 1) return 'bg-emerald-500 text-[#06120D] border-emerald-200/60';
  return 'bg-slate-700 text-slate-200 border-slate-500/40';
}

export default function PlinkoGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [risk, setRisk] = useState('medium');
  const [rows, setRows] = useState(8);
  const [dropping, setDropping] = useState(false);
  const [ballPos, setBallPos] = useState(null); // { row, col }
  const [litPeg, setLitPeg] = useState(null); // "r-c"
  const [activeSlot, setActiveSlot] = useState(null);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const slots = MULTIPLIERS_MAP[rows][risk];

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('plinko', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleDrop() {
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
    soundManager.wheel.tick();
    onBalanceChange(roundCoins(balance - amount));
    setDropping(true);
    setActiveSlot(null);
    setLastOutcome(null);

    try {
      const res = await playApi.plinko({ stake: amount, risk, rows });
      const path = res.outcome.path || [];
      let col = 0;
      setBallPos({ row: 0, col: 0 });

      for (let r = 0; r < path.length; r += 1) {
        await new Promise((resolve) => setTimeout(resolve, rows === 12 ? 62 : 82));
        col += path[r];
        setBallPos({ row: r + 1, col });
        setLitPeg(`${r}-${col}`);
        soundManager.wheel.tick();
        triggerHaptic([6]);
      }
      setLitPeg(null);

      setActiveSlot(res.outcome.slotIndex);
      setLastOutcome(res.outcome);
      onBalanceChange(res.balance);
      setHistory((prev) => prependHistory(prev, res.bet));

      if (res.outcome.multiplier >= 1) {
        soundManager.wheel.winHit();
        feedbackWin(res.outcome.multiplier >= 5);
        onNotify(`Hit ${res.outcome.multiplier}× • +${formatMoney(res.outcome.payout)}!`, 'success');
      } else {
        soundManager.arcade.hit();
        const c = getArenaCenter();
        spawnBurst('sparks', { x: c.x, y: c.y, count: 10 });
        onNotify(`Landed on ${res.outcome.multiplier}× (${formatMoney(res.outcome.payout)})`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setDropping(false);
    }
  }

  // SVG peg geometry
  const width = 360;
  const height = rows === 12 ? 250 : 210;
  const topY = 22;
  const bottomY = height - 20;
  const rowGap = (bottomY - topY) / rows;
  const colGap = rows === 12 ? 24 : 34;

  const getBallXY = () => {
    if (!ballPos) return null;
    const x = width / 2 + (ballPos.col - ballPos.row / 2) * colGap;
    const y = topY + ballPos.row * rowGap;
    return { x, y };
  };

  const ballXY = getBallXY();

  return (
    <GameShell
      title="Plinko"
      subtitle="Drop the ball down the peg pyramid into glowing multiplier slots"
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
              {item.result_data?.multiplier ?? 0}×
            </span>
            <span className="capitalize text-slate-400">{item.selection}</span>
          </div>
          <span
            className={`font-mono font-bold ${
              Number(item.payout) >= Number(item.stake) ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {formatMoney(item.payout)}
          </span>
        </div>
      )}
    >
      <section className="glass-card space-y-4 rounded-3xl border-emerald-500/20 p-4 sm:p-6">
        {/* Peg Pyramid Board */}
        <div className="pz-slate-tray rounded-2xl border border-amber-300/15 px-2 pb-3 pt-2">
          <svg viewBox={`0 0 ${width} ${height}`} className="mx-auto w-full max-w-md">
            {Array.from({ length: rows }, (_, r) => {
              const pins = r + 3;
              const y = topY + r * rowGap + rowGap * 0.4;
              return Array.from({ length: pins }, (__, c) => {
                const x = width / 2 + (c - (pins - 1) / 2) * colGap;
                const isLit = litPeg === `${r}-${c}` || litPeg === `${r}-${c - 1}`;
                return (
                  <g key={`${r}-${c}`}>
                    {isLit && (
                      <circle cx={x} cy={y} r={rows === 12 ? 8 : 9.5} fill="rgba(52,211,153,0.4)" />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={rows === 12 ? (isLit ? 4 : 3) : isLit ? 4.8 : 3.6}
                      fill={isLit ? '#6EE7B7' : 'rgba(226, 232, 240, 0.8)'}
                    />
                  </g>
                );
              });
            })}

            {ballXY && (
              <g>
                <circle cx={ballXY.x} cy={ballXY.y} r="11" fill="rgba(16,185,129,0.28)" />
                <circle
                  cx={ballXY.x}
                  cy={ballXY.y}
                  r="6.5"
                  fill="#34D399"
                  stroke="#ECFDF5"
                  strokeWidth="1.5"
                />
              </g>
            )}
          </svg>

          {/* Multiplier Slots */}
          <div
            className="mx-auto grid max-w-md gap-1"
            style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}
          >
            {slots.map((mult, idx) => (
              <div
                key={idx}
                className={`rounded-md border py-1.5 text-center font-mono text-[9px] font-extrabold transition-transform duration-150 sm:text-[10px] ${slotColor(
                  mult
                )} ${activeSlot === idx ? 'translate-y-1 scale-110 ring-2 ring-white shadow-lg' : 'opacity-90'}`}
              >
                {mult}×
              </div>
            ))}
          </div>

          {lastOutcome && !dropping && (
            <div className="mt-3 text-center text-xs font-extrabold">
              <span
                className={`rounded-xl px-3 py-1 ${
                  lastOutcome.multiplier >= 1
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-700/60 text-slate-200'
                }`}
              >
                Landed {lastOutcome.multiplier}× • Payout {formatMoney(lastOutcome.payout)}
              </span>
            </div>
          )}
        </div>

        {/* Risk & Rows Controls */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Risk
            </div>
            <div className="grid grid-cols-3 gap-1">
              {['low', 'medium', 'high'].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  disabled={dropping}
                  onClick={() => {
                    setRisk(lvl);
                    setActiveSlot(null);
                  }}
                  className={`rounded-xl py-2 text-[11px] font-bold capitalize transition ${
                    risk === lvl
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                      : 'border border-white/10 bg-white/[0.04] text-slate-400'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Rows
            </div>
            <div className="grid grid-cols-2 gap-1">
              {[8, 12].map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={dropping}
                  onClick={() => {
                    setRows(r);
                    setActiveSlot(null);
                    setBallPos(null);
                  }}
                  className={`rounded-xl py-2 font-mono text-xs font-bold transition ${
                    rows === r
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                      : 'border border-white/10 bg-white/[0.04] text-slate-400'
                  }`}
                >
                  {r} Rows
                </button>
              ))}
            </div>
          </div>
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={dropping} />

        <button
          type="button"
          disabled={dropping}
          onClick={handleDrop}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {dropping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Triangle className="h-4 w-4" />}
          {dropping ? 'Dropping Ball...' : `Drop Ball • Stake ${formatMoney(Number(stake) || 0)}`}
        </button>
      </section>
    </GameShell>
  );
}
