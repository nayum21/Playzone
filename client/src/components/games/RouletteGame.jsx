import React, { useCallback, useEffect, useState } from 'react';
import { Disc3, Loader2 } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins, sleep } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import LiveRoundBanner, { useLiveTable } from './LiveRoundBanner';

const RED_NUMS = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

function numClass(n) {
  if (n === 0) return 'bg-emerald-600 text-white border-emerald-300/40';
  return RED_NUMS.has(n)
    ? 'bg-rose-600 text-white border-rose-300/35'
    : 'bg-slate-800 text-white border-white/20';
}

const OUTSIDE_BETS = [
  { id: 'red', label: 'Red', mult: '2×', style: 'bg-rose-500/20 text-rose-200 ring-rose-400/40' },
  { id: 'black', label: 'Black', mult: '2×', style: 'bg-slate-800 text-slate-200 ring-white/25' },
  { id: 'odd', label: 'Odd', mult: '2×', style: 'bg-white/[0.06] text-white ring-white/20' },
  { id: 'even', label: 'Even', mult: '2×', style: 'bg-white/[0.06] text-white ring-white/20' },
  { id: 'low', label: '1 – 18', mult: '2×', style: 'bg-white/[0.06] text-white ring-white/20' },
  { id: 'high', label: '19 – 36', mult: '2×', style: 'bg-white/[0.06] text-white ring-white/20' },
];

