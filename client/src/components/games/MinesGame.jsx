import React, { useCallback, useEffect, useState } from 'react';
import { Bomb, Gem, Loader2, Sparkles } from 'lucide-react';
import { formatMoney, playApi } from '../../api/client';
import { soundManager } from '../../utils/soundManager';
import { feedbackImpact, feedbackWin, getArenaCenter, HAPTICS, spawnBurst, triggerHaptic } from '../../utils/gameMotion';
import { roundCoins } from '../../utils/optimistic';
import GameShell, { StakeControl } from './GameShell';

const MINE_PRESETS = [1, 3, 5, 10, 15, 20];

export default function MinesGame({
  balance,
  onBack,
  onBalanceChange,
  onNotify,
}) {
  const [stake, setStake] = useState('50');
  const [minesCount, setMinesCount] = useState(3);
  const [game, setGame] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);

  const loadState = useCallback(async () => {
    try {
      const [activeRes, histRes] = await Promise.all([
        playApi.minesActive(),
        playApi.getHistory('mines', 12),
      ]);
      if (activeRes.game) {
        setGame(activeRes.game);
        setMinesCount(activeRes.game.minesCount);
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
  const revealedSet = new Set(game?.revealedTiles || []);
  const minesSet = new Set(game?.mineIndices || []);

  async function handleStart() {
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
    soundManager.ui.click();
    onBalanceChange(roundCoins(balance - amount));
    setBusy(true);
    try {
      const data = await playApi.minesStart({ stake: amount, minesCount });
      setGame(data.game);
      onBalanceChange(data.balance);
    } catch (err) {
      onBalanceChange(prevBalance);
      if (err.data?.activeGame) {
        setGame(err.data.activeGame);
      }
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleTileClick(tileIndex) {
    if (!isOpen || busy || revealedSet.has(tileIndex)) return;
    setBusy(true);
    soundManager.ui.click();
    try {
      const data = await playApi.minesReveal({ roundId: game.roundId, tileIndex });
      setGame(data.game);
      onBalanceChange(data.balance);

      if (data.hitMine) {
        soundManager.mines.bombExplode();
        feedbackImpact('shockwave', 4.5);
        onNotify('Boom! You hit a mine.', 'error');
        loadState();
      } else if (data.cleared) {
        soundManager.mines.cashout();
        feedbackWin(true);
        onNotify(
          `Board cleared! Won +${formatMoney(data.game.payout)} (${data.game.multiplier}×)`,
          'success'
        );
        loadState();
      } else {
        soundManager.mines.safeGem(data.game?.revealedTiles?.length || 1);
        const c = getArenaCenter();
        spawnBurst('gems', { x: c.x, y: c.y, count: 16 });
        triggerHaptic(HAPTICS.tap);
      }
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCashout() {
    if (!isOpen || busy || (game?.revealedTiles?.length || 0) === 0) return;
    setBusy(true);
    soundManager.mines.cashout();
    try {
      const data = await playApi.minesCashout({ roundId: game.roundId });
      setGame(data.game);
      onBalanceChange(data.balance);
      feedbackWin(Number(data.game.multiplier) >= 2.5);
      onNotify(
        `Cashed out +${formatMoney(data.game.payout)} at ${data.game.multiplier}×!`,
        'success'
      );
      loadState();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <GameShell
      title="Mines"
      subtitle="Uncover glowing gems across the 5×5 vault grid & cash out anytime"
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
              {item.result_data?.minesCount || 3} mines
            </span>
            <span className="text-slate-400">
              {(item.result_data?.revealedTiles || []).length} gems •{' '}
              {item.result_data?.multiplier || 0}×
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
      <section className="pz-metal-vault space-y-4 rounded-3xl border border-slate-400/20 p-4 sm:p-6">
        {/* Live Multiplier Bar */}
        {game && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-2.5">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Gems</div>
              <div className="font-mono text-sm font-extrabold text-white">
                {game.revealedTiles?.length || 0} / {25 - game.minesCount}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-2.5">
              <div className="text-[10px] font-semibold uppercase text-slate-400">Current</div>
              <div className="font-mono text-sm font-extrabold text-emerald-300">
                {game.multiplier}×
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-2.5">
              <div className="text-[10px] font-semibold uppercase text-slate-400">
                {game.status === 'settled' && game.betStatus === 'won' ? 'Won' : 'Next'}
              </div>
              <div className="font-mono text-sm font-extrabold text-teal-300">
                {game.status === 'settled'
                  ? game.betStatus === 'won'
                    ? formatMoney(game.payout)
                    : '0.00'
                  : `${game.nextMultiplier}×`}
              </div>
            </div>
          </div>
        )}

        {/* 5x5 Vault Grid */}
        <div className="mx-auto grid max-w-sm grid-cols-5 gap-2">
          {Array.from({ length: 25 }, (_, idx) => {
            const isRevealedGem = revealedSet.has(idx);
            const isRevealedMine = game?.status === 'settled' && minesSet.has(idx);
            const isHitMine = game?.hitTile === idx;

            return (
              <button
                key={idx}
                type="button"
                disabled={!isOpen || busy || isRevealedGem}
                onClick={() => handleTileClick(idx)}
                className={`flex aspect-square items-center justify-center rounded-xl border transition-transform duration-150 ${
                  isHitMine
                    ? 'pz-tile-flip-3d border-rose-400 bg-rose-500/45 text-rose-100 shadow-[0_0_20px_rgba(244,63,94,0.65)]'
                    : isRevealedMine
                      ? 'pz-tile-flip-3d border-rose-500/40 bg-rose-500/20 text-rose-300'
                      : isRevealedGem
                        ? 'pz-tile-flip-3d border-cyan-300/60 bg-gradient-to-br from-emerald-500/30 to-cyan-500/25 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.4)]'
                        : isOpen
                          ? 'pz-vault-tile border-slate-300/20 bg-slate-800/70 hover:-translate-y-0.5 hover:border-cyan-300/50 active:scale-95'
                          : 'pz-vault-tile border-white/[0.08] bg-slate-900/60 opacity-75'
                }`}
              >
                {isRevealedGem ? (
                  <Gem className="h-6 w-6" />
                ) : isRevealedMine ? (
                  <Bomb className="h-6 w-6" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-white/15" />
                )}
              </button>
            );
          })}
        </div>

        {/* Controls */}
        {isOpen ? (
          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              disabled={busy || (game?.revealedTiles?.length || 0) === 0}
              onClick={handleCashout}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-45"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {(game?.revealedTiles?.length || 0) === 0
                ? 'Pick a Tile to Start'
                : `Cash Out ${formatMoney(game.potentialPayout)} (${game.multiplier}×)`}
            </button>
          </div>
        ) : (
          <div className="space-y-4 border-t border-white/[0.07] pt-4">
            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-bold uppercase tracking-wider text-slate-400">
                  Mines Count
                </span>
                <span className="font-mono font-bold text-rose-300">{minesCount} mines</span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {MINE_PRESETS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    disabled={busy}
                    onClick={() => setMinesCount(count)}
                    className={`rounded-xl py-2 font-mono text-xs font-bold transition ${
                      minesCount === count
                        ? 'border border-rose-400/50 bg-rose-500/20 text-rose-200'
                        : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            <StakeControl value={stake} onChange={setStake} balance={balance} disabled={busy} />

            <button
              type="button"
              disabled={busy}
              onClick={handleStart}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gem className="h-4 w-4" />}
              {busy ? 'Starting Grid...' : `Start Mines • Stake ${formatMoney(Number(stake) || 0)}`}
            </button>
          </div>
        )}
      </section>
    </GameShell>
  );
}
