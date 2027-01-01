import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, Lock, Sparkles } from 'lucide-react';
import { formatMoney, liveApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { HAPTICS, triggerHaptic } from '../../utils/gameMotion';

/**
 * Shared real-time hook subscribing a table game to its server-authoritative round room.
 * Falls back cleanly to REST state when socket reconnects.
 */
export function useLiveTable(gameKey, { socketRef, onBalanceChange, onResult, onNotify } = {}) {
  const [state, setState] = useState(null);
  const [myBets, setMyBets] = useState([]);
  const [placing, setPlacing] = useState(false);

  const onResultRef = useRef(onResult);
  const onBalanceRef = useRef(onBalanceChange);
  const onNotifyRef = useRef(onNotify);
  const lastRoundIdRef = useRef(null);
  const lastLockBeepRef = useRef(null);

  onResultRef.current = onResult;
  onBalanceRef.current = onBalanceChange;
  onNotifyRef.current = onNotify;

  const refreshMyBets = useCallback(async () => {
    try {
      const res = await liveApi.getMyBets(gameKey);
      setMyBets(res.bets || []);
    } catch {
      // ignore transient error
    }
  }, [gameKey]);

  useEffect(() => {
    let mounted = true;
    liveApi
      .getState(gameKey)
      .then((snap) => {
        if (!mounted) return;
        lastRoundIdRef.current = snap.roundId;
        setState(snap);
      })
      .catch(() => {});
    refreshMyBets();

    const socket = socketRef?.current;
    if (!socket) {
      return () => {
        mounted = false;
      };
    }

    socket.emit('live:join', gameKey);

    const handleState = (snap) => {
      if (!mounted || snap?.gameKey !== gameKey) return;
      if (lastRoundIdRef.current && snap.roundId !== lastRoundIdRef.current) {
        setMyBets([]);
      }
      lastRoundIdRef.current = snap.roundId;
      setState(snap);
    };

    const handleTick = (tick) => {
      if (!mounted || tick?.gameKey !== gameKey) return;
      if (tick.status === 'LOCKED' && tick.secondsLeft > 0 && lastLockBeepRef.current !== `${tick.roundId}-${tick.secondsLeft}`) {
        lastLockBeepRef.current = `${tick.roundId}-${tick.secondsLeft}`;
        soundManager.wheel.tick();
      }
      setState((prev) =>
        prev
          ? {
              ...prev,
              roundId: tick.roundId ?? prev.roundId,
              roundCode: tick.roundCode ?? prev.roundCode,
              status: prev.paused ? 'PAUSED' : tick.status ?? prev.status,
              secondsLeft: tick.secondsLeft,
              endsAt: tick.endsAt ?? prev.endsAt,
            }
          : prev
      );
    };

    const handleResult = (payload) => {
      if (!mounted || payload?.gameKey !== gameKey) return;
      onResultRef.current?.(payload);
    };

    const handleMyResult = (summary) => {
      if (!mounted || summary?.gameKey !== gameKey) return;
      if (summary.balance !== undefined && summary.balance !== null) {
        const nextBal = Number(summary.balance);
        if (Number.isFinite(nextBal)) onBalanceRef.current?.(nextBal);
      }
      refreshMyBets();
      if (Number(summary.totalPayout) > 0) {
        onNotifyRef.current?.(
          `Round #${summary.roundCode}: Won +${formatMoney(summary.totalPayout)}!`,
          'success'
        );
      } else {
        onNotifyRef.current?.(
          `Round #${summary.roundCode} result: ${String(summary.winner || '').toUpperCase()}`,
          'info'
        );
      }
    };

    socket.on('live_table:state', handleState);
    socket.on('live_table:tick', handleTick);
    socket.on('live_table:result', handleResult);
    socket.on('live_table:my_result', handleMyResult);

    return () => {
      mounted = false;
      socket.emit('live:leave', gameKey);
      socket.off('live_table:state', handleState);
      socket.off('live_table:tick', handleTick);
      socket.off('live_table:result', handleResult);
      socket.off('live_table:my_result', handleMyResult);
    };
  }, [gameKey, socketRef, refreshMyBets]);

  const placeLiveBet = useCallback(
    async ({ selection, stake }) => {
      if (!state?.roundId) return null;
      setPlacing(true);
      soundManager.cards.chipBet();
      triggerHaptic(HAPTICS.tap);
      try {
        const res = await liveApi.placeBet(gameKey, {
          selection,
          stake,
          roundId: state.roundId,
        });
        if (Number.isFinite(Number(res.balance))) {
          onBalanceRef.current?.(Number(res.balance));
        }
        if (res.bet) {
          setMyBets((prev) => [res.bet, ...prev]);
        }
        onNotifyRef.current?.(
          `Bet ₹${formatMoney(stake)} placed on ${String(selection).toUpperCase()}!`,
          'success'
        );
        return res;
      } catch (err) {
        onNotifyRef.current?.(err.message, 'error');
        return null;
      } finally {
        setPlacing(false);
      }
    },
    [gameKey, state?.roundId]
  );

  return {
    state,
    myBets,
    placing,
    timerEnabled: Boolean(state?.timerEnabled),
    status: state?.paused ? 'PAUSED' : state?.status || 'BETTING',
    secondsLeft: Math.max(0, Number(state?.secondsLeft ?? 0)),
    isBettingOpen: Boolean(state?.timerEnabled) && !state?.paused && state?.status === 'BETTING',
    isLocked: state?.status === 'LOCKED',
    isResult: state?.status === 'RESULT',
    placeLiveBet,
    refreshMyBets,
  };
}

/**
 * Compact 60fps Countdown Timer Ring & Phase Banner for live table arenas.
 */
export default function LiveRoundBanner({ live }) {
  if (!live?.state || !live.timerEnabled) return null;

  const { state, status, secondsLeft, myBets } = live;
  const maxDur =
    status === 'LOCKED'
      ? state.lockDuration || 5
      : status === 'RESULT'
        ? state.resultDuration || 5
        : state.bettingDuration || 25;
  const pct = Math.max(0, Math.min(1, secondsLeft / Math.max(1, maxDur)));
  const r = 15;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - pct);

  const ringColor =
    status === 'PAUSED'
      ? '#F59E0B'
      : status === 'LOCKED'
        ? '#F43F5E'
        : status === 'RESULT'
          ? '#38BDF8'
          : secondsLeft <= 5
            ? '#F59E0B'
            : '#10B981';

  const pillClass =
    status === 'PAUSED'
      ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
      : status === 'LOCKED'
        ? 'border-rose-400/45 bg-rose-500/20 text-rose-200 animate-pulse'
        : status === 'RESULT'
          ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
          : 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300';

  const myStakeTotal = myBets.reduce((sum, b) => sum + Number(b.stake || 0), 0);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#111520]/90 px-3 py-2">
        <div className="flex items-center gap-2.5">
          {/* SVG Countdown Ring */}
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
            <svg className="h-10 w-10 -rotate-90" viewBox="0 0 38 38">
              <circle
                cx="19"
                cy="19"
                r={r}
                fill="none"
                stroke="rgba(255,255,255,0.1)"
                strokeWidth="3"
              />
              <circle
                cx="19"
                cy="19"
                r={r}
                fill="none"
                stroke={ringColor}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={dashOffset}
                style={{ transition: 'stroke-dashoffset 0.35s linear, stroke 0.2s ease' }}
              />
            </svg>
            <span className="tabular-nums absolute font-mono text-[11px] font-extrabold text-white">
              {secondsLeft}
            </span>
          </div>

          <div className="min-w-0">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Round #{state.roundCode}
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase ${pillClass}`}
              >
                {status === 'LOCKED' ? (
                  <Lock className="h-2.5 w-2.5" />
                ) : status === 'RESULT' ? (
                  <Sparkles className="h-2.5 w-2.5" />
                ) : (
                  <Clock className="h-2.5 w-2.5" />
                )}
                {status === 'LOCKED'
                  ? 'Betting Closed'
                  : status === 'RESULT'
                    ? 'Result'
                    : status === 'PAUSED'
                      ? 'Paused'
                      : 'Betting Open'}
              </span>
            </div>
          </div>
        </div>

        {myStakeTotal > 0 ? (
          <div className="text-right">
            <div className="text-[9px] font-bold uppercase text-slate-400">Your Round Bets</div>
            <div className="tabular-nums font-mono text-xs font-extrabold text-emerald-300">
              ₹{formatMoney(myStakeTotal)} ({myBets.length})
            </div>
          </div>
        ) : (
          <div className="text-right">
            <div className="text-[9px] font-bold uppercase text-slate-500">Live Pool</div>
            <div className="tabular-nums font-mono text-xs font-bold text-slate-300">
              ₹{formatMoney(state.totalStake || 0)}
            </div>
          </div>
        )}
      </div>

      {/* Active Round Bets Strip */}
      {myBets.length > 0 && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {myBets.slice(0, 6).map((b) => (
            <span
              key={b.id}
              className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-200"
            >
              {b.selection} • ₹{formatMoney(b.stake)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