export default function RouletteGame({
  balance,
  socketRef,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [betType, setBetType] = useState('red');
  const [selectedNumber, setSelectedNumber] = useState(7);
  const [stake, setStake] = useState('50');
  const [spinning, setSpinning] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const live = useLiveTable('roulette', {
    socketRef,
    onBalanceChange,
    onNotify,
    onResult: (payload) => {
      const rd = payload?.resultData || {};
      if (rd.winningNumber !== undefined) {
        soundManager.wheel.ballDrop();
        setLastOutcome({
          winningNumber: rd.winningNumber,
          winningColor: rd.winningColor,
          won: false,
          payout: 0,
        });
        loadHistory();
      }
    },
  });

  useEffect(() => {
    if (!live.timerEnabled) return;
    if (live.status === 'BETTING' || live.status === 'LOCKED' || live.status === 'PAUSED') {
      setLastOutcome(null);
      setSpinning(false);
    }
  }, [live.timerEnabled, live.status, live.state?.roundId]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await playApi.getHistory('roulette', 12);
      setHistory(res.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const multiplier = betType === 'number' ? 36 : 2;
  const selectionLabel = betType === 'number' ? `Number ${selectedNumber}` : betType.toUpperCase();

  async function handleSpin() {
    const amount = Number(stake);
    if (!amount || amount <= 0) {
      onNotify('Enter a valid stake.', 'error');
      return;
    }
    if (amount > balance) {
      onNotify('Insufficient wallet balance.', 'error');
      return;
    }

    const liveSide =
      betType === 'red' || betType === 'black'
        ? betType
        : betType === 'number' && selectedNumber === 0
          ? 'green'
          : null;
    if (live.timerEnabled && liveSide) {
      if (!live.isBettingOpen) {
        onNotify('Betting is closed for this round.', 'error');
        return;
      }
      await live.placeLiveBet({ selection: liveSide, stake: amount });
      return;
    }

    const prevBalance = balance;
    soundManager.cards.chipBet();
    soundManager.wheel.spinStart();
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setSpinning(true);
    try {
      const payload =
        betType === 'number'
          ? { stake: amount, betType: 'number', number: selectedNumber }
          : { stake: amount, betType };
      const [res] = await Promise.all([
        playApi.roulette(payload),
        sleep(380),
      ]);
      soundManager.wheel.ballDrop();
      setLastOutcome(res.outcome);
      onBalanceChange(res.balance);
      setHistory((prev) => prependHistory(prev, res.bet));

      if (res.outcome.won) {
        soundManager.wheel.winHit();
        feedbackWin(betType === 'number');
        onNotify(
          `Landed ${res.outcome.winningNumber} (${res.outcome.winningColor.toUpperCase()}) • +${formatMoney(res.outcome.payout)}!`,
          'success'
        );
      } else {
        soundManager.ui.lose();
        onNotify(
          `Landed ${res.outcome.winningNumber} (${res.outcome.winningColor.toUpperCase()}).`,
          'info'
        );
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setSpinning(false);
    }
  }

  return (
    <GameShell
      title="Roulette"
      subtitle="European single-zero (0–36) • 2× Outside • 36× Straight Number"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => {
        const winNum = Number(item.result_data?.winningNumber ?? 0);
        return (
          <div
            key={item.id}
            className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-6 w-6 items-center justify-center rounded-full border font-mono text-[10px] font-extrabold ${numClass(
                  winNum
                )}`}
              >
                {winNum}
              </span>
              <span className="uppercase text-slate-400">Pick: {item.selection}</span>
            </div>
            <span
              className={`font-mono font-bold ${
                item.status === 'won' ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {item.status === 'won' ? `+${formatMoney(item.payout)}` : `-${formatMoney(item.stake)}`}
            </span>
          </div>
        );
      }}
    >
      <section className="pz-felt-emerald space-y-4 rounded-3xl border border-amber-300/20 p-4 sm:p-6">
        <LiveRoundBanner live={live} />
        {/* Wheel Spotlight */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.07] bg-[#0B0E14]/75 py-5">
          <div
            className={`flex h-28 w-28 items-center justify-center rounded-full border-4 shadow-2xl transition ${
              spinning
                ? 'animate-spin border-emerald-400 bg-gradient-to-br from-emerald-600/40 via-slate-900 to-rose-600/40'
                : lastOutcome
                  ? `${numClass(lastOutcome.winningNumber)} ring-2 ring-white/30`
                  : 'border-emerald-400/40 bg-white/[0.05]'
            }`}
          >
            <div className="text-center">
              <div className="font-mono text-3xl font-extrabold text-white">
                {spinning ? '•' : lastOutcome ? lastOutcome.winningNumber : '0'}
              </div>
              {!spinning && lastOutcome && (
                <div className="text-[9px] font-bold uppercase tracking-widest opacity-90">
                  {lastOutcome.winningColor}
                </div>
              )}
            </div>
          </div>

          {lastOutcome && !spinning && (
            <div
              className={`mt-3 rounded-xl px-3.5 py-1 text-xs font-extrabold uppercase ${
                lastOutcome.won
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {lastOutcome.won
                ? `Won +${formatMoney(lastOutcome.payout)}!`
                : `Missed (${lastOutcome.winningNumber} ${lastOutcome.winningColor})`}
            </div>
          )}
        </div>

        {/* Outside Bets */}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {OUTSIDE_BETS.map((b) => (
            <button
              key={b.id}
              type="button"
              disabled={spinning}
              onClick={() => setBetType(b.id)}
              className={`rounded-xl py-2.5 text-center ring-1 transition ${b.style} ${
                betType === b.id ? 'ring-2 ring-emerald-400 font-extrabold' : 'opacity-85'
              }`}
            >
              <div className="text-xs font-bold">{b.label}</div>
              <div className="font-mono text-[10px] opacity-80">{b.mult}</div>
            </button>
          ))}
        </div>

        {/* Straight Numbers 0-36 */}
        <div>
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-slate-400">
              Straight Number (0–36)
            </span>
            <span className="font-mono text-emerald-300">36× Payout</span>
          </div>
          <div className="grid grid-cols-7 gap-1 sm:grid-cols-10">
            {Array.from({ length: 37 }, (_, n) => {
              const active = betType === 'number' && selectedNumber === n;
              return (
                <button
                  key={n}
                  type="button"
                  disabled={spinning}
                  onClick={() => {
                    setBetType('number');
                    setSelectedNumber(n);
                  }}
                  className={`rounded-lg border py-1.5 font-mono text-[11px] font-bold transition ${numClass(
                    n
                  )} ${active ? 'scale-105 ring-2 ring-white' : 'opacity-85 hover:opacity-100'}`}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>

        <StakeControl value={stake} onChange={setStake} balance={balance} disabled={spinning} />

        <button
          type="button"
          disabled={
            live.timerEnabled && (betType === 'red' || betType === 'black' || (betType === 'number' && selectedNumber === 0))
              ? !live.isBettingOpen || live.placing
              : spinning
          }
          onClick={handleSpin}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {(spinning || live.placing) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Disc3 className="h-4 w-4" />}
          {live.timerEnabled && (betType === 'red' || betType === 'black' || (betType === 'number' && selectedNumber === 0))
            ? live.isBettingOpen
              ? `Bet ${selectionLabel} • ₹${formatMoney(Number(stake) || 0)}`
              : live.isLocked
                ? 'Betting Closed'
                : live.isResult
                  ? 'Revealing Result...'
                  : 'Table Paused'
            : spinning
              ? 'Spinning Wheel...'
              : `Spin on ${selectionLabel} • Win ${formatMoney((Number(stake) || 0) * multiplier)}`}
        </button>
      </section>
    </GameShell>
  );
}
