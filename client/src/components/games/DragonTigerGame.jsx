import React, { useCallback, useEffect, useState } from 'react';
import { Flame, Loader2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { prependHistory, roundCoins, sleep } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import PlayingCard from './PlayingCard';

const SIDES = [
  { id: 'dragon', label: 'Dragon', mult: 2, active: 'bg-rose-500 text-white ring-2 ring-rose-200' },
  { id: 'tie', label: 'Tie', mult: 8, active: 'bg-emerald-500 text-[#06120D] ring-2 ring-emerald-200' },
  { id: 'tiger', label: 'Tiger', mult: 2, active: 'bg-amber-400 text-[#1C1202] ring-2 ring-amber-200' },
];

export default function DragonTigerGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [selection, setSelection] = useState('dragon');
  const [stake, setStake] = useState('50');
  const [dealing, setDealing] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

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

    const prevBalance = balance;
    soundManager.cards.chipBet();
    soundManager.cards.cardDeal();
    onBalanceChange(roundCoins(balance - amount));
    setDealing(true);
    try {
      const [data] = await Promise.all([
        playApi.dragonTiger({ selection, stake: amount }),
        sleep(200),
      ]);
      soundManager.cards.cardFlip();
      setLastOutcome(data.outcome);
      onBalanceChange(data.balance);
      setHistory((prev) => prependHistory(prev, data.bet));
      if (data.outcome.won) {
        soundManager.cards.winPot();
        onNotify(
          `${data.outcome.winner.toUpperCase()} wins! +${formatMoney(data.outcome.payout)}`,
          'success'
        );
      } else {
        soundManager.ui.lose();
        onNotify(`${data.outcome.winner.toUpperCase()} wins this deal.`, 'info');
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
      <section className="glass-card space-y-5 rounded-3xl border-emerald-500/20 p-5 sm:p-6">
        {/* Card Arena */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.07] bg-gradient-to-br from-rose-500/10 via-[#0B0E14] to-amber-500/10 px-4 py-6">
          <div className="flex items-center gap-6 sm:gap-10">
            <div className="flex flex-col items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
                Dragon
              </span>
              <PlayingCard
                size="lg"
                faceDown={dealing || !lastOutcome}
                card={lastOutcome?.dragonCard}
                highlight={
                  !lastOutcome || dealing
                    ? 'none'
                    : winner === 'dragon' || winner === 'tie'
                      ? 'win'
                      : 'lose'
                }
              />
            </div>

            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] font-mono text-xs font-extrabold text-emerald-300">
              VS
            </div>

            <div className="flex flex-col items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                Tiger
              </span>
              <PlayingCard
                size="lg"
                faceDown={dealing || !lastOutcome}
                card={lastOutcome?.tigerCard}
                highlight={
                  !lastOutcome || dealing
                    ? 'none'
                    : winner === 'tiger' || winner === 'tie'
                      ? 'win'
                      : 'lose'
                }
              />
            </div>
          </div>

          {lastOutcome && !dealing && (
            <div
              className={`mt-4 rounded-xl px-4 py-1.5 text-xs font-extrabold uppercase ${
                lastOutcome.won
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                  : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30'
              }`}
            >
              {lastOutcome.won
                ? `${winner} wins • +${formatMoney(lastOutcome.payout)}`
                : `${winner} wins • Better luck next deal`}
            </div>
          )}
        </div>

        {/* Side Buttons */}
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
          disabled={dealing}
          onClick={handleDeal}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {dealing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flame className="h-4 w-4" />}
          {dealing
            ? 'Dealing Cards...'
            : `Deal ${activeSide.label.toUpperCase()} • Win ${formatMoney((Number(stake) || 0) * activeSide.mult)}`}
        </button>
      </section>
    </GameShell>
  );
}
