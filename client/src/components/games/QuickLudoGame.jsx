import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dices, Loader2, Trophy } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

export default function QuickLudoGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [racing, setRacing] = useState(false);
  const [playerPos, setPlayerPos] = useState(0);
  const [botPos, setBotPos] = useState(0);
  const [lastRoll, setLastRoll] = useState(null);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);
  const timerRef = useRef(null);

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('quick_ludo', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleRace() {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.ludo.diceRoll();
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setRacing(true);
    setLastOutcome(null);
    setPlayerPos(0);
    setBotPos(0);

    try {
      const res = await playApi.quickLudo({ stake: amount });
      const turns = res.outcome.turns || [];
      let idx = 0;

      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        const turn = turns[idx];
        if (!turn) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          setLastOutcome(res.outcome);
          onBalanceChange(res.balance);
          setHistory((prev) => prependHistory(prev, res.bet));
          setRacing(false);
          if (res.outcome.winner === 'player') {
            soundManager.ludo.homeWin();
            feedbackWin(false);
            onNotify(`You won the race! +${formatMoney(res.outcome.payout)}`, 'success');
          } else if (res.outcome.winner === 'tie') {
            soundManager.ui.coin();
            onNotify('Photo finish tie! Stake refunded.', 'info');
          } else {
            soundManager.ludo.capture();
            onNotify('Bot reached tile 20 first.', 'info');
          }
          return;
        }
        setLastRoll({ player: turn.playerRoll, bot: turn.botRoll });
        setPlayerPos(turn.playerPos);
        setBotPos(turn.botPos);
        soundManager.ludo.tokenMove();
        idx += 1;
      }, 280);
    } catch (err) {
      onBalanceChange(prevBalance);
      setRacing(false);
      onNotify(err.message, 'error');
    }
  }

  const FINISH = 20;

  return (
    <GameShell
      title="Quick Ludo"
      subtitle="Sprint race to tile 20 against the Bot • 1.8× win • Tie refunds"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <span className="text-slate-300">
            You {item.result_data?.playerPos ?? 0} vs Bot {item.result_data?.botPos ?? 0}
          </span>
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
                ? 'Tie'
                : `-${formatMoney(item.stake)}`}
          </span>
        </div>
      )}
    >
      <section className="pz-wood-board space-y-5 rounded-3xl border border-amber-300/25 p-4 sm:p-6">
        {/* Race Tracks */}
        <div className="space-y-4 rounded-2xl border border-white/[0.07] bg-[#0B0E14]/75 p-4">
          {/* Player Track */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-extrabold text-emerald-300">
                YOU ({playerPos}/{FINISH})
              </span>
              {lastRoll && (
                <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-200">
                  Rolled {lastRoll.player}
                </span>
              )}
            </div>
            <div className="relative h-8 w-full overflow-hidden rounded-full border border-emerald-500/30 bg-emerald-950/40">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-300"
                style={{ width: `${(playerPos / FINISH) * 100}%` }}
              />
              <Trophy className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-300/80" />
            </div>
          </div>

          {/* Bot Track */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-extrabold text-rose-300">
                BOT ({botPos}/{FINISH})
              </span>
              {lastRoll && (
                <span className="rounded-md bg-rose-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-200">
                  Rolled {lastRoll.bot}
                </span>
              )}
            </div>
            <div className="relative h-8 w-full overflow-hidden rounded-full border border-rose-500/30 bg-rose-950/30">
              <div
                className="h-full bg-gradient-to-r from-rose-500 to-orange-400 transition-all duration-300"
                style={{ width: `${(botPos / FINISH) * 100}%` }}
              />
              <Trophy className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400/70" />
            </div>
          </div>

          {lastOutcome && !racing && (
            <div className="text-center pt-1">
              <span
                className={`inline-block rounded-xl px-4 py-1.5 text-xs font-extrabold uppercase ${
                  lastOutcome.winner === 'player'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : lastOutcome.winner === 'tie'
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {lastOutcome.winner === 'player'
                  ? `Victory! +${formatMoney(lastOutcome.payout)}`
                  : lastOutcome.winner === 'tie'
                    ? 'Tie — Stake Refunded'
                    : 'Bot Wins!'}
              </span>
            </div>
          )}
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={racing} />

        <button
          type="button"
          disabled={racing}
          onClick={handleRace}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-60"
        >
          {racing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Dices className="h-4 w-4" />}
          {racing ? 'Racing to 20...' : `Start Race • Win ${formatMoney((Number(stake) || 0) * 1.8)}`}
        </button>
      </section>
    </GameShell>
  );
}
