import React, { useCallback, useEffect, useState } from 'react';
import { Crown, Loader2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { prependHistory, roundCoins, sleep } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import PlayingCard from './PlayingCard';

export default function TeenPattiGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [dealing, setDealing] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('teen_patti', 12);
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
    if (!amount || amount <= 0) {
      onNotify('Enter a valid stake.', 'error');
      return;
    }
    if (amount > balance) {
      onNotify('Insufficient wallet balance.', 'error');
      return;
    }

    const prevBalance = balance;
    soundManager.cards.chipBet();
    soundManager.cards.cardDeal();
    onBalanceChange(roundCoins(balance - amount));
    setDealing(true);
    try {
      const [res] = await Promise.all([
        playApi.teenPatti({ stake: amount }),
        sleep(220),
      ]);
      soundManager.cards.cardFlip();
      setLastOutcome(res.outcome);
      onBalanceChange(res.balance);
      setHistory((prev) => prependHistory(prev, res.bet));

      if (res.outcome.winner === 'player') {
        soundManager.cards.winPot();
        onNotify(
          `You win with ${res.outcome.playerRank}! +${formatMoney(res.outcome.payout)}`,
          'success'
        );
      } else if (res.outcome.winner === 'tie') {
        soundManager.ui.coin();
        onNotify('Tie! Stake refunded.', 'info');
      } else {
        soundManager.ui.lose();
        onNotify(`Dealer wins with ${res.outcome.dealerRank}.`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setDealing(false);
    }
  }

  const winner = lastOutcome?.winner;

  return (
    <GameShell
      title="Teen Patti"
      subtitle="3-card Player vs Dealer showdown • 1.85× win • Tie refunds stake"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
            <span className="font-bold text-white">{item.result_data?.playerRank || '—'}</span>
            <span className="text-[11px] text-slate-400">
              vs {item.result_data?.dealerRank || '—'}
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
      <section className="glass-card space-y-5 rounded-3xl border-emerald-500/20 p-5 sm:p-6">
        <div className="space-y-4 rounded-2xl border border-white/[0.07] bg-gradient-to-br from-amber-500/10 via-[#0B0E14] to-rose-500/10 p-4">
          {/* Dealer Hand */}
          <div className="flex flex-col items-center">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-300">
              <span>Dealer</span>
              {lastOutcome && !dealing && (
                <span className="rounded-md bg-white/[0.08] px-2 py-0.5 text-[10px] text-white">
                  {lastOutcome.dealerRank}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {[0, 1, 2].map((i) => (
                <PlayingCard
                  key={i}
                  size="md"
                  faceDown={dealing || !lastOutcome}
                  card={lastOutcome?.dealerCards?.[i]}
                  highlight={
                    !lastOutcome || dealing
                      ? 'none'
                      : winner === 'dealer'
                        ? 'win'
                        : winner === 'player'
                          ? 'lose'
                          : 'none'
                  }
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center">
            <span className="rounded-full border border-white/15 bg-white/[0.05] px-4 py-1 font-mono text-xs font-extrabold text-emerald-300">
              {lastOutcome && !dealing
                ? winner === 'player'
                  ? `YOU WIN +${formatMoney(lastOutcome.payout)}`
                  : winner === 'tie'
                    ? 'TIE — REFUNDED'
                    : 'DEALER WINS'
                : 'VS'}
            </span>
          </div>

          {/* Player Hand */}
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2">
              {[0, 1, 2].map((i) => (
                <PlayingCard
                  key={i}
                  size="md"
                  faceDown={dealing || !lastOutcome}
                  card={lastOutcome?.playerCards?.[i]}
                  highlight={
                    !lastOutcome || dealing
                      ? 'none'
                      : winner === 'player'
                        ? 'win'
                        : winner === 'dealer'
                          ? 'lose'
                          : 'none'
                  }
                />
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
              <span>Player (You)</span>
              {lastOutcome && !dealing && (
                <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-200">
                  {lastOutcome.playerRank}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Ranking Legend */}
        <div className="flex flex-wrap justify-center gap-1.5 text-[10px] text-slate-400">
          {['Trail', 'Pure Seq', 'Sequence', 'Color', 'Pair', 'High Card'].map((rank, i) => (
            <span
              key={rank}
              className="rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-0.5 font-medium"
            >
              {6 - i}. {rank}
            </span>
          ))}
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={dealing} />

        <button
          type="button"
          disabled={dealing}
          onClick={handleDeal}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {dealing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4" />}
          {dealing
            ? 'Dealing 3 Cards...'
            : `Deal Cards • Win ${formatMoney((Number(stake) || 0) * 2)}`}
        </button>
      </section>
    </GameShell>
  );
}
