import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Clock,
  Users,
  History,
  Coins,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  Lock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { colourApi, formatMoney } from '../api/client';
import { getVolume, setVolume, soundManager, subscribeSound, subscribeVolume, toggleSound } from '../utils/soundManager';

const PRESET_STAKES = [10, 50, 100, 500];

const NUMBER_STYLES = {
  0: 'from-rose-500 via-rose-500 to-violet-600 ring-violet-400/50',
  1: 'from-emerald-500 to-emerald-600 ring-emerald-400/40',
  2: 'from-rose-500 to-red-600 ring-rose-400/40',
  3: 'from-emerald-500 to-emerald-600 ring-emerald-400/40',
  4: 'from-rose-500 to-red-600 ring-rose-400/40',
  5: 'from-emerald-500 via-emerald-500 to-violet-600 ring-violet-400/50',
  6: 'from-rose-500 to-red-600 ring-rose-400/40',
  7: 'from-emerald-500 to-emerald-600 ring-emerald-400/40',
  8: 'from-rose-500 to-red-600 ring-rose-400/40',
  9: 'from-emerald-500 to-emerald-600 ring-emerald-400/40',
};

function selectionBadgeClass(sel) {
  const s = String(sel).toLowerCase();
  if (s === 'green') return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35';
  if (s === 'red') return 'bg-rose-500/20 text-rose-300 border-rose-400/35';
  if (s === 'violet') return 'bg-violet-500/20 text-violet-300 border-violet-400/35';
  const n = Number(s);
  if (Number.isInteger(n)) {
    return `bg-gradient-to-r ${NUMBER_STYLES[n]} text-white border-white/20`;
  }
  return 'bg-white/10 text-white border-white/20';
}

function getMultiplierForPick(pick) {
  const p = String(pick || '').toLowerCase();
  if (p === 'violet') return 4.2;
  if (p === 'green' || p === 'red') return 1.9;
  return 8.5;
}

function colorPillClass(color) {
  if (color === 'green') return 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30';
  if (color === 'red') return 'bg-rose-500/15 text-rose-300 border-rose-400/30';
  return 'bg-violet-500/15 text-violet-300 border-violet-400/30';
}

