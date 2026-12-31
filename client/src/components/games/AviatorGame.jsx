import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Plane, Sparkles } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

export default function AviatorGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [flight, setFlight] = useState(null); // { roundId, startedAtMs, growthRate, stake }
  const [displayMult, setDisplayMult] = useState(1.0);
  const [phase, setPhase] = useState('idle'); // 'idle' | 'flying' | 'cashed_out' | 'crashed'
  const [lastResult, setLastResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);

  const rafRef = useRef(null);
  const pollRef = useRef(null);
  const activeFlightRef = useRef(null);

  const stopLoops = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('aviator', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  const startFlightLoops = useCallback(
    (active) => {
      stopLoops();
      activeFlightRef.current = active;
      setFlight(active);
      setPhase('flying');
      setLastResult(null);

      const rate = active.growthRate || 0.14;
      let lastPaint = 0;
      let lastVal = 1.0;
      const tickFrame = (now) => {
        const current = activeFlightRef.current;
        if (!current) return;
        // Throttle React re-renders to ~18fps (55ms) instead of 60fps SVG diffs
        if (now - lastPaint >= 55) {
          lastPaint = now;
          const sec = Math.max(0, Date.now() - current.startedAtMs) / 1000;
          const m = Math.min(100, Math.floor(Math.exp(rate * sec) * 100) / 100);
          if (m !== lastVal) {
            lastVal = m;
            setDisplayMult(m);
          }
        }
        rafRef.current = requestAnimationFrame(tickFrame);
      };
      rafRef.current = requestAnimationFrame(tickFrame);

      // Server-authoritative crash check (never leaks crashPoint before crash)
      pollRef.current = setInterval(async () => {
        const current = activeFlightRef.current;
        if (!current) return;
        try {
          const check = await playApi.aviatorCheck({ roundId: current.roundId });
          if (check.crashed) {
            stopLoops();
            activeFlightRef.current = null;
            setFlight(null);
            setDisplayMult(Number(check.crashPoint || 1));
            setPhase('crashed');
            setLastResult({ won: false, crashPoint: check.crashPoint, payout: 0 });
            soundManager.crash.crash();
            onNotify(`Flew away at ${Number(check.crashPoint).toFixed(2)}×!`, 'error');
            loadHistory();
          }
        } catch {
          // ignore transient poll hiccup
        }
      }, 350);
    },
    [stopLoops, onNotify, loadHistory]
  );

  useEffect(() => {
    loadHistory();
    playApi
      .aviatorActive()
      .then((res) => {
        if (res.flight) {
          startFlightLoops(res.flight);
        }
      })
      .catch(() => {});
    return () => stopLoops();
  }, [loadHistory, startFlightLoops, stopLoops]);

  async function handleTakeOff() {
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
    soundManager.crash.takeoff();
    onBalanceChange(roundCoins(balance - amount));
    setBusy(true);
    try {
      const res = await playApi.aviatorStart({ stake: amount });
      onBalanceChange(res.balance);
      startFlightLoops(res.flight);
    } catch (err) {
      onBalanceChange(prevBalance);
      if (err.data?.activeFlight) {
        startFlightLoops(err.data.activeFlight);
      }
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCashout() {
    if (!flight || busy) return;
    setBusy(true);
    soundManager.crash.cashout();
    stopLoops();
    const roundId = flight.roundId;
    activeFlightRef.current = null;

    try {
      const res = await playApi.aviatorCashout({ roundId });
      setFlight(null);
      if (res.crashed) {
        setDisplayMult(Number(res.crashPoint || 1));
        setPhase('crashed');
        setLastResult({ won: false, crashPoint: res.crashPoint, payout: 0 });
        soundManager.crash.crash();
        onNotify(`Too late! Crashed at ${Number(res.crashPoint).toFixed(2)}×`, 'error');
      } else {
        setDisplayMult(Number(res.multiplier));
        setPhase('cashed_out');
        setLastResult({
          won: true,
          multiplier: res.multiplier,
          crashPoint: res.crashPoint,
          payout: res.payout,
        });
        onBalanceChange(res.balance);
        onNotify(`Cashed out at ${res.multiplier.toFixed(2)}× • +${formatMoney(res.payout)}!`, 'success');
      }
      loadHistory();
    } catch (err) {
      onNotify(err.message, 'error');
      setFlight(null);
      setPhase('idle');
    } finally {
      setBusy(false);
    }
  }

  // Compute SVG flight curve coordinates from current multiplier
  const normX = Math.min(1, Math.log(Math.max(1, displayMult)) / Math.log(12));
  const endX = 24 + normX * 296;
  const endY = 165 - Math.pow(normX, 0.85) * 135;
  const ctrlX = 24 + normX * 160;
  const ctrlY = 165 - Math.pow(normX, 1.4) * 38;

  const isFlying = phase === 'flying' && Boolean(flight);
  const strokeColor =
    phase === 'crashed' ? '#F43F5E' : phase === 'cashed_out' ? '#34D399' : '#10B981';

  return (
    <GameShell
      title="Aviator"
      subtitle="Cash out before the emerald multiplier curve flies away"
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
              Crash: {Number(item.result_data?.crashPoint ?? 1).toFixed(2)}×
            </span>
            <span className="text-slate-400">
              {item.status === 'won'
                ? `Out @ ${Number(item.result_data?.cashoutMultiplier ?? 1).toFixed(2)}×`
                : 'Crashed'}
            </span>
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
      <section className="glass-card space-y-4 rounded-3xl border-emerald-500/20 p-4 sm:p-6">
        {/* Animated Flight Graph */}
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#0A131A] via-[#0B0E14] to-[#0D1A18]">
          <svg viewBox="0 0 360 190" className="h-52 w-full sm:h-64">
            <defs>
              <linearGradient id="flightFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.35" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Grid lines */}
            {[45, 90, 135].map((y) => (
              <line
                key={y}
                x1="20"
                y1={y}
                x2="345"
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="4 4"
              />
            ))}

            {/* Area + Curve */}
            <path
              d={`M24 165 Q${ctrlX} ${ctrlY} ${endX} ${endY} L${endX} 165 Z`}
              fill="url(#flightFill)"
            />
            <path
              d={`M24 165 Q${ctrlX} ${ctrlY} ${endX} ${endY}`}
              fill="none"
              stroke={strokeColor}
              strokeWidth="4"
              strokeLinecap="round"
            />

            {/* Plane dot */}
            <circle cx={endX} cy={endY} r="7" fill={strokeColor} />
            <circle cx={endX} cy={endY} r="14" stroke={strokeColor} strokeOpacity="0.35" strokeWidth="2" />
          </svg>

          {/* Big Multiplier Center Readout */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <div
              className={`font-mono text-4xl font-extrabold tracking-tight sm:text-5xl ${
                phase === 'crashed'
                  ? 'text-rose-400'
                  : phase === 'cashed_out'
                    ? 'text-emerald-300'
                    : 'text-white drop-shadow-[0_0_24px_rgba(16,185,129,0.5)]'
              }`}
            >
              {displayMult.toFixed(2)}×
            </div>
            <div className="mt-1.5 text-xs font-bold uppercase tracking-wider">
              {phase === 'flying' && <span className="text-emerald-300">Flying...</span>}
              {phase === 'crashed' && (
                <span className="text-rose-300">Flew Away!</span>
              )}
              {phase === 'cashed_out' && lastResult && (
                <span className="text-emerald-300">
                  Won +{formatMoney(lastResult.payout)} (Crash: {Number(lastResult.crashPoint).toFixed(2)}×)
                </span>
              )}
              {phase === 'idle' && <span className="text-slate-400">Ready for takeoff</span>}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        {isFlying ? (
          <button
            type="button"
            disabled={busy}
            onClick={handleCashout}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-emerald-400 py-4 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            CASH OUT {formatMoney((flight?.stake || 0) * displayMult)} ({displayMult.toFixed(2)}×)
          </button>
        ) : (
          <div className="space-y-4">
            <StakeControl value={stake} onChange={setStake} balance={balance} disabled={busy} />
            <button
              type="button"
              disabled={busy}
              onClick={handleTakeOff}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plane className="h-4 w-4" />}
              {busy ? 'Launching...' : `Take Off • Stake ${formatMoney(Number(stake) || 0)}`}
            </button>
          </div>
        )}
      </section>
    </GameShell>
  );
}
