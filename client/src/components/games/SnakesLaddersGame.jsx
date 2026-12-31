import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Dices, Loader2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

const SNAKES = { 19: 8, 24: 12, 16: 4 };
const LADDERS = { 3: 11, 6: 17, 14: 22 };

// Build 5x5 serpentine board (25 top-left, 1 bottom-left)
function buildBoardCells() {
  const cells = [];
  for (let row = 4; row >= 0; row -= 1) {
    const start = row * 5 + 1;
    const rowNums = [start, start + 1, start + 2, start + 3, start + 4];
    if (row % 2 === 1) rowNums.reverse();
    cells.push(...rowNums);
  }
  return cells;
}
const BOARD_CELLS = buildBoardCells();

export default function SnakesLaddersGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(1);
  const [lastEvent, setLastEvent] = useState('');
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);
  const timerRef = useRef(null);

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('snakes_ladders', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handlePlay() {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.ludo.diceRoll();
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setPlaying(true);
    setPos(1);
    setLastEvent('');
    setLastOutcome(null);

    try {
      const res = await playApi.snakesLadders({ stake: amount });
      const steps = res.outcome.steps || [];
      let idx = 0;

      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        const s = steps[idx];
        if (!s) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          setLastOutcome(res.outcome);
          onBalanceChange(res.balance);
          setHistory((prev) => prependHistory(prev, res.bet));
          setPlaying(false);
          if (res.outcome.multiplier > 0) {
            soundManager.ludo.homeWin();
            feedbackWin(res.outcome.multiplier >= 2);
            onNotify(
              `Finished at #${res.outcome.finalPos} (${res.outcome.multiplier}×) • +${formatMoney(res.outcome.payout)}!`,
              'success'
            );
          } else {
            soundManager.arcade.gameOver();
            onNotify(`Finished at #${res.outcome.finalPos}. Reach 22+ to win!`, 'info');
          }
          return;
        }
        setPos(s.finalPos);
        if (s.event?.type === 'ladder') {
          setLastEvent(`Roll ${s.dice}: Ladder ${s.event.from} → ${s.event.to}!`);
          soundManager.arcade.combo(idx + 1);
        } else if (s.event?.type === 'snake') {
          setLastEvent(`Roll ${s.dice}: Snake ${s.event.from} → ${s.event.to}!`);
          soundManager.ludo.capture();
        } else {
          setLastEvent(`Roll ${s.dice}: Moved to #${s.finalPos}`);
          soundManager.ludo.tokenMove();
        }
        idx += 1;
      }, 340);
    } catch (err) {
      onBalanceChange(prevBalance);
      setPlaying(false);
      onNotify(err.message, 'error');
    }
  }

  return (
    <GameShell
      title="Snakes & Ladders"
      subtitle="5 rolls on a 1–25 board • 22–24: 1× • 25: 2×"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <span className="text-slate-300">
            Tile #{item.result_data?.finalPos ?? 1} • {item.result_data?.multiplier ?? 0}×
          </span>
          <span
            className={`font-mono font-bold ${
              Number(item.payout) > 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {Number(item.payout) > 0 ? `+${formatMoney(item.payout)}` : `-${formatMoney(item.stake)}`}
          </span>
        </div>
      )}
    >
      <section className="pz-wood-board space-y-4 rounded-3xl border border-amber-300/25 p-4 sm:p-6">
        <div className="mx-auto grid max-w-sm grid-cols-5 gap-1.5">
          {BOARD_CELLS.map((num) => {
            const isPlayer = pos === num;
            const snakeTo = SNAKES[num];
            const ladderTo = LADDERS[num];
            return (
              <div
                key={num}
                className={`relative flex aspect-square flex-col items-center justify-center rounded-xl border font-mono text-xs font-bold transition-all ${
                  isPlayer
                    ? 'scale-105 border-emerald-300 bg-emerald-400 text-[#06120D] shadow-[0_0_18px_rgba(52,211,153,0.7)]'
                    : num === 25
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : ladderTo
                        ? 'border-teal-400/40 bg-teal-500/10 text-teal-200'
                        : snakeTo
                          ? 'border-rose-400/40 bg-rose-500/10 text-rose-200'
                          : 'border-white/[0.08] bg-white/[0.03] text-slate-300'
                }`}
              >
                <span>{num}</span>
                {ladderTo && !isPlayer && (
                  <span className="inline-flex items-center text-[8px] text-emerald-300">
                    <ArrowUpRight className="h-2.5 w-2.5" />
                    {ladderTo}
                  </span>
                )}
                {snakeTo && !isPlayer && (
                  <span className="inline-flex items-center text-[8px] text-rose-300">
                    <ArrowDownRight className="h-2.5 w-2.5" />
                    {snakeTo}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="min-h-[24px] text-center text-xs font-bold text-emerald-300">
          {lastEvent || 'Ladders jump up • Snakes slide down'}
        </div>

        {lastOutcome && !playing && (
          <div className="text-center">
            <span
              className={`inline-block rounded-xl px-4 py-1 text-xs font-extrabold uppercase ${
                lastOutcome.multiplier > 0
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              Tile #{lastOutcome.finalPos} • {lastOutcome.multiplier}× •{' '}
              {formatMoney(lastOutcome.payout)}
            </span>
          </div>
        )}

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={playing} />

        <button
          type="button"
          disabled={playing}
          onClick={handlePlay}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-60"
        >
          {playing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Dices className="h-4 w-4" />}
          {playing ? 'Rolling 5 Turns...' : `Play Board • Stake ${formatMoney(Number(stake) || 0)}`}
        </button>
      </section>
    </GameShell>
  );
}
