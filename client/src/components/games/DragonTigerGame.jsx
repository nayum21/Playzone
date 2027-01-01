import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Loader2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, getArenaCenter, HAPTICS, spawnBurst, triggerHaptic, triggerScreenShake } from '../../utils/gameMotion';
import { prependHistory, roundCoins, sleep } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import PlayingCard from './PlayingCard';
import LiveRoundBanner, { useLiveTable } from './LiveRoundBanner';

const SIDES = [
  {
    id: 'dragon',
    label: 'Dragon',
    mult: 2,
    active: 'bg-gradient-to-b from-rose-500 to-rose-600 text-white ring-2 ring-rose-300/80 shadow-lg',
  },
  {
    id: 'tie',
    label: 'Tie',
    mult: 8,
    active:
      'bg-gradient-to-b from-emerald-400 to-emerald-600 text-[#052319] ring-2 ring-emerald-200/80 shadow-lg',
  },
  {
    id: 'tiger',
    label: 'Tiger',
    mult: 2,
    active:
      'bg-gradient-to-b from-amber-300 to-amber-500 text-[#221402] ring-2 ring-amber-200/80 shadow-lg',
  },
];

export default function DragonTigerGame({
  balance,
  socketRef,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [selection, setSelection] = useState('dragon');
  const [stake, setStake] = useState('50');
  const [phase, setPhase] = useState('idle'); // 'idle' | 'dealing' | 'revealed'
  const [revealStep, setRevealStep] = useState(0); // 0=hidden, 1=dragon up, 2=both up
  const [lastOutcome, setLastOutcome] = useState(null);
  const [clashTick, setClashTick] = useState(0);
  const [history, setHistory] = useState([]);
  const revealTimerRef = useRef(null);

  const clearRevealTimer = useCallback(() => {
    if (revealTimerRef.current) {
      clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearRevealTimer(), [clearRevealTimer]);

  const startStaggeredReveal = useCallback(
    (outcomeData, { playEffects = true } = {}) => {
      clearRevealTimer();
      setLastOutcome(outcomeData);
      setPhase('revealed');
      setClashTick((n) => n + 1);
      // Step 1: flip Dragon card first
      setRevealStep(1);
      if (playEffects) soundManager.cards.cardFlip();
      // Step 2: flip Tiger card ~300ms later with clash & winner roar
      revealTimerRef.current = setTimeout(() => {
        setRevealStep(2);
        if (playEffects) {
          soundManager.cards.cardFlip();
          soundManager.cards.dtClash();
          soundManager.cards.dtRoar(outcomeData.winner);
          triggerHaptic(HAPTICS.clash);
          triggerScreenShake(3, 150);
          const c = getArenaCenter();
          spawnBurst('embers', { x: c.x, y: c.y, count: 24 });
        }
        revealTimerRef.current = null;
      }, 300);
    },
    [clearRevealTimer]
  );

  const live = useLiveTable('dragon_tiger', {
    socketRef,
    onBalanceChange,
    onNotify,
    onResult: (payload) => {
      const rd = payload?.resultData || {};
      if (rd.dragonCard && rd.tigerCard) {
        startStaggeredReveal({
          winner: rd.winner,
          dragonCard: rd.dragonCard,
          tigerCard: rd.tigerCard,
          won: false,
          payout: 0,
        });
        loadHistory();
      }
    },
  });

  // Strict phase-to-card lifecycle sync across rounds:
  // BETTING / LOCKED / PAUSED -> ALWAYS reset strictly face-down & clear highlights/banners
  useEffect(() => {
    if (!live.timerEnabled) return;
    if (live.status === 'BETTING' || live.status === 'LOCKED' || live.status === 'PAUSED') {
      clearRevealTimer();
      setRevealStep(0);
      setLastOutcome(null);
      setPhase('idle');
    } else if (live.status === 'RESULT' && !lastOutcome) {
      // Late join mid-RESULT phase: show current settled round immediately
      const rd = live.state?.lastResult?.resultData;
      if (rd?.dragonCard && rd?.tigerCard) {
        setLastOutcome({
          winner: rd.winner,
          dragonCard: rd.dragonCard,
          tigerCard: rd.tigerCard,
          won: false,
          payout: 0,
        });
        setPhase('revealed');
        setRevealStep(2);
      }
    }
  }, [live.timerEnabled, live.status, live.state?.roundId, live.state?.lastResult, lastOutcome, clearRevealTimer]);

  const isTimedLocked = live.timerEnabled && live.isLocked;
  const dealing = phase === 'dealing' || isTimedLocked;
  const activeSide = SIDES.find((s) => s.id === selection) || SIDES[0];

  const loadHistory = useCallback(async () => {
    try {
      const data = await playApi.getHistory('dragon_tiger', 12);
      setHistory(data.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleDeal() {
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
      await live.placeLiveBet({ selection, stake: amount });
      return;
    }

    const prevBalance = balance;
    soundManager.cards.chipBet();
    soundManager.cards.cardDeal();
    soundManager.cards.dtClash();
    triggerHaptic(HAPTICS.clash);
    triggerScreenShake(3.2, 160);
    {
      const c = getArenaCenter();
      spawnBurst('embers', { x: c.x, y: c.y, count: 26 });
    }
    onBalanceChange(roundCoins(balance - amount));
    setPhase('dealing');
    setClashTick((n) => n + 1);

    try {
      const [data] = await Promise.all([
        playApi.dragonTiger({ selection, stake: amount }),
        sleep(320),
      ]);
      startStaggeredReveal(data.outcome, { playEffects: true });
      onBalanceChange(data.balance);
      setHistory((prev) => prependHistory(prev, data.bet));
      if (data.outcome.won) {
        setTimeout(() => {
          soundManager.cards.winPot();
          feedbackWin(data.outcome.winner === 'tie');
        }, 310);
        onNotify(
          `${data.outcome.winner.toUpperCase()} wins! +${formatMoney(data.outcome.payout)}`,
          'success'
        );
      } else {
        setTimeout(() => soundManager.ui.lose(), 310);
        onNotify(`${data.outcome.winner.toUpperCase()} wins this deal.`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      setPhase(lastOutcome ? 'revealed' : 'idle');
      onNotify(err.message, 'error');
    }
  }

  const dragonRevealed =
    (!live.timerEnabled || live.isResult) && phase === 'revealed' && revealStep >= 1 && Boolean(lastOutcome?.dragonCard);
  const tigerRevealed =
    (!live.timerEnabled || live.isResult) && phase === 'revealed' && revealStep >= 2 && Boolean(lastOutcome?.tigerCard);
  const bothRevealed = dragonRevealed && tigerRevealed;
  const winner = bothRevealed ? lastOutcome?.winner : null;
  const isTie = winner === 'tie';
  const dragonWins = winner === 'dragon' || isTie;
  const tigerWins = winner === 'tiger' || isTie;

  const dragonMotionClass = dealing
    ? 'dt-clash-left'
    : winner === 'dragon'
      ? 'scale-[1.08] opacity-100'
      : isTie
        ? 'dt-clash-left opacity-100'
        : winner === 'tiger'
          ? 'scale-95 opacity-45'
          : 'dt-idle-left opacity-95';

  const tigerMotionClass = dealing
    ? 'dt-clash-right'
    : winner === 'tiger'
      ? 'scale-[1.08] opacity-100'
      : isTie
        ? 'dt-clash-right opacity-100'
        : winner === 'dragon'
          ? 'scale-95 opacity-45'
          : 'dt-idle-right opacity-95';

  return (
    <div className="dt-pb-safe">
      <GameShell
        title="Dragon Tiger"
        subtitle="Higher card wins — Dragon (2×), Tiger (2×), or Tie (8×)"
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
                {item.result_data?.dragonCard?.code} vs {item.result_data?.tigerCard?.code}
              </span>
              <span className="capitalize text-slate-400">
                {item.result_data?.winner} (pick: {item.selection})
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
        <section className="glass-card space-y-4 rounded-3xl border-white/[0.08] p-4 sm:space-y-5 sm:p-6">
          <LiveRoundBanner live={live} />
          {/* Animated Emerald/Obsidian Casino Felt Arena */}
          <div className="dt-felt-surface relative overflow-hidden rounded-2xl border border-amber-300/20 px-2 pb-5 pt-4 sm:px-5 sm:pb-6 sm:pt-5">
            {/* Subtle gold felt inner arch line */}
            <div className="pointer-events-none absolute inset-x-4 top-3 h-[1px] bg-gradient-to-r from-transparent via-amber-300/30 to-transparent" />
            <div className="pointer-events-none absolute inset-x-4 bottom-3 h-[1px] bg-gradient-to-r from-transparent via-emerald-400/25 to-transparent" />

            {/* Subtle left/right ambient side gradients (GPU static) */}
            <div
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2"
              style={{
                background:
                  'radial-gradient(circle at 26% 42%, rgba(225,29,72,0.22) 0%, transparent 65%)',
              }}
            />
            <div
              className="pointer-events-none absolute inset-y-0 right-0 w-1/2"
              style={{
                background:
                  'radial-gradient(circle at 74% 42%, rgba(245,158,11,0.22) 0%, transparent 65%)',
              }}
            />

            {/* Golden flash burst on Tie */}
            {isTie && (
              <div
                key={`tie-${clashTick}`}
                className="dt-tie-flash pointer-events-none absolute left-1/2 top-1/2 z-20 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, rgba(251,191,36,0.55) 0%, rgba(245,158,11,0.18) 45%, transparent 72%)',
                }}
              />
            )}

            {/* Main Duel Stage: Dragon | VS | Tiger */}
            <div className="relative z-10 grid grid-cols-[1fr_auto_1fr] items-end gap-1 sm:gap-4">
              {/* LEFT: DRAGON */}
              <div
                className={`relative flex flex-col items-center transition-all duration-300 ease-out ${
                  dragonWins ? 'z-10' : ''
                }`}
              >
                <div
                  key={`dragon-${clashTick}-${dealing ? 'd' : winner || 'i'}`}
                  className={`relative -mb-8 flex h-28 w-28 items-center justify-center transition-transform duration-300 ease-out sm:-mb-10 sm:h-36 sm:w-36 ${dragonMotionClass}`}
                >
                  {dragonWins && (
                    <div
                      className="pointer-events-none absolute inset-1 rounded-full"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(244,63,94,0.48) 0%, rgba(251,191,36,0.16) 50%, transparent 75%)',
                      }}
                    />
                  )}
                  <img
                    src="/images/games/dragon-tiger-dragon.webp"
                    alt="Crimson Dragon"
                    decoding="async"
                    className="dt-char-mask h-full w-full select-none object-contain mix-blend-lighten"
                    draggable={false}
                  />
                </div>

                <span
                  className={`relative z-10 mb-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider sm:text-[11px] ${
                    dragonWins
                      ? 'border-rose-300/70 bg-rose-500/35 text-rose-100'
                      : 'border-rose-400/30 bg-[#0D1017]/80 text-rose-300'
                  }`}
                >
                  Dragon
                </span>

                <div
                  className={`relative z-10 rounded-2xl transition-transform duration-300 ease-out ${
                    dragonWins ? 'scale-[1.04]' : winner === 'tiger' ? 'opacity-60' : ''
                  }`}
                >
                  <PlayingCard
                    size="lg"
                    flip3d
                    anticipate={isTimedLocked}
                    faceDown={!dragonRevealed}
                    card={dragonRevealed ? lastOutcome?.dragonCard : null}
                    highlight={
                      !bothRevealed
                        ? 'none'
                        : dragonWins
                          ? 'win'
                          : 'lose'
                    }
                  />
                </div>
              </div>

              {/* CENTER: VS EMBLEM */}
              <div className="relative z-20 flex flex-col items-center justify-center self-center pb-2">
                <div className="h-8 w-[1px] bg-gradient-to-b from-transparent to-amber-300/45 sm:h-10" />
                <div
                  className={`my-1.5 flex h-11 w-11 items-center justify-center rounded-full border-2 font-mono text-xs font-black tracking-tight shadow-xl transition-transform duration-300 sm:h-12 sm:w-12 sm:text-sm ${
                    isTie
                      ? 'scale-110 border-amber-200 bg-gradient-to-br from-amber-300 to-amber-500 text-[#221402]'
                      : dealing
                        ? 'scale-110 border-amber-300 bg-[#1B1206] text-amber-200'
                        : 'border-amber-300/55 bg-[#0A1312] text-amber-200'
                  }`}
                >
                  VS
                </div>
                <div className="h-8 w-[1px] bg-gradient-to-t from-transparent to-amber-300/45 sm:h-10" />
              </div>

              {/* RIGHT: TIGER */}
              <div
                className={`relative flex flex-col items-center transition-all duration-300 ease-out ${
                  tigerWins ? 'z-10' : ''
                }`}
              >
                <div
                  key={`tiger-${clashTick}-${dealing ? 'd' : winner || 'i'}`}
                  className={`relative -mb-8 flex h-28 w-28 items-center justify-center transition-transform duration-300 ease-out sm:-mb-10 sm:h-36 sm:w-36 ${tigerMotionClass}`}
                >
                  {tigerWins && (
                    <div
                      className="pointer-events-none absolute inset-1 rounded-full"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(245,158,11,0.5) 0%, rgba(251,191,36,0.16) 50%, transparent 75%)',
                      }}
                    />
                  )}
                  <img
                    src="/images/games/dragon-tiger-tiger.webp"
                    alt="Bengal Tiger"
                    decoding="async"
                    className="dt-char-mask h-full w-full select-none object-contain mix-blend-lighten"
                    draggable={false}
                  />
                </div>

                <span
                  className={`relative z-10 mb-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider sm:text-[11px] ${
                    tigerWins
                      ? 'border-amber-200/75 bg-amber-500/35 text-amber-100'
                      : 'border-amber-400/30 bg-[#0D1017]/80 text-amber-300'
                  }`}
                >
                  Tiger
                </span>

                <div
                  className={`relative z-10 rounded-2xl transition-transform duration-300 ease-out ${
                    tigerWins ? 'scale-[1.04]' : winner === 'dragon' ? 'opacity-60' : ''
                  }`}
                >
                  <PlayingCard
                    size="lg"
                    flip3d
                    anticipate={isTimedLocked}
                    faceDown={!tigerRevealed}
                    card={tigerRevealed ? lastOutcome?.tigerCard : null}
                    highlight={
                      !bothRevealed
                        ? 'none'
                        : tigerWins
                          ? 'win'
                          : 'lose'
                    }
                  />
                </div>
              </div>
            </div>

            {/* Result Banner */}
            <div className="relative z-10 mt-4 flex min-h-[28px] items-center justify-center">
              {isTimedLocked ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-[#0D1017]/90 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-rose-200">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Betting Closed — Revealing Soon
                </span>
              ) : dealing ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-[#0D1017]/85 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Clash in progress...
                </span>
              ) : bothRevealed && lastOutcome ? (
                <span
                  className={`rounded-xl px-4 py-1 text-xs font-extrabold uppercase ${
                    lastOutcome.won
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                      : isTie
                        ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/40'
                        : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30'
                  }`}
                >
                  {lastOutcome.won
                    ? `${winner} wins • +${formatMoney(lastOutcome.payout)}`
                    : `${winner} wins • Better luck next deal`}
                </span>
              ) : (
                <span className="text-[11px] font-medium text-emerald-200/65">
                  {live.timerEnabled ? 'Place your bet before timer locks' : 'Pick Dragon, Tie, or Tiger to begin'}
                </span>
              )}
            </div>
          </div>

          {/* Side Buttons */}
          <div className="grid grid-cols-3 gap-2.5">
            {SIDES.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={dealing}
                onClick={() => {
                  soundManager.ui.click();
                  setSelection(s.id);
                }}
                className={`flex flex-col items-center justify-center rounded-2xl py-3 transition active:scale-95 ${
                  selection === s.id
                    ? s.active
                    : 'border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
                }`}
              >
                <span className="text-sm font-extrabold">{s.label}</span>
                <span className="tabular-nums mt-0.5 font-mono text-xs font-bold opacity-90">
                  {s.mult}×
                </span>
              </button>
            ))}
          </div>

          <StakeControl value={stake} onChange={setStake} balance={balance} disabled={dealing} />

          <button
            type="button"
            disabled={live.timerEnabled ? !live.isBettingOpen || live.placing : dealing}
            onClick={handleDeal}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
          >
            {(dealing || live.placing) ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Flame className="h-4 w-4" />
            )}
            {live.timerEnabled
              ? live.isBettingOpen
                ? `Place Bet ${activeSide.label.toUpperCase()} • ₹${formatMoney(Number(stake) || 0)}`
                : live.isLocked
                  ? 'Betting Closed'
                  : live.isResult
                    ? 'Revealing Result...'
                    : 'Table Paused'
              : dealing
                ? 'Dealing Cards...'
                : `Deal ${activeSide.label.toUpperCase()} • Win ${formatMoney((Number(stake) || 0) * activeSide.mult)}`}
          </button>
        </section>
      </GameShell>
    </div>
  );
}
