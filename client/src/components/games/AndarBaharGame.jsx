import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Spade } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import PlayingCard from './PlayingCard';
import LiveRoundBanner, { useLiveTable } from './LiveRoundBanner';

export default function AndarBaharGame({
  balance,
  socketRef,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [selection, setSelection] = useState('andar');
  const [stake, setStake] = useState('50');
  const [dealing, setDealing] = useState(false);
  const [jokerCard, setJokerCard] = useState(null);
  const [visibleCards, setVisibleCards] = useState([]);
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

  const live = useLiveTable('andar_bahar', {
    socketRef,
    onBalanceChange,
    onNotify,
    onResult: (payload) => {
      const rd = payload?.resultData || {};
      if (rd.jokerCard) {
        clearRevealTimer();
        // Flip Joker first, then reveal Andar/Bahar sequence ~280ms later
        setJokerCard(rd.jokerCard);
        setVisibleCards([]);
        setLastOutcome(null);
        soundManager.cards.cardFlip();
        revealTimerRef.current = setTimeout(() => {
          setVisibleCards(rd.sequence || []);
          setLastOutcome({
            jokerCard: rd.jokerCard,
            winner: rd.winner,
            cardsDealt: rd.cardsDealt || (rd.sequence || []).length,
            sequence: rd.sequence || [],
            won: false,
            payout: 0,
          });
          soundManager.cards.cardDeal();
          loadHistory();
          revealTimerRef.current = null;
        }, 280);
      }
    },
  });

  // Strict lifecycle reset on BETTING / LOCKED / PAUSED (never leak old cards into new round)
  useEffect(() => {
    if (!live.timerEnabled) return;
    if (live.status === 'BETTING' || live.status === 'LOCKED' || live.status === 'PAUSED') {
      clearRevealTimer();
      setJokerCard(null);
      setVisibleCards([]);
      setLastOutcome(null);
    } else if (live.status === 'RESULT' && !jokerCard) {
      const rd = live.state?.lastResult?.resultData;
      if (rd?.jokerCard) {
        setJokerCard(rd.jokerCard);
        setVisibleCards(rd.sequence || []);
        setLastOutcome({
          jokerCard: rd.jokerCard,
          winner: rd.winner,
          cardsDealt: rd.cardsDealt || (rd.sequence || []).length,
          sequence: rd.sequence || [],
          won: false,
          payout: 0,
        });
      }
    }
  }, [live.timerEnabled, live.status, live.state?.roundId, live.state?.lastResult, jokerCard, clearRevealTimer]);

  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const data = await playApi.getHistory('andar_bahar', 12);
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
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setDealing(true);
    setLastOutcome(null);
    setVisibleCards([]);

    try {
      const data = await playApi.andarBahar({ selection, stake: amount });
      const seq = data.outcome.sequence || [];
      setJokerCard(data.outcome.jokerCard);
      soundManager.cards.cardFlip();

      // Animate dealing cards one by one (snappy cap so long sequences stay crisp)
      const stepMs = seq.length > 14 ? 45 : seq.length > 8 ? 75 : 110;
      let idx = 0;

      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        idx += 1;
        setVisibleCards(seq.slice(0, idx));
        soundManager.cards.cardDeal();
        if (idx >= seq.length) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          setLastOutcome(data.outcome);
          onBalanceChange(data.balance);
          setHistory((prev) => prependHistory(prev, data.bet));
          setDealing(false);

          if (data.outcome.won) {
            soundManager.cards.winPot();
            feedbackWin(false);
            onNotify(
              `Matched on ${data.outcome.winner.toUpperCase()}! Won +${formatMoney(data.outcome.payout)}`,
              'success'
            );
          } else {
            soundManager.ui.lose();
            onNotify(`Matched on ${data.outcome.winner.toUpperCase()} (${seq.length} cards).`, 'info');
          }
        }
      }, stepMs);
    } catch (err) {
      onBalanceChange(prevBalance);
      setDealing(false);
      onNotify(err.message, 'error');
    }
  }

  const andarCards = visibleCards.filter((c) => c.side === 'andar');
  const baharCards = visibleCards.filter((c) => c.side === 'bahar');
  const mult = selection === 'andar' ? 1.9 : 2;

  return (
    <GameShell
      title="Andar Bahar"
      subtitle="Match the Joker rank on Andar (1.9×) or Bahar (2×)"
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
              J: {item.result_data?.jokerCard?.code || '—'}
            </span>
            <span className="capitalize text-slate-400">
              {item.result_data?.winner} • {item.result_data?.cardsDealt || 0} cards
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
      <section className="glass-card space-y-5 rounded-3xl border-white/[0.08] p-4 sm:p-6">
        <LiveRoundBanner live={live} />
        {/* Joker Center */}
        <div className="pz-felt-emerald rounded-2xl border border-amber-300/20 p-4">
          <div className="flex flex-col items-center">
            <span className="mb-2 text-[10px] font-extrabold uppercase tracking-widest text-amber-200">
              Joker Card
            </span>
            <PlayingCard
              size="md"
              flip3d
              anticipate={live.timerEnabled && live.isLocked}
              faceDown={live.timerEnabled ? !live.isResult || !jokerCard : !jokerCard}
              card={(!live.timerEnabled || live.isResult) ? jokerCard : null}
              highlight={(!live.timerEnabled || live.isResult) && jokerCard ? 'joker' : 'none'}
            />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            {/* Andar Column */}
            <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.05] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-emerald-300">
                <span>ANDAR</span>
                <span className="font-mono">{andarCards.length}</span>
              </div>
              <div className="no-scrollbar flex min-h-[68px] items-center gap-1 overflow-x-auto">
                {andarCards.length === 0 ? (
                  <span className="text-[10px] text-slate-500">Waiting...</span>
                ) : (
                  andarCards.slice(-5).map((entry, i) => (
                    <PlayingCard
                      key={i}
                      size="sm"
                      card={entry.card}
                      highlight={entry.matched ? 'win' : 'none'}
                    />
                  ))
                )}
              </div>
            </div>

            {/* Bahar Column */}
            <div className="rounded-2xl border border-rose-500/20 bg-rose-500/[0.05] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-rose-300">
                <span>BAHAR</span>
                <span className="font-mono">{baharCards.length}</span>
              </div>
              <div className="no-scrollbar flex min-h-[68px] items-center gap-1 overflow-x-auto">
                {baharCards.length === 0 ? (
                  <span className="text-[10px] text-slate-500">Waiting...</span>
                ) : (
                  baharCards.slice(-5).map((entry, i) => (
                    <PlayingCard
                      key={i}
                      size="sm"
                      card={entry.card}
                      highlight={entry.matched ? 'win' : 'none'}
                    />
                  ))
                )}
              </div>
            </div>
          </div>

          {lastOutcome && !dealing && (
            <div className="mt-4 text-center">
              <span
                className={`inline-block rounded-xl px-4 py-1.5 text-xs font-extrabold uppercase ${
                  lastOutcome.won
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                    : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30'
                }`}
              >
                {lastOutcome.won
                  ? `${lastOutcome.winner} matched! +${formatMoney(lastOutcome.payout)}`
                  : `${lastOutcome.winner} matched in ${lastOutcome.cardsDealt} cards`}
              </span>
            </div>
          )}
        </div>

        {/* Selection */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { id: 'andar', label: 'Andar', mult: '1.9×', active: 'bg-emerald-500 text-[#06120D] ring-2 ring-emerald-200' },
            { id: 'bahar', label: 'Bahar', mult: '2×', active: 'bg-rose-500 text-white ring-2 ring-rose-200' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={dealing}
              onClick={() => setSelection(opt.id)}
              className={`rounded-2xl py-3.5 text-sm font-extrabold uppercase transition active:scale-95 ${
                selection === opt.id
                  ? opt.active
                  : 'border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
              }`}
            >
              {opt.label} • {opt.mult}
            </button>
          ))}
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={dealing} />

        <button
          type="button"
          disabled={live.timerEnabled ? !live.isBettingOpen || live.placing : dealing}
          onClick={handleDeal}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {(dealing || live.placing) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Spade className="h-4 w-4" />}
          {live.timerEnabled
            ? live.isBettingOpen
              ? `Bet ${selection.toUpperCase()} • ₹${formatMoney(Number(stake) || 0)}`
              : live.isLocked
                ? 'Betting Closed'
                : live.isResult
                  ? 'Revealing Result...'
                  : 'Table Paused'
            : dealing
              ? 'Dealing...'
              : `Deal ${selection.toUpperCase()} • Win ${formatMoney((Number(stake) || 0) * mult)}`}
        </button>
      </section>
    </GameShell>
  );
}
