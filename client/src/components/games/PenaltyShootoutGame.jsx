import React, { useCallback, useEffect, useState } from 'react';
import { CircleDot, Loader2, Sparkles } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackImpact, feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

const SHOT_MULTS = [1, 1.45, 2.18, 3.27, 4.91, 7.36];

export default function PenaltyShootoutGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [game, setGame] = useState(null);
  const [lastShot, setLastShot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);

  const loadState = useCallback(async () => {
    try {
      const [activeRes, histRes] = await Promise.all([
        playApi.penaltyActive(),
        playApi.getHistory('penalty_shootout', 12),
      ]);
      if (activeRes.game) setGame(activeRes.game);
      setHistory(histRes.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const isOpen = game?.status === 'open';

  async function handleStart() {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.ui.click();
    onBalanceChange(roundCoins(balance - amount));
    setBusy(true);
    setLastShot(null);
    try {
      const res = await playApi.penaltyStart({ stake: amount });
      setGame(res.game);
      onBalanceChange(res.balance);
    } catch (err) {
      onBalanceChange(prevBalance);
      if (err.data?.activeGame) setGame(err.data.activeGame);
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleKick(direction) {
    if (!isOpen || busy) return;
    setBusy(true);
    soundManager.arcade.throw();
    try {
      const res = await playApi.penaltyKick({ roundId: game.roundId, direction });
      setGame(res.game);
      setLastShot(res.lastShot);
      onBalanceChange(res.balance);

      if (res.saved) {
        soundManager.arcade.hit();
        soundManager.arcade.gameOver();
        feedbackImpact('shockwave', 4);
        onNotify(`Saved! Keeper dived ${res.lastShot.keeperDive.toUpperCase()}.`, 'error');
        loadState();
      } else if (res.wonAll) {
        soundManager.cricket.boundary();
        feedbackWin(true);
        onNotify(`5/5 Goals! Won +${formatMoney(res.game.payout)}!`, 'success');
        loadState();
      } else {
        soundManager.arcade.combo(res.game?.goals || 1);
        feedbackWin(false);
        onNotify(`GOAL! Multiplier now ${res.game.multiplier}×`, 'success');
      }
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCashout() {
    if (!isOpen || busy || (game?.goals || 0) === 0) return;
    setBusy(true);
    soundManager.mines.cashout();
    try {
      const res = await playApi.penaltyCashout({ roundId: game.roundId });
      setGame(res.game);
      onBalanceChange(res.balance);
      feedbackWin(Number(res.game.multiplier) >= 3);
      onNotify(`Cashed out +${formatMoney(res.game.payout)} (${res.game.multiplier}×)!`, 'success');
      loadState();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <GameShell
      title="Penalty Shootout"
      subtitle="Score up to 5 penalties past the keeper • Cash out anytime"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <span className="uppercase text-slate-300">{item.selection}</span>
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
        {/* Multiplier Strip */}
        <div className="grid grid-cols-5 gap-1.5">
          {SHOT_MULTS.slice(1).map((m, idx) => {
            const scored = (game?.goals || 0) > idx;
            return (
              <div
                key={m}
                className={`rounded-xl border py-2 text-center font-mono text-[11px] font-bold ${
                  scored
                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                    : 'border-white/10 bg-white/[0.03] text-slate-400'
                }`}
              >
                {m}×
              </div>
            );
          })}
        </div>

        {/* Goalpost Arena */}
        <div
          className={`pz-stadium-turf rounded-2xl border-2 border-white/35 p-4 ${
            lastShot?.scored ? 'pz-net-ripple' : ''
          }`}
        >
          <div className="grid grid-cols-3 gap-2.5">
            {['left', 'center', 'right'].map((dir) => {
              const isShot = lastShot?.direction === dir;
              const isKeeper = lastShot?.keeperDive === dir;
              return (
                <button
                  key={dir}
                  type="button"
                  disabled={!isOpen || busy}
                  onClick={() => handleKick(dir)}
                  className={`flex h-28 flex-col items-center justify-center rounded-2xl border-2 border-dashed transition active:scale-95 disabled:opacity-70 ${
                    isShot && lastShot?.scored
                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                      : isShot && !lastShot?.scored
                        ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                        : isOpen
                          ? 'border-white/25 bg-white/[0.04] hover:border-emerald-400 hover:bg-emerald-500/15'
                          : 'border-white/10 bg-white/[0.02]'
                  }`}
                >
                  <CircleDot className="h-6 w-6 text-white/80" />
                  <span className="mt-1.5 text-xs font-extrabold uppercase text-white">{dir}</span>
                  {isKeeper && (
                    <span className="mt-1 rounded bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-200">
                      Keeper
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {lastShot && (
            <div className="mt-3 text-center text-xs font-extrabold uppercase">
              <span className={lastShot.scored ? 'text-emerald-300' : 'text-rose-300'}>
                {lastShot.scored
                  ? `GOAL! Shot ${lastShot.direction} • Keeper dived ${lastShot.keeperDive}`
                  : `SAVED! Keeper blocked ${lastShot.keeperDive}`}
              </span>
            </div>
          )}
        </div>

        {isOpen ? (
          <button
            type="button"
            disabled={busy || (game?.goals || 0) === 0}
            onClick={handleCashout}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-45"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {game.goals === 0
              ? 'Aim & Shoot a Corner Above'
              : `Cash Out ${formatMoney(game.potentialPayout)} (${game.multiplier}×)`}
          </button>
        ) : (
          <div className="space-y-4">
            <StakeControl value={stake} onChange={setStake} balance={balance} disabled={busy} />
            <button
              type="button"
              disabled={busy}
              onClick={handleStart}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleDot className="h-4 w-4" />}
              Start Shootout • Stake {formatMoney(Number(stake) || 0)}
            </button>
          </div>
        )}
      </section>
    </GameShell>
  );
}