export default function ColourPredictionView({
  gameState,
  myBets,
  walletBalance,
  onBack,
  onNotify,
  soundEnabled: soundEnabledProp,
  onToggleSound,
  onOptimisticBet,
  onBetRollback,
  onBetPlaced,
}) {
  const [modalPick, setModalPick] = useState(null);
  const [amountInput, setAmountInput] = useState('50');
  const [submitting, setSubmitting] = useState(false);
  const [localSound, setLocalSound] = useState(() => soundManager.isSoundEnabled());
  const [volume, setVolumeState] = useState(() => getVolume());
  const soundEnabled = soundEnabledProp ?? localSound;
  const lastResultRoundRef = useRef(gameState.lastResult?.roundId || gameState.lastResult?.roundCode || null);

  useEffect(() => subscribeSound(setLocalSound), []);
  useEffect(() => subscribeVolume(setVolumeState), []);

  const roundDuration = gameState.roundDuration || 60;
  const lockAtSeconds = gameState.lockAtSeconds || 5;
  const secondsLeft = Math.max(0, Number(gameState.secondsLeft ?? roundDuration));
  const seconds = String(secondsLeft).padStart(2, '0');
  const isLocked =
    Boolean(gameState.locked) ||
    gameState.status !== 'open' ||
    secondsLeft <= lockAtSeconds;
  const isBettingOpen = !isLocked && gameState.dbConnected !== false;
  const progressPct = Math.max(0, Math.min(100, (secondsLeft / roundDuration) * 100));

  useEffect(() => {
    if (secondsLeft > 0 && secondsLeft <= lockAtSeconds) {
      soundManager.wheel.tick();
    }
  }, [secondsLeft, lockAtSeconds]);

  useEffect(() => {
    const id = gameState.lastResult?.roundId || gameState.lastResult?.roundCode || null;
    if (id && lastResultRoundRef.current && id !== lastResultRoundRef.current) {
      soundManager.wheel.ballDrop();
    }
    if (id) lastResultRoundRef.current = id;
  }, [gameState.lastResult]);

  function handleMuteClick() {
    if (onToggleSound) onToggleSound();
    else toggleSound();
  }

  const numericAmount = Math.round((Number(amountInput) || 0) * 100) / 100;
  const modalMultiplier = modalPick ? getMultiplierForPick(modalPick) : 0;
  const potentialPayout = useMemo(() => {
    if (!modalPick || numericAmount <= 0) return 0;
    return Math.round(numericAmount * modalMultiplier * 100) / 100;
  }, [modalPick, numericAmount, modalMultiplier]);

  function openBetModal(selection) {
    if (gameState.dbConnected === false) {
      onNotify('PostgreSQL is offline. Connect database to place bets.', 'error');
      return;
    }
    if (isLocked) {
      onNotify(`Betting locked in the final ${lockAtSeconds} seconds.`, 'error');
      return;
    }
    soundManager.ui.click();
    setModalPick(String(selection));
  }

  async function handleConfirmBet(e) {
    if (e) e.preventDefault();
    if (!modalPick) return;

    if (isLocked) {
      onNotify(`Round locked! Wait for the next 60s round.`, 'error');
      setModalPick(null);
      return;
    }
    if (!numericAmount || numericAmount <= 0) {
      onNotify('Enter a valid stake amount.', 'error');
      return;
    }
    if (numericAmount > walletBalance) {
      onNotify('Insufficient wallet balance.', 'error');
      return;
    }

    const pick = modalPick;
    const prevBalance = walletBalance;
    const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempBet = {
      id: tempId,
      selection: pick,
      stake: numericAmount,
      payout: 0,
      status: 'confirming',
      pending: true,
    };

    // Instant <16ms UX: audio, close modal, deduct balance, show bet placed immediately
    soundManager.cards.chipBet();
    setModalPick(null);
    if (onOptimisticBet) {
      onOptimisticBet({ tempBet, stake: numericAmount });
    }
    setSubmitting(true);

    try {
      const data = await colourApi.placeBet({
        roundId: gameState.roundId,
        selection: pick,
        stake: numericAmount,
      });
      onBetPlaced(data, tempId);
      onNotify(
        `Bet ${formatMoney(numericAmount)} on ${String(pick).toUpperCase()}`,
        'success'
      );
    } catch (err) {
      if (onBetRollback) {
        onBetRollback({ tempId, prevBalance });
      }
      onNotify(err.message || 'Could not place bet', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const history = gameState.history || [];

  return (
    <div className="animate-fade-in-up space-y-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-400/35 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Lobby
        </button>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1">
            <button
              type="button"
              onClick={handleMuteClick}
              title={soundEnabled ? 'Mute sound effects' : 'Unmute sound effects'}
              aria-label={soundEnabled ? 'Mute sound effects' : 'Unmute sound effects'}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-full transition active:scale-95 ${
                soundEnabled ? 'text-emerald-300 hover:bg-emerald-500/20' : 'text-slate-400 hover:text-white'
              }`}
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={soundEnabled ? volume : 0}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                if (v > 0 && !soundEnabled) handleMuteClick();
              }}
              aria-label="Master sound volume"
              className="hidden h-1 w-14 cursor-pointer appearance-none rounded-lg bg-white/15 accent-emerald-400 sm:block"
            />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            60s LIVE
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-slate-300">
            <Users className="h-3.5 w-3.5 text-emerald-400" />
            {gameState.onlinePlayers || 128}
          </span>
        </div>
      </div>

      {gameState.dbConnected === false && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            PostgreSQL is not connected. Update <code className="font-mono">server/.env</code> and
            run <code className="font-mono">schema.sql</code> to enable live betting.
          </span>
        </div>
      )}

      {/* Round ID + Live Countdown Timer Card */}
      <section className="glass-card relative overflow-hidden rounded-3xl border-emerald-500/25 p-4 sm:p-5">
        <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-emerald-500/15 blur-3xl" />

        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
              Colour Prediction • Round ID
            </div>
            <div className="mt-1 truncate font-mono text-lg font-extrabold text-white sm:text-xl">
              #{gameState.roundCode || '—'}
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-xs font-semibold">
              {isLocked ? (
                <span className="inline-flex items-center gap-1 text-rose-300">
                  <Lock className="h-3.5 w-3.5" />
                  Betting locked (drawing result...)
                </span>
              ) : (
                <span className="text-emerald-300">Betting open — tap a pick</span>
              )}
            </div>
          </div>

          <div
            className={`flex min-w-[96px] flex-col items-center justify-center rounded-2xl border px-3 py-2.5 ${
              isLocked
                ? 'border-rose-400/45 bg-rose-500/15 text-rose-300'
                : secondsLeft <= 12
                  ? 'border-amber-400/45 bg-amber-500/10 text-amber-300'
                  : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-90">
              {isLocked ? <Lock className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
              {isLocked ? 'Locked' : 'Timer'}
            </div>
            <div className="font-mono text-2xl font-extrabold leading-tight sm:text-3xl">
              00:{seconds}
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className={`h-full rounded-full transition-all duration-700 ${
              isLocked
                ? 'bg-gradient-to-r from-rose-500 to-amber-400'
                : secondsLeft <= 12
                  ? 'bg-gradient-to-r from-amber-500 to-yellow-300'
                  : 'bg-gradient-to-r from-emerald-500 to-teal-300 shadow-[0_0_12px_rgba(16,185,129,0.7)]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Latest Winning Result Spotlight */}
        {gameState.lastResult && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0B0E14]/70 p-3">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br font-mono text-base font-extrabold text-white ring-2 ${
                  NUMBER_STYLES[gameState.lastResult.number]
                }`}
              >
                {gameState.lastResult.number}
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Last Result • #{gameState.lastResult.roundCode}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  {(gameState.lastResult.colors || []).map((c) => (
                    <span
                      key={c}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase ${colorPillClass(c)}`}
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="font-mono text-[11px] text-slate-400">
              Live Bal: <span className="font-bold text-emerald-300">{formatMoney(walletBalance)}</span>
            </div>
          </div>
        )}
      </section>

      {/* Betting Board (Locks visually in final 5 seconds) */}
      <section className="glass-card relative space-y-4 overflow-hidden rounded-3xl p-4 sm:p-5">
        {isLocked && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#0B0E14]/60 backdrop-blur-[2px]">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-rose-400/45 bg-rose-950/90 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-rose-200 shadow-2xl">
              <Lock className="h-4 w-4" />
              Betting Locked • {secondsLeft}s
            </div>
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Choose Colour
            </span>
            <span className="text-[11px] text-slate-400">0 = R+V • 5 = G+V</span>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={!isBettingOpen}
              onClick={() => openBetModal('green')}
              className="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/25 to-emerald-600/15 px-2 py-4 text-emerald-200 ring-1 ring-emerald-400/40 transition hover:bg-emerald-500 hover:text-[#06120D] active:scale-95 disabled:opacity-50"
            >
              <span className="text-sm font-extrabold sm:text-base">Green</span>
              <span className="mt-0.5 font-mono text-xs font-bold opacity-90">1.9×</span>
              <span className="mt-0.5 text-[9px] opacity-75">1, 3, 5, 7, 9</span>
            </button>

            <button
              type="button"
              disabled={!isBettingOpen}
              onClick={() => openBetModal('violet')}
              className="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/25 to-purple-600/15 px-2 py-4 text-violet-200 ring-1 ring-violet-400/40 transition hover:bg-violet-500 hover:text-white active:scale-95 disabled:opacity-50"
            >
              <span className="text-sm font-extrabold sm:text-base">Violet</span>
              <span className="mt-0.5 font-mono text-xs font-bold opacity-90">4.2×</span>
              <span className="mt-0.5 text-[9px] opacity-75">0, 5</span>
            </button>

            <button
              type="button"
              disabled={!isBettingOpen}
              onClick={() => openBetModal('red')}
              className="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500/25 to-red-600/15 px-2 py-4 text-rose-200 ring-1 ring-rose-400/40 transition hover:bg-rose-500 hover:text-white active:scale-95 disabled:opacity-50"
            >
              <span className="text-sm font-extrabold sm:text-base">Red</span>
              <span className="mt-0.5 font-mono text-xs font-bold opacity-90">1.9×</span>
              <span className="mt-0.5 text-[9px] opacity-75">0, 2, 4, 6, 8</span>
            </button>
          </div>
        </div>

        {/* 0-9 Number Grid */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Choose Number (0–9)
            </span>
            <span className="font-mono text-[11px] font-bold text-emerald-300">8.5× Payout</span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 10 }, (_, num) => (
              <button
                key={num}
                type="button"
                disabled={!isBettingOpen}
                onClick={() => openBetModal(num)}
                className={`flex h-12 flex-col items-center justify-center rounded-xl bg-gradient-to-br font-mono text-sm font-extrabold text-white ring-1 transition hover:scale-105 hover:ring-white active:scale-95 disabled:opacity-50 ${
                  NUMBER_STYLES[num]
                }`}
              >
                <span>{num}</span>
                <span className="text-[9px] font-semibold opacity-85">9×</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Active Round Bets */}
      <section className="glass-card rounded-2xl p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Your Bets This Round
          </h4>
          <span className="font-mono text-[11px] text-emerald-300">{myBets.length} placed</span>
        </div>

        {myBets.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-3.5 text-xs text-slate-400">
            <AlertCircle className="h-4 w-4 shrink-0 text-slate-500" />
            Tap Green, Violet, Red, or a number to place a bet.
          </div>
        ) : (
          <div className="space-y-2">
            {myBets.map((bet) => (
              <div
                key={bet.id}
                className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`rounded-lg border px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${selectionBadgeClass(
                      bet.selection
                    )}`}
                  >
                    {bet.selection}
                  </span>
                  <span className="text-xs capitalize text-slate-400">{bet.status}</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-xs font-bold text-white">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  {formatMoney(bet.stake)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent 20 Rounds History Table */}
      <section className="glass-card overflow-hidden rounded-3xl p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-bold text-white">
            <History className="h-4 w-4 text-emerald-400" />
            Recent 20 Rounds
          </div>
          <span className="font-mono text-[11px] text-slate-400">{history.length} / 20</span>
        </div>

        {history.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            Settled round history will appear here once rounds complete.
          </p>
        ) : (
          <>
            {/* Quick ball strip */}
            <div className="no-scrollbar mb-3 flex items-center gap-2 overflow-x-auto pb-1">
              {history.map((entry, idx) => (
                <div
                  key={entry.roundId || idx}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-mono text-xs font-extrabold text-white ring-1 ${
                    NUMBER_STYLES[entry.number]
                  }`}
                >
                  {entry.number}
                </div>
              ))}
            </div>

            {/* Structured Table */}
            <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
              <table className="w-full min-w-[320px] text-left text-xs">
                <thead className="bg-white/[0.04] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Round</th>
                    <th className="px-3 py-2.5 text-center">Number</th>
                    <th className="px-3 py-2.5">Colour</th>
                    <th className="px-3 py-2.5 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {history.slice(0, 20).map((entry, idx) => (
                    <tr
                      key={entry.roundId || `${entry.roundCode}-${idx}`}
                      className="transition hover:bg-white/[0.025]"
                    >
                      <td className="px-3 py-2.5 font-mono text-[11px] font-semibold text-slate-200">
                        #{entry.roundCode || String(entry.roundId).slice(-6)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br font-mono text-[11px] font-extrabold text-white ring-1 ${
                            NUMBER_STYLES[entry.number]
                          }`}
                        >
                          {entry.number}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          {(entry.colors || []).map((c) => (
                            <span
                              key={c}
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold capitalize ${colorPillClass(c)}`}
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[11px] text-slate-400">
                        {entry.timestamp
                          ? new Date(entry.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Bet Amount Modal (Portal above BottomNav / stacking context on mobile) */}
      {modalPick !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-md sm:items-center sm:p-4"
            onClick={() => !submitting && setModalPick(null)}
          >
            <form
              onSubmit={handleConfirmBet}
              onClick={(e) => e.stopPropagation()}
              className="glass-card modal-bounce-in max-h-[88dvh] w-full max-w-sm overflow-y-auto rounded-3xl border-[#FF2E4D]/45 bg-[#150F11]/98 p-5 shadow-crimson-lg"
            >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Round #{gameState.roundCode}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span className="text-lg font-extrabold text-white">Place Bet on</span>
                  <span
                    className={`rounded-lg border px-2 py-0.5 font-mono text-xs font-extrabold uppercase ${selectionBadgeClass(
                      modalPick
                    )}`}
                  >
                    {modalPick}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalPick(null)}
                className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
                aria-label="Close bet modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5 text-xs">
              <span className="text-slate-400">Multiplier</span>
              <span className="font-mono font-bold text-emerald-300">{modalMultiplier}×</span>
            </div>

            {/* Preset Stake Chips */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">Select Stake</span>
                <span className="font-mono text-[11px] text-slate-400">
                  Bal: <span className="text-emerald-300">{formatMoney(walletBalance)}</span>
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {PRESET_STAKES.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setAmountInput(String(amt))}
                    className={`rounded-xl py-2 font-mono text-xs font-bold transition ${
                      numericAmount === amt
                        ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                        : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {amt}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Amount Input */}
            <div className="mt-3">
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Custom Amount
              </label>
              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0B0E14]/90 px-3 py-2.5 focus-within:border-emerald-400/60">
                <Coins className="h-4 w-4 shrink-0 text-emerald-400" />
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full bg-transparent font-mono text-sm font-bold text-white outline-none placeholder:text-slate-600"
                  placeholder="Enter custom stake"
                />
                <button
                  type="button"
                  onClick={() => setAmountInput(String(walletBalance))}
                  className="rounded-lg bg-white/[0.08] px-2 py-1 text-[10px] font-bold uppercase text-emerald-300 transition hover:bg-emerald-500/20"
                >
                  Max
                </button>
              </div>
            </div>

            {/* Payout Summary */}
            <div className="mt-4 flex items-center justify-between rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3.5 py-2.5 text-xs">
              <span className="text-slate-300">Potential Payout</span>
              <span className="font-mono text-sm font-extrabold text-emerald-300">
                {formatMoney(potentialPayout)}
              </span>
            </div>

            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalPick(null)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-3 text-xs font-bold text-slate-200 transition hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || isLocked || numericAmount <= 0}
                className="btn-crimson inline-flex flex-[1.5] items-center justify-center gap-1.5 rounded-xl py-3 text-xs font-extrabold disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Confirm {formatMoney(numericAmount)}
              </button>
            </div>
          </form>
        </div>,
          document.body
        )}
    </div>
  );
}
