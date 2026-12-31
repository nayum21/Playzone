import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Sparkles, Wind } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackImpact, feedbackWin, HAPTICS, triggerHaptic } from '../../utils/gameMotion';
import { roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

export default function BalloonPopGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [game, setGame] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);

  const loadState = useCallback(async () => {
    try {
      const [activeRes, histRes] = await Promise.all([
        playApi.balloonActive(),
        playApi.getHistory('balloon_pop', 12),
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
  const pumps = game?.pumps || 0;
  const popped = Boolean(game?.popped);
  const balloonScale = popped ? 1.35 : 0.72 + Math.min(pumps, 10) * 0.095;

  async function handleStart() {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.ui.click();
    onBalanceChange(roundCoins(balance - amount));
    setBusy(true);
    try {
      const res = await playApi.balloonStart({ stake: amount });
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

  async function handlePump() {
    if (!isOpen || busy) return;
    setBusy(true);
    try {
      const res = await playApi.balloonPump({ roundId: game.roundId });
      setGame(res.game);
      onBalanceChange(res.balance);
      if (res.popped) {
        soundManager.arcade.pop();
        soundManager.arcade.gameOver();
        feedbackImpact('shockwave', 4.5);
        onNotify(`POP! Burst on pump #${res.game.pumps}!`, 'error');
        loadState();
      } else if (res.maxed) {
        soundManager.mines.cashout();
        feedbackWin(true);
        onNotify(`MAX 30×! Won +${formatMoney(res.game.payout)}!`, 'success');
        loadState();
      } else {
        soundManager.arcade.combo(res.game?.pumps || 1);
        triggerHaptic(HAPTICS.tap);
      }
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCashout() {
    if (!isOpen || busy || pumps === 0) return;
    setBusy(true);
    soundManager.mines.cashout();
    try {
      const res = await playApi.balloonCashout({ roundId: game.roundId });
      setGame(res.game);
      onBalanceChange(res.balance);
      feedbackWin(Number(res.game.multiplier) >= 3);
      onNotify(`Cashed out +${formatMoney(res.game.payout)} at ${res.game.multiplier}×!`, 'success');
      loadState();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <GameShell
      title="Balloon Pop"
      subtitle="Pump to raise the multiplier up to 30× • Cash out before it bursts"
      balance={balance}
      onBack={onBack}
      history={history}
      renderHistoryRow={(item) => (
        <div
          key={item.id}
          className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 text-xs"
        >
          <span className="text-slate-300">
            {item.result_data?.pumps ?? 0} pump(s) • {item.result_data?.popped ? 'POPPED' : `${item.result_data?.multiplier || 1}×`}
          </span>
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
        <div className="pz-arcade-glass relative flex h-64 flex-col items-center justify-center overflow-hidden rounded-2xl border border-pink-300/20">
          <div
            className={`flex h-36 w-32 items-center justify-center rounded-[50%] border-2 transition-all duration-300 ${
              popped
                ? 'scale-150 border-rose-400/60 bg-rose-500/20 opacity-40 blur-sm'
                : pumps >= 6
                  ? 'border-amber-200/70 bg-gradient-to-br from-rose-400 via-pink-500 to-purple-600 shadow-[0_0_50px_rgba(244,63,94,0.65)]'
                  : 'border-pink-200/60 bg-gradient-to-br from-pink-400 via-fuchsia-500 to-violet-600 shadow-[0_0_38px_rgba(217,70,239,0.5)]'
            }`}
            style={{ transform: `scale(${balloonScale})` }}
          >
            <div className="text-center">
              <div className="font-mono text-xl font-extrabold text-white">
                {popped ? 'POP!' : `${(game?.multiplier || 1).toFixed(2)}×`}
              </div>
              {!popped && (
                <div className="text-[9px] font-bold uppercase text-white/85">
                  Pump {pumps}
                </div>
              )}
            </div>
          </div>

          {!popped && (
            <div className="h-8 w-0.5 bg-white/30" />
          )}

          {game?.status === 'settled' && (
            <div className="absolute bottom-3 rounded-xl bg-black/75 px-3.5 py-1 text-xs font-extrabold uppercase">
              {popped ? (
                <span className="text-rose-300">Popped at Pump #{game.pumps}</span>
              ) : (
                <span className="text-emerald-300">Cashed Out +{formatMoney(game.payout)}</span>
              )}
            </div>
          )}
        </div>

        {isOpen ? (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={handlePump}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 to-violet-500 py-3.5 text-sm font-extrabold text-white shadow-lg transition hover:brightness-110 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wind className="h-4 w-4" />}
              Pump ({game.nextMultiplier}×)
            </button>
            <button
              type="button"
              disabled={busy || pumps === 0}
              onClick={handleCashout}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-45"
            >
              <Sparkles className="h-4 w-4" />
              Cash Out {formatMoney(game.potentialPayout)}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <StakeControl value={stake} onChange={setStake} balance={balance} disabled={busy} />
            <button
              type="button"
              disabled={busy}
              onClick={handleStart}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wind className="h-4 w-4" />}
              Start Balloon • Stake {formatMoney(Number(stake) || 0)}
            </button>
          </div>
        )}
      </section>
    </GameShell>
  );
}
