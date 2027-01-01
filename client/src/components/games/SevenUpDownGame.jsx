import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Dices } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackWin, getArenaCenter, HAPTICS, spawnBurst, triggerHaptic } from '../../utils/gameMotion';
import { prependHistory, roundCoins, sleep } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';
import LiveRoundBanner, { useLiveTable } from './LiveRoundBanner';

const PIP_MAP = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
};

function DieFace({ value, rolling }) {
  const pips = PIP_MAP[value] || PIP_MAP[3];
  return (
    <div
      className={`relative flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-amber-200/50 bg-gradient-to-br from-[#FFFDF9] via-slate-100 to-slate-300 shadow-[0_12px_24px_rgba(0,0,0,0.55),inset_0_2px_3px_rgba(255,255,255,0.9)] ${
        rolling ? 'pz-dice-tumble-3d' : ''
      }`}
    >
      {rolling ? (
        <span className="font-mono text-3xl font-extrabold text-slate-700">?</span>
      ) : (
        <svg viewBox="0 0 100 100" className="h-full w-full">
          {pips.map(([cx, cy], idx) => (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r="9.5"
              fill={value === 1 || value === 6 ? '#E11D48' : '#0F172A'}
            />
          ))}
        </svg>
      )}
    </div>
  );
}

const PICK_OPTIONS = [
  { id: 'down', label: '7 Down', sub: '2 – 6', mult: 2 },
  { id: 'seven', label: 'Lucky 7', sub: 'Exact 7', mult: 5 },
  { id: 'up', label: '7 Up', sub: '8 – 12', mult: 2 },
];

export default function SevenUpDownGame({
  balance,
  socketRef,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [selection, setSelection] = useState('up');
  const [stake, setStake] = useState('50');
  const [rolling, setRolling] = useState(false);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const live = useLiveTable('seven_up_down', {
    socketRef,
    onBalanceChange,
    onNotify,
    onResult: (payload) => {
      const rd = payload?.resultData || {};
      if (rd.die1 && rd.die2) {
        setRolling(true);
        soundManager.dice.roll();
        setTimeout(() => {
          setRolling(false);
          setLastOutcome({
            die1: rd.die1,
            die2: rd.die2,
            total: rd.total,
            bucket: rd.bucket || rd.winner,
            won: false,
            payout: 0,
          });
          loadHistory();
        }, 380);
      }
    },
  });

  useEffect(() => {
    if (!live.timerEnabled) return;
    if (live.status === 'BETTING' || live.status === 'LOCKED' || live.status === 'PAUSED') {
      setLastOutcome(null);
      setRolling(false);
    }
  }, [live.timerEnabled, live.status, live.state?.roundId]);

  const loadHistory = useCallback(async () => {
    try {
      const data = await playApi.getHistory('seven_up_down', 12);
      setHistory(data.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const activePick = PICK_OPTIONS.find((p) => p.id === selection) || PICK_OPTIONS[0];

  async function handleRoll() {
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
    soundManager.dice.roll();
    triggerHaptic(HAPTICS.tap);
    onBalanceChange(roundCoins(balance - amount));
    setRolling(true);
    try {
      const [data] = await Promise.all([
        playApi.sevenUpDown({ selection, stake: amount }),
        sleep(420),
      ]);
      setLastOutcome(data.outcome);
      onBalanceChange(data.balance);
      setHistory((prev) => prependHistory(prev, data.bet));
      if (data.outcome.won) {
        soundManager.ui.win();
        feedbackWin(data.outcome.bucket === 'seven');
        onNotify(
          `Rolled ${data.outcome.total}! Won +${formatMoney(data.outcome.payout)}`,
          'success'
        );
      } else {
        soundManager.ui.lose();
        const c = getArenaCenter();
        spawnBurst('sparks', { x: c.x, y: c.y, count: 10 });
        onNotify(`Rolled ${data.outcome.total} (${data.outcome.bucket.toUpperCase()}).`, 'info');
      }
    } catch (err) {
      onBalanceChange(prevBalance);
      onNotify(err.message, 'error');
    } finally {
      setRolling(false);
    }
  }

  return (
    <GameShell
      title="7 Up 7 Down"
      subtitle="Roll two dice — Under 7 (2×), Lucky 7 (5×), or Over 7 (2×)"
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
              {item.result_data?.die1}+{item.result_data?.die2}={item.result_data?.total}
            </span>
            <span className="uppercase text-slate-400">{item.selection}</span>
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
      <section className="glass-card rounded-3xl border-white/[0.08] p-4 sm:p-6">
        <div className="mb-3">
          <LiveRoundBanner live={live} />
        </div>
        {/* Twin 3D Pipped Dice Display */}
        <div className="pz-slate-tray flex flex-col items-center justify-center rounded-2xl border border-amber-300/15 py-6">
          <div className="flex items-center gap-4">
            <DieFace value={lastOutcome?.die1 ?? 3} rolling={rolling} />
            <span className="font-mono text-2xl font-extrabold text-amber-300">+</span>
            <DieFace value={lastOutcome?.die2 ?? 4} rolling={rolling} />
          </div>

          <div className="mt-4 flex items-center gap-2 font-mono text-sm font-bold">
            <span className="text-slate-400">Total:</span>
            <span className="text-xl font-extrabold text-white">
              {rolling ? '—' : lastOutcome?.total ?? 7}
            </span>
            {lastOutcome && !rolling && (
              <span
                className={`rounded-lg px-2.5 py-0.5 text-xs font-extrabold uppercase ${
                  lastOutcome.won
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {lastOutcome.won ? `Won +${formatMoney(lastOutcome.payout)}` : lastOutcome.bucket}
              </span>
            )}
          </div>
        </div>

        {/* Picker */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {PICK_OPTIONS.map((opt) => {
            const active = selection === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={rolling}
                onClick={() => setSelection(opt.id)}
                className={`flex flex-col items-center justify-center rounded-2xl px-2 py-3.5 transition active:scale-95 ${
                  active
                    ? opt.id === 'seven'
                      ? 'bg-amber-400 text-[#1D1303] ring-2 ring-amber-200'
                      : 'bg-emerald-500 text-[#06120D] ring-2 ring-emerald-200'
                    : 'border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
                }`}
              >
                <span className="text-xs font-extrabold sm:text-sm">{opt.label}</span>
                <span className="mt-0.5 font-mono text-[11px] font-bold opacity-85">{opt.mult}×</span>
                <span className="text-[10px] opacity-75">{opt.sub}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5">
          <StakeControl value={stake} onChange={setStake} balance={balance} disabled={rolling} />
        </div>

        <button
          type="button"
          disabled={live.timerEnabled ? !live.isBettingOpen || live.placing : rolling}
          onClick={handleRoll}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
        >
          {(rolling || live.placing) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Dices className="h-4 w-4" />}
          {live.timerEnabled
            ? live.isBettingOpen
              ? `Bet ${activePick.label.toUpperCase()} • ₹${formatMoney(Number(stake) || 0)}`
              : live.isLocked
                ? 'Betting Closed'
                : live.isResult
                  ? 'Rolling Result...'
                  : 'Table Paused'
            : rolling
              ? 'Rolling...'
              : `Roll Dice • Win ${formatMoney((Number(stake) || 0) * activePick.mult)}`}
        </button>
      </section>
    </GameShell>
  );
}
