import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Sparkles, Ticket } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

export default function ScratchCardsGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [buying, setBuying] = useState(false);
  const [card, setCard] = useState(null); // { tiles, multiplier, payout, won, nextBalance }
  const [scratched, setScratched] = useState([]);
  const [revealedFinal, setRevealedFinal] = useState(false);
  const [history, setHistory] = useState([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('scratch_cards', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  function finishCard(activeCard) {
    if (revealedFinal || !activeCard) return;
    setRevealedFinal(true);
    setScratched([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    onBalanceChange(activeCard.nextBalance);
    setHistory((prev) => prependHistory(prev, activeCard.bet));
    if (activeCard.won) {
      soundManager.cards.winPot();
      feedbackWin(Number(activeCard.multiplier) >= 5);
      onNotify(
        `Matched 3× ${activeCard.multiplier}×! Won +${formatMoney(activeCard.payout)}!`,
        'success'
      );
    } else {
      soundManager.arcade.gameOver();
      onNotify('No 3-of-a-kind match. Try another card!', 'info');
    }
  }

  async function handleBuyCard() {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.ui.click();
    onBalanceChange(roundCoins(balance - amount));
    setBuying(true);
    setScratched([]);
    setRevealedFinal(false);
    try {
      const res = await playApi.scratchCards({ stake: amount });
      setCard({
        tiles: res.outcome.tiles,
        multiplier: res.outcome.multiplier,
        payout: res.outcome.payout,
        won: res.outcome.won,
        nextBalance: res.balance,
        bet: res.bet,
      });
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setBuying(false);
    }
  }

  function scratchTile(index) {
    if (!card || scratched.includes(index) || revealedFinal) return;
    const next = [...scratched, index];
    setScratched(next);
    soundManager.arcade.slash();
    triggerHaptic([8]);
    if (next.length === 9) {
      finishCard(card);
    }
  }

  const isScratching = Boolean(card) && !revealedFinal;

  return (
    <GameShell
      title="Scratch Cards"
      subtitle="Match 3 identical multipliers across the 3×3 foil card • Up to 50×"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <span className="font-mono text-white">{item.result_data?.multiplier || 0}×</span>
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
      <section className="pz-arcade-glass space-y-5 rounded-3xl border border-teal-300/20 p-4 sm:p-6">
        {/* 3x3 Scratch Foil Grid */}
        <div className="mx-auto max-w-sm rounded-3xl border border-teal-400/30 bg-gradient-to-br from-teal-900/35 via-[#0F1722] to-amber-900/25 p-4">
          <div className="grid grid-cols-3 gap-2.5">
            {Array.from({ length: 9 }, (_, i) => {
              const isOpen = scratched.includes(i);
              const value = card?.tiles?.[i];
              const isWinnerTile = revealedFinal && card?.won && value === card?.multiplier;

              return (
                <button
                  key={i}
                  type="button"
                  disabled={!card || revealedFinal}
                  onClick={() => scratchTile(i)}
                  className={`flex aspect-square items-center justify-center rounded-2xl border font-mono text-lg font-extrabold transition-all active:scale-95 ${
                    isOpen && card
                      ? isWinnerTile
                        ? 'border-emerald-300 bg-emerald-500/30 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.55)]'
                        : 'border-white/15 bg-[#0B0E14]/90 text-white'
                      : card
                        ? 'border-teal-300/40 bg-gradient-to-br from-slate-400/45 via-slate-300/35 to-teal-300/30 text-slate-900/60 hover:brightness-110'
                        : 'border-white/10 bg-white/[0.04] text-slate-500'
                  }`}
                >
                  {isOpen && card ? `${value}×` : card ? '?' : '★'}
                </button>
              );
            })}
          </div>

          {revealedFinal && card && (
            <div className="mt-4 text-center">
              <span
                className={`inline-block rounded-xl px-4 py-1.5 text-xs font-extrabold uppercase ${
                  card.won
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                    : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                {card.won
                  ? `3× Match ${card.multiplier}× • Won +${formatMoney(card.payout)}`
                  : 'No Match — Try Again'}
              </span>
            </div>
          )}
        </div>

        {isScratching ? (
          <button
            type="button"
            onClick={() => finishCard(card)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-emerald-400 py-3.5 text-sm font-extrabold text-[#06120D]"
          >
            <Sparkles className="h-4 w-4" />
            Reveal All Panels ({9 - scratched.length} left)
          </button>
        ) : (
          <div className="space-y-4">
            <StakeControl value={stake} onChange={setStake} balance={balance} disabled={buying} />
            <button
              type="button"
              disabled={buying}
              onClick={handleBuyCard}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-60"
            >
              {buying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ticket className="h-4 w-4" />}
              {buying ? 'Printing Card...' : `Buy Scratch Card • ${formatMoney(Number(stake) || 0)}`}
            </button>
          </div>
        )}
      </section>
    </GameShell>
  );
}
