import React, { useCallback, useEffect, useState } from 'react';
import { Compass, Loader2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins, sleep } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

const SEGMENTS = [
  { id: 0, label: '0×', multiplier: 0, color: '#334155' },
  { id: 1, label: '1.5×', multiplier: 1.5, color: '#10B981' },
  { id: 2, label: '0.5×', multiplier: 0.5, color: '#F59E0B' },
  { id: 3, label: '2×', multiplier: 2, color: '#06B6D4' },
  { id: 4, label: '0×', multiplier: 0, color: '#334155' },
  { id: 5, label: '1.2×', multiplier: 1.2, color: '#14B8A6' },
  { id: 6, label: '0×', multiplier: 0, color: '#334155' },
  { id: 7, label: '0.5×', multiplier: 0.5, color: '#F59E0B' },
  { id: 8, label: '5×', multiplier: 5, color: '#EC4899' },
  { id: 9, label: '0×', multiplier: 0, color: '#334155' },
  { id: 10, label: '0×', multiplier: 0, color: '#334155' },
  { id: 11, label: '0×', multiplier: 0, color: '#334155' },
];

const SLICE_DEG = 360 / SEGMENTS.length;

function describeSlice(index) {
  const startAngle = ((index * SLICE_DEG - 90) * Math.PI) / 180;
  const endAngle = (((index + 1) * SLICE_DEG - 90) * Math.PI) / 180;
  const x1 = 150 + 138 * Math.cos(startAngle);
  const y1 = 150 + 138 * Math.sin(startAngle);
  const x2 = 150 + 138 * Math.cos(endAngle);
  const y2 = 150 + 138 * Math.sin(endAngle);
  return `M150,150 L${x1},${y1} A138,138 0 0,1 ${x2},${y2} Z`;
}

export default function SpinWheelGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('spin_wheel', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleSpin() {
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
    soundManager.wheel.spinStart();
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setSpinning(true);
    try {
      const res = await playApi.spinWheel({ stake: amount });
      const idx = res.outcome.segmentIndex;
      // Land pointer (top = 0deg) at center of segment idx
      const targetAngle = 360 - (idx * SLICE_DEG + SLICE_DEG / 2);
      setRotation((prev) => {
        const normalized = prev % 360;
        return prev + (360 - normalized) + 1440 + targetAngle;
      });

      await sleep(1450);
      setLastOutcome(res.outcome);
      onBalanceChange(res.balance);
      setHistory((prev) => prependHistory(prev, res.bet));

      const seg = res.outcome.segment;
      if (seg.multiplier >= 1) {
        soundManager.wheel.winHit();
        feedbackWin(seg.multiplier >= 5);
        onNotify(`Hit ${seg.label} • Won +${formatMoney(res.outcome.payout)}!`, 'success');
      } else {
        soundManager.ui.lose();
        onNotify(`Landed on ${seg.label} (${formatMoney(res.outcome.payout)})`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setSpinning(false);
    }
  }

  return (
    <GameShell
      title="Spin Wheel"
      subtitle="Spin the multiplier wheel for instant wins up to 5×"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <span className="rounded-md bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
            {item.result_data?.label || '0×'}
          </span>
          <span
            className={`font-mono font-bold ${
              Number(item.payout) > 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {Number(item.payout) > 0 ? `+${formatMoney(item.payout)}` : `-${formatMoney(item.stake)}`}
          </span>
        </div>
      )}
    >
      <section className="pz-arcade-glass space-y-5 rounded-3xl border border-amber-300/20 p-4 sm:p-6">
        <div className="relative flex flex-col items-center justify-center">
          {/* Top Pointer */}
          <div className="z-10 -mb-3 h-0 w-0 border-l-[10px] border-r-[10px] border-t-[18px] border-l-transparent border-r-transparent border-t-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.8)]" />

          <svg
            viewBox="0 0 300 300"
            className="h-64 w-64 drop-shadow-2xl sm:h-72 sm:w-72"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning ? 'transform 1.4s cubic-bezier(0.14, 0.76, 0.16, 1)' : 'none',
            }}
          >
            <circle cx="150" cy="150" r="144" fill="#0B0E14" stroke="rgba(16,185,129,0.5)" strokeWidth="4" />
            {SEGMENTS.map((seg, idx) => {
              const midDeg = idx * SLICE_DEG + SLICE_DEG / 2 - 90;
              const midRad = (midDeg * Math.PI) / 180;
              const tx = 150 + 96 * Math.cos(midRad);
              const ty = 150 + 96 * Math.sin(midRad);
              return (
                <g key={seg.id}>
                  <path d={describeSlice(idx)} fill={seg.color} stroke="#0B0E14" strokeWidth="2.5" />
                  <text
                    x={tx}
                    y={ty}
                    fill="#FFFFFF"
                    fontSize="13"
                    fontWeight="800"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${midDeg + 90}, ${tx}, ${ty})`}
                  >
                    {seg.label}
                  </text>
                </g>
              );
            })}
            <circle cx="150" cy="150" r="22" fill="#0B0E14" stroke="#34D399" strokeWidth="3" />
            <text
              x="150"
              y="151"
              fill="#34D399"
              fontSize="10"
              fontWeight="800"
              textAnchor="middle"
              dominantBaseline="middle"
            >
              PZ
            </text>
          </svg>

          {lastOutcome && !spinning && (
            <div
              className={`mt-4 rounded-xl px-4 py-1.5 text-xs font-extrabold uppercase ${
                lastOutcome.segment.multiplier >= 1
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-slate-700/70 text-slate-200'
              }`}
            >
              Landed {lastOutcome.segment.label} • Payout {formatMoney(lastOutcome.payout)}
            </div>
          )}
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={spinning} />

        <button
          type="button"
          disabled={spinning}
          onClick={handleSpin}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {spinning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Compass className="h-4 w-4" />}
          {spinning ? 'Spinning...' : `Spin Wheel • Stake ${formatMoney(Number(stake) || 0)}`}
        </button>
      </section>
    </GameShell>
  );
}
