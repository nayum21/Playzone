import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Layers, Loader2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins, sleep } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import PlayingCard from './PlayingCard';
import LiveRoundBanner, { useLiveTable } from './LiveRoundBanner';

const SIDES = [
  { id: 'player', label: 'Player', mult: 2, active: 'bg-sky-500 text-white ring-2 ring-sky-200' },
  { id: 'tie', label: 'Tie', mult: 9, active: 'bg-emerald-500 text-[#06120D] ring-2 ring-emerald-200' },
  { id: 'banker', label: 'Banker', mult: 1.95, active: 'bg-rose-500 text-white ring-2 ring-rose-200' },
];

export default function BaccaratGame({
  balance,
  socketRef,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [selection, setSelection] = useState('player');
  const [stake, setStake] = useState('50');
  const [dealing, setDealing] = useState(false);
  const [revealStep, setRevealStep] = useState(0); // 0=hidden, 1=player up, 2=both up
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);
  const revealTimerRef = useRef(null);

  const clearRevealTimer = useCallback(() => {
    if (revealTimerRef.current) {
      clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearRevealTimer(), [clearRevealTimer]);

  const live = useLiveTable('baccarat', {
    socketRef,
    onBalanceChange,
    onNotify,
    onResult: (payload) => {
      const rd = payload?.resultData || {};
      if (rd.playerCards && rd.bankerCards) {
        clearRevealTimer();
        setLastOutcome({ ...rd, won: false, payout: 0 });
        setRevealStep(1);
        soundManager.cards.cardFlip();
        revealTimerRef.current = setTimeout(() => {
          setRevealStep(2);
          soundManager.cards.cardFlip();
          loadHistory();
          revealTimerRef.current = null;
        }, 300);
      }
    },
  });

  // Strict phase-to-card lifecycle reset on BETTING / LOCKED / PAUSED
  useEffect(() => {
    if (!live.timerEnabled) return;
    if (live.status === 'BETTING' || live.status === 'LOCKED' || live.status === 'PAUSED') {
      clearRevealTimer();
      setRevealStep(0);
      setLastOutcome(null);
    } else if (live.status === 'RESULT' && !lastOutcome) {
      const rd = live.state?.lastResult?.resultData;
      if (rd?.playerCards && rd?.bankerCards) {
        setLastOutcome({ ...rd, won: false, payout: 0 });
        setRevealStep(2);
      }
    }
  }, [live.timerEnabled, live.status, live.state?.roundId, live.state?.lastResult, lastOutcome, clearRevealTimer]);

  const activeSide = SIDES.find((s) => s.id === selection) || SIDES[0];

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('baccarat', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleDeal() {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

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
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setDealing(true);
    try {
      const [res] = await Promise.all([
        playApi.baccarat({ selection, stake: amount }),
        sleep(260),
      ]);
      soundManager.cards.cardFlip();
      setLastOutcome(res.outcome);
      setRevealStep(2);
      onBalanceChange(res.balance);
      setHistory((prev) => prependHistory(prev, res.bet));

      if (res.outcome.won) {
        soundManager.cards.winPot();
        feedbackWin(res.outcome.winner === 'tie');
        onNotify(`${res.outcome.winner.toUpperCase()} wins! +${formatMoney(res.outcome.payout)}`, 'success');
      } else if (res.outcome.status === 'refunded') {
        soundManager.ui.coin();
        onNotify('Tie — Player/Banker stake refunded.', 'info');
      } else {
        soundManager.ui.lose();
        onNotify(`${res.outcome.winner.toUpperCase()} wins (${res.outcome.playerTotal} vs ${res.outcome.bankerTotal}).`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setDealing(false);
    }
  }

  return (
    <GameShell
      title="Baccarat"
      subtitle="Punto Banco 2–3 card rules • Player 2× • Banker 1.95× • Tie 9×"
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
              P:{item.result_data?.playerTotal ?? 0} vs B:{item.result_data?.bankerTotal ?? 0}
            </span>
            <span className="capitalize text-slate-400">
              {item.result_data?.winner} (pick: {item.selection})
            </span>
          </div>
          <span
            className={`font-mono font-bold ${
              item.status === 'won'
                ? 'text-emerald-300'
                : item.status === 'refunded'
                  ? 'text-sky-300'
                  : 'text-rose-300'
            }`}
          >
            {item.status === 'won'
              ? `+${formatMoney(item.payout)}`
              : item.status === 'refunded'
                ? 'Push'
                : `-${formatMoney(item.stake)}`}
          </span>
        </div>
      )}
    >
      <section className="glass-card space-y-5 rounded-3xl border-white/[0.08] p-4 sm:p-6">
        <LiveRoundBanner live={live} />
        <div className="pz-felt-royal grid grid-cols-1 gap-4 rounded-2xl border border-amber-300/20 p-4 sm:grid-cols-2">
          {/* Player */}
          <div className="flex flex-col items-center">
            <div className="mb-2 flex items-center gap-2 text-xs font-extrabold uppercase text-sky-300">
              <span>Player</span>
              {lastOutcome && !dealing && revealStep >= 1 && (!live.timerEnabled || live.isResult) && (
                <span className="rounded bg-sky-500/20 px-2 py-0.5 font-mono text-white">
                  {lastOutcome.playerTotal}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {(!lastOutcome || dealing || (live.timerEnabled && !live.isResult) || revealStep < 1
                ? [null, null]
                : lastOutcome.playerCards
              ).map((c, i) => (
                <PlayingCard
                  key={i}
                  size="md"
                  flip3d
                  anticipate={live.timerEnabled && live.isLocked}
                  faceDown={dealing || !c}
                  card={c}
                  highlight={
                    !lastOutcome || dealing || revealStep < 2
                      ? 'none'
                      : lastOutcome.winner === 'player'
                        ? 'win'
                        : 'none'
                  }
                />
              ))}
            </div>
          </div>

          {/* Banker */}
          <div className="flex flex-col items-center">
            <div className="mb-2 flex items-center gap-2 text-xs font-extrabold uppercase text-rose-300">
              <span>Banker</span>
              {lastOutcome && !dealing && revealStep >= 2 && (!live.timerEnabled || live.isResult) && (
                <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-white">
                  {lastOutcome.bankerTotal}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {(!lastOutcome || dealing || (live.timerEnabled && !live.isResult) || revealStep < 2
                ? [null, null]
                : lastOutcome.bankerCards
              ).map((c, i) => (
                <PlayingCard
                  key={i}
                  size="md"
                  flip3d
                  anticipate={live.timerEnabled && live.isLocked}
                  faceDown={dealing || !c}
                  card={c}
                  highlight={
                    !lastOutcome || dealing || revealStep < 2
                      ? 'none'
                      : lastOutcome.winner === 'banker'
                        ? 'win'
                        : 'none'
                  }
                />
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {SIDES.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={dealing}
              onClick={() => setSelection(s.id)}
              className={`flex flex-col items-center justify-center rounded-2xl py-3.5 transition active:scale-95 ${
                selection === s.id
                  ? s.active
                  : 'border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
              }`}
            >
              <span className="text-sm font-extrabold">{s.label}</span>
              <span className="mt-0.5 font-mono text-xs font-bold opacity-90">{s.mult}×</span>
            </button>
          ))}
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={dealing} />

        <button
          type="button"
          disabled={live.timerEnabled ? !live.isBettingOpen || live.placing : dealing}
          onClick={handleDeal}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-60"
        >
          {(dealing || live.placing) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
          {live.timerEnabled
            ? live.isBettingOpen
              ? `Bet ${activeSide.label.toUpperCase()} • ₹${formatMoney(Number(stake) || 0)}`
              : live.isLocked
                ? 'Betting Closed'
                : live.isResult
                  ? 'Revealing Result...'
                  : 'Table Paused'
            : dealing
              ? 'Dealing...'
              : `Bet ${activeSide.label.toUpperCase()} • Win ${formatMoney((Number(stake) || 0) * activeSide.mult)}`}
        </button>
      </section>
    </GameShell>
  );
}
