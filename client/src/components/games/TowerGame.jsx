import React, { useCallback, useEffect, useState } from 'react';
import { Bomb, Gem, Layers, Loader2, Sparkles } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackImpact, feedbackWin, getArenaCenter, HAPTICS, spawnBurst, triggerHaptic } from '../../utils/gameMotion';
import { roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

export default function TowerGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [difficulty, setDifficulty] = useState('easy');
  const [game, setGame] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);

  const loadState = useCallback(async () => {
    try {
      const [activeRes, histRes] = await Promise.all([
        playApi.towerActive(),
        playApi.getHistory('tower', 12),
      ]);
      if (activeRes.game) {
        setGame(activeRes.game);
        setDifficulty(activeRes.game.difficulty);
      }
      setHistory(histRes.history || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const isOpen = game?.status === 'open';
  const floors = 8;

  async function handleStart() {
    const amount = Number(stake);
    if (!amount || amount <= 0) return onNotify('Enter a valid stake.', 'error');
    if (amount > balance) return onNotify('Insufficient wallet balance.', 'error');

    const prevBalance = balance;
    soundManager.ui.click();
    onBalanceChange(roundCoins(balance - amount));
    setBusy(true);
    try {
      const res = await playApi.towerStart({ stake: amount, difficulty });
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

  async function handleClimb(tileIndex) {
    if (!isOpen || busy) return;
    setBusy(true);
    try {
      const res = await playApi.towerClimb({ roundId: game.roundId, tileIndex });
      setGame(res.game);
      onBalanceChange(res.balance);
      if (res.hitTrap) {
        soundManager.mines.bombExplode();
        feedbackImpact('shockwave', 4.2);
        onNotify('Trap hit! Tower run ended.', 'error');
        loadState();
      } else if (res.cleared) {
        soundManager.mines.cashout();
        feedbackWin(true);
        onNotify(`Top reached! Won +${formatMoney(res.game.payout)} (${res.game.multiplier}×)`, 'success');
        loadState();
      } else {
        soundManager.dice.towerStep(res.game?.currentFloor || 1);
        const c = getArenaCenter();
        spawnBurst('gems', { x: c.x, y: c.y, count: 14 });
        triggerHaptic(HAPTICS.tap);
      }
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCashout() {
    if (!isOpen || busy || (game?.currentFloor || 0) === 0) return;
    setBusy(true);
    soundManager.mines.cashout();
    try {
      const res = await playApi.towerCashout({ roundId: game.roundId });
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

  const getFloorMult = (diff, floorNum) => {
    const safeProb = diff === 'hard' ? 1 / 3 : 2 / 3;
    return Math.max(1.01, Math.floor((0.97 / Math.pow(safeProb, floorNum)) * 100) / 100);
  };

  return (
    <GameShell
      title="Tower"
      subtitle="Climb 8 floors dodging traps • Cash out at any level"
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
              {item.result_data?.difficulty || 'easy'}
            </span>
            <span className="text-slate-400">
              {(item.result_data?.picks || []).length} floors • {item.result_data?.multiplier || 0}×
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
      <section className="pz-metal-vault space-y-4 rounded-3xl border border-amber-300/15 p-4 sm:p-6">
        {/* 8-floor × 3-tile Tower (top floor first) */}
        <div className="mx-auto max-w-md space-y-1.5">
          {Array.from({ length: floors }, (_, rev) => {
            const floorIdx = floors - 1 - rev;
            const isActiveFloor = isOpen && game.currentFloor === floorIdx;
            const pickedTile = game?.picks?.[floorIdx];
            const isSettled = game?.status === 'settled';
            const floorTraps = isSettled ? game?.traps?.[floorIdx] || [] : [];
            const floorMult = getFloorMult(game?.difficulty || difficulty, floorIdx + 1);

            return (
              <div key={floorIdx} className="flex items-center gap-2">
                <div
                  className={`w-14 shrink-0 text-right font-mono text-[11px] font-bold ${
                    isActiveFloor
                      ? 'text-emerald-300'
                      : pickedTile !== undefined
                        ? 'text-teal-300'
                        : 'text-slate-500'
                  }`}
                >
                  {floorMult}×
                </div>
                <div className="grid flex-1 grid-cols-3 gap-1.5">
                  {[0, 1, 2].map((tileIdx) => {
                    const isPickedSafe = pickedTile === tileIdx;
                    const isTrap = isSettled && floorTraps.includes(tileIdx);
                    const isHit =
                      game?.hitTile?.floor === floorIdx && game?.hitTile?.tile === tileIdx;

                    return (
                      <button
                        key={tileIdx}
                        type="button"
                        disabled={!isActiveFloor || busy}
                        onClick={() => handleClimb(tileIdx)}
                        className={`flex h-10 items-center justify-center rounded-xl border transition-transform duration-150 ${
                          isHit
                            ? 'pz-tile-flip-3d border-rose-400 bg-rose-500/45 text-rose-100'
                            : isTrap
                              ? 'pz-tile-flip-3d border-rose-500/35 bg-rose-500/15 text-rose-300'
                              : isPickedSafe
                                ? 'pz-tile-flip-3d border-emerald-300/60 bg-gradient-to-br from-emerald-500/30 to-teal-500/25 text-emerald-200'
                                : isActiveFloor
                                  ? 'pz-vault-tile border-amber-300/45 bg-slate-800/80 hover:border-emerald-300 active:scale-95'
                                  : 'pz-vault-tile border-white/[0.08] bg-slate-900/60 opacity-70'
                        }`}
                      >
                        {isPickedSafe ? (
                          <Gem className="h-4 w-4" />
                        ) : isTrap ? (
                          <Bomb className="h-4 w-4" />
                        ) : (
                          <span className="h-1.5 w-1.5 rounded-full bg-white/20" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {isOpen ? (
          <button
            type="button"
            disabled={busy || (game?.currentFloor || 0) === 0}
            onClick={handleCashout}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-45"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {game.currentFloor === 0
              ? 'Pick a Safe Tile on Floor 1'
              : `Cash Out ${formatMoney(game.potentialPayout)} (${game.multiplier}×)`}
          </button>
        ) : (
          <div className="space-y-4 border-t border-white/[0.07] pt-4">
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'easy', label: 'Easy (2 Safe / 1 Trap)' },
                { id: 'hard', label: 'Hard (1 Safe / 2 Traps)' },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDifficulty(d.id)}
                  className={`rounded-xl py-2.5 text-xs font-bold transition ${
                    difficulty === d.id
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                      : 'border border-white/10 bg-white/[0.04] text-slate-400'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <StakeControl value={stake} onChange={setStake} balance={balance} disabled={busy} />
            <button
              type="button"
              disabled={busy}
              onClick={handleStart}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
              Start Tower • Stake {formatMoney(Number(stake) || 0)}
            </button>
          </div>
        )}
      </section>
    </GameShell>
  );
}
