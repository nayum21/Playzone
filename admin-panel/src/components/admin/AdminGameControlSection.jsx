import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  FastForward,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Save,
  Search,
  Shuffle,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import { adminApi, formatMoney } from '../../api/client';
import ConfirmDialog from '../ConfirmDialog';
import { ListSkeleton } from '../Skeletons';

const SPORTS_IDS = new Set(['cricket_bbb', 'penalty_shootout']);

const CATEGORY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'timed', label: 'Timed Live' },
  { id: 'crash_fast', label: 'Crash & Fast' },
  { id: 'card_table', label: 'Cards & Table' },
  { id: 'sports', label: 'Sports' },
  { id: 'arcade', label: 'Arcade & Wheel' },
];

const MODE_OPTIONS = [
  { id: 'AUTO_RNG', label: 'AUTO RNG' },
  { id: 'HOUSE_EDGE', label: 'HOUSE EDGE' },
  { id: 'MANUAL', label: 'MANUAL' },
];

function getModeBadgeClass(mode) {
  if (mode === 'MANUAL') return 'border-amber-500/35 bg-amber-500/15 text-amber-300';
  if (mode === 'HOUSE_EDGE') return 'border-blue-500/35 bg-blue-500/15 text-blue-300';
  return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
}

function getGameBadgeLabel(game) {
  if (SPORTS_IDS.has(game.game_id)) return 'Sports';
  if (game.category === 'crash_fast') return 'Crash & Fast';
  if (game.category === 'card_table') return 'Cards & Table';
  if (game.category === 'prediction_wheel') return 'Prediction';
  return 'Arcade';
}

function ToggleSwitch({ checked, disabled, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-50 ${
        checked
          ? 'border-emerald-400/50 bg-emerald-500/85'
          : 'border-white/10 bg-[#1E2534]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export default function AdminGameControlSection({ socketRef, onNotify }) {
  const [games, setGames] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [colourSnap, setColourSnap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [savingAll, setSavingAll] = useState(false);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [expandedId, setExpandedId] = useState('');
  const [confirmState, setConfirmState] = useState(null);

  const hydrateDrafts = useCallback((list, colSnap) => {
    const next = {};
    for (const g of list) {
      const lt = g.liveTable;
      const isColour = g.game_id === 'colour_prediction';
      next[g.game_id] = {
        status: g.status || 'LIVE',
        min_bet: String(g.min_bet ?? 1),
        max_bet: String(g.max_bet ?? 100000),
        payout_scale_pct: String(Math.round(Number(g.payout_scale ?? 1) * 100)),
        platform_fee_pct: String(g.platform_fee_pct ?? 0),
        target_rtp: String(g.target_rtp ?? 92),
        result_mode: g.result_mode || 'AUTO_RNG',
        timerEnabled: lt ? Boolean(lt.config?.timerEnabled) : isColour,
        bettingDuration: String(
          lt ? lt.config?.bettingDuration ?? 25 : isColour ? colSnap?.roundDuration ?? 60 : 25
        ),
        lockDuration: String(lt ? lt.config?.lockDuration ?? 5 : 5),
        resultDuration: String(lt ? lt.config?.resultDuration ?? 5 : 5),
      };
    }
    setDrafts(next);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.getGameConfigs();
      const list = data.games || [];
      setGames(list);
      setColourSnap(data.colourSnap || null);
      hydrateDrafts(list, data.colourSnap || null);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [hydrateDrafts, onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Live Socket.IO updates for timed tables & colour prediction
  useEffect(() => {
    const socket = socketRef?.current;
    if (!socket) return undefined;

    const handleLiveUpdate = (snap) => {
      setGames((prev) =>
        prev.map((g) => (g.game_id === snap.gameKey ? { ...g, liveTable: snap } : g))
      );
    };
    const handleLiveTick = (tick) => {
      setGames((prev) =>
        prev.map((g) =>
          g.game_id === tick.gameKey && g.liveTable
            ? {
                ...g,
                liveTable: {
                  ...g.liveTable,
                  roundCode: tick.roundCode ?? g.liveTable.roundCode,
                  status: g.liveTable.paused ? 'PAUSED' : tick.status ?? g.liveTable.status,
                  secondsLeft: tick.secondsLeft,
                },
              }
            : g
        )
      );
    };
    const handleColour = (snap) => setColourSnap(snap);
    const handleColourTick = (tick) => {
      setColourSnap((prev) =>
        prev
          ? {
              ...prev,
              roundCode: tick.roundCode ?? prev.roundCode,
              secondsLeft: tick.secondsLeft,
              status: tick.status ?? prev.status,
              paused: Boolean(tick.paused),
            }
          : prev
      );
    };

    socket.on('admin:live_table_update', handleLiveUpdate);
    socket.on('admin:live_table_tick', handleLiveTick);
    socket.on('admin:colour_update', handleColour);
    socket.on('timer', handleColourTick);
    return () => {
      socket.off('admin:live_table_update', handleLiveUpdate);
      socket.off('admin:live_table_tick', handleLiveTick);
      socket.off('admin:colour_update', handleColour);
      socket.off('timer', handleColourTick);
    };
  }, [socketRef]);

  function setDraft(gameId, patch) {
    setDrafts((prev) => ({
      ...prev,
      [gameId]: { ...(prev[gameId] || {}), ...patch },
    }));
  }

  function buildPayload(gameId) {
    const d = drafts[gameId] || {};
    return {
      game_id: gameId,
      status: d.status === 'MAINTENANCE' ? 'MAINTENANCE' : 'LIVE',
      min_bet: Number(d.min_bet),
      max_bet: Number(d.max_bet),
      payout_scale: Math.round(Number(d.payout_scale_pct || 100)) / 100,
      platform_fee_pct: Number(d.platform_fee_pct || 0),
      target_rtp: Number(d.target_rtp || 92),
      result_mode: d.result_mode || 'AUTO_RNG',
      timerEnabled: Boolean(d.timerEnabled),
      bettingDuration: Number(d.bettingDuration || 25),
      lockDuration: Number(d.lockDuration || 5),
      resultDuration: Number(d.resultDuration || 5),
    };
  }

  async function handleSaveOne(game) {
    setSavingId(game.game_id);
    try {
      const payload = buildPayload(game.game_id);
      const res = await adminApi.updateGameConfig(game.game_id, payload);
      setGames((prev) =>
        prev.map((g) =>
          g.game_id === game.game_id
            ? {
                ...g,
                ...res.game,
                liveTable: res.liveTable !== null ? res.liveTable : g.liveTable,
              }
            : g
        )
      );
      onNotify(`Saved ${game.title}`, 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSavingId('');
    }
  }

  async function executeSaveAll() {
    setConfirmState(null);
    setSavingAll(true);
    try {
      const items = games.map((g) => buildPayload(g.game_id));
      const res = await adminApi.bulkSaveGameConfigs(items);
      onNotify(`Saved all ${res.count || items.length} games`, 'success');
      await loadAll();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSavingAll(false);
    }
  }

  async function handleQuickToggleStatus(game) {
    const nextStatus = game.status === 'LIVE' ? 'MAINTENANCE' : 'LIVE';
    setDraft(game.game_id, { status: nextStatus });
    setSavingId(game.game_id);
    try {
      const res = await adminApi.updateGameConfig(game.game_id, { status: nextStatus });
      setGames((prev) =>
        prev.map((g) =>
          g.game_id === game.game_id
            ? { ...g, ...res.game, liveTable: res.liveTable ?? g.liveTable }
            : g
        )
      );
      onNotify(
        `${game.title} is now ${nextStatus === 'LIVE' ? 'LIVE' : 'OFF (Maintenance)'}`,
        nextStatus === 'LIVE' ? 'success' : 'warning'
      );
    } catch (err) {
      setDraft(game.game_id, { status: game.status });
      onNotify(err.message, 'error');
    } finally {
      setSavingId('');
    }
  }

  async function executeLiveOverride(gameId, selection) {
    setConfirmState(null);
    setSavingId(gameId);
    try {
      if (gameId === 'colour_prediction') {
        const payload =
          selection === 'clear'
            ? { mode: 'auto' }
            : ['green', 'red', 'violet'].includes(selection)
              ? { mode: 'manual', color: selection }
              : { mode: 'manual', number: Number(selection) };
        const res = await adminApi.setColourOverride(payload);
        setColourSnap((prev) =>
          prev ? { ...prev, mode: res.mode, manualOverride: res.manualOverride } : prev
        );
        onNotify(
          selection === 'clear' ? 'Override cleared' : `Forced ${String(selection).toUpperCase()}`,
          'success'
        );
      } else {
        const res = await adminApi.overrideLiveTableResult(gameId, selection);
        setGames((prev) =>
          prev.map((g) => (g.game_id === gameId ? { ...g, liveTable: res.table } : g))
        );
        onNotify(
          selection === 'clear'
            ? 'Manual override cleared'
            : `Forced next result: ${String(selection).toUpperCase()}`,
          'success'
        );
      }
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSavingId('');
    }
  }

  async function executeNextRound(gameId) {
    setConfirmState(null);
    setSavingId(gameId);
    try {
      const res = await adminApi.forceLiveTableNextRound(gameId);
      setGames((prev) =>
        prev.map((g) => (g.game_id === gameId ? { ...g, liveTable: res.table } : g))
      );
      onNotify('Round Skipped', 'info');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSavingId('');
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games.filter((g) => {
      if (category === 'timed' && !g.isTimedLive) return false;
      if (category === 'crash_fast' && g.category !== 'crash_fast') return false;
      if (category === 'card_table' && g.category !== 'card_table') return false;
      if (category === 'sports' && !SPORTS_IDS.has(g.game_id)) return false;
      if (
        category === 'arcade' &&
        (SPORTS_IDS.has(g.game_id) ||
          g.category === 'crash_fast' ||
          g.category === 'card_table')
      ) {
        return false;
      }
      if (q && !g.title.toLowerCase().includes(q) && !g.game_id.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [games, category, search]);

  const liveCount = games.filter((g) => g.status === 'LIVE').length;
  const offCount = games.length - liveCount;

  return (
    <div className="animate-fade-in-up space-y-4">
      {/* Sticky Search & Category Filter Toolbar */}
      <div className="sticky top-[calc(53px+env(safe-area-inset-top,0px))] z-20 -mx-3 border-b border-white/[0.06] bg-[#0B0E14]/95 px-3 py-3 backdrop-blur-md sm:-mx-5 sm:px-5 lg:top-[61px]">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#E11D48]" />
              <span className="text-sm font-bold text-white">
                Game Registry <span className="tabular-nums text-slate-400">({games.length})</span>
              </span>
              <span className="tabular-nums rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                {liveCount} Live
              </span>
              {offCount > 0 && (
                <span className="tabular-nums rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                  {offCount} Off
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={loadAll}
                disabled={loading}
                className="btn-subtle inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Reload</span>
              </button>
              <button
                type="button"
                disabled={savingAll || games.length === 0}
                onClick={() =>
                  setConfirmState({
                    title: 'Save All 24 Games?',
                    message:
                      'This will persist all current draft edits (limits, fees, modes, timers) to PostgreSQL.',
                    confirmLabel: 'Save All',
                    variant: 'success',
                    onConfirm: executeSaveAll,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-[#05150E] transition hover:bg-emerald-400 active:scale-95 disabled:opacity-50"
              >
                {savingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save All
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search games by name or ID..."
                className="w-full rounded-xl border border-white/[0.08] bg-[#121721] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 outline-none transition focus:border-[#E11D48]/60"
              />
            </div>

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {CATEGORY_FILTERS.map((f) => {
                const active = category === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setCategory(f.id)}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-semibold transition active:scale-95 ${
                      active
                        ? 'bg-[#E11D48] text-white'
                        : 'border border-white/[0.06] bg-[#121721] text-slate-400 hover:border-white/15 hover:text-white'
                    }`}
                  >
                    {f.id === 'all' ? `All (${games.length})` : f.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Game Rows */}
      {loading && games.length === 0 ? (
        <ListSkeleton rows={8} />
      ) : filtered.length === 0 ? (
        <div className="cmd-card rounded-2xl p-10 text-center text-xs text-slate-400">
          No games match your filter.
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((g) => {
            const d = drafts[g.game_id] || {};
            const isExpanded = expandedId === g.game_id;
            const isBusy = savingId === g.game_id || savingAll;
            const isLive = g.status === 'LIVE';
            const lt = g.liveTable;
            const isColour = g.game_id === 'colour_prediction';
            const stats = g.stats || {};
            const net = Number(stats.netProfitLoss || 0);
            const liveSeconds = lt
              ? Math.max(0, lt.secondsLeft ?? 0)
              : isColour && colourSnap
                ? Math.max(0, colourSnap.secondsLeft ?? 0)
                : null;
            const livePhase = lt ? lt.status : isColour && colourSnap ? colourSnap.status : null;

            return (
              <div
                key={g.game_id}
                className={`cmd-card overflow-hidden rounded-2xl transition ${
                  isExpanded ? 'border-white/[0.14]' : ''
                }`}
              >
                {/* Collapsed Row */}
                <div className="flex items-center justify-between gap-2 px-3.5 py-3 sm:px-4">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <ToggleSwitch
                      checked={isLive}
                      disabled={isBusy}
                      label={`Toggle ${g.title}`}
                      onChange={() => handleQuickToggleStatus(g)}
                    />
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? '' : g.game_id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-white">{g.title}</span>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${getModeBadgeClass(
                            g.result_mode
                          )}`}
                        >
                          {String(g.result_mode || 'AUTO_RNG').replace('_', ' ')}
                        </span>
                        <span className="hidden rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-slate-400 sm:inline">
                          {getGameBadgeLabel(g)}
                        </span>
                        {liveSeconds !== null && (
                          <span
                            className={`tabular-nums inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                              livePhase === 'LOCKED'
                                ? 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                            }`}
                          >
                            <Clock className="h-2.5 w-2.5" />
                            {liveSeconds}s
                          </span>
                        )}
                      </div>
                      <div className="tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
                        <span>
                          ₹{g.min_bet}–₹{Number(g.max_bet).toLocaleString()}
                        </span>
                        <span className="hidden sm:inline">• RTP {g.target_rtp}%</span>
                        <span className="hidden md:inline">• Fee {g.platform_fee_pct}%</span>
                        <span className={net >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          • P/L {net >= 0 ? '+' : ''}₹{formatMoney(net)}
                        </span>
                      </div>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? '' : g.game_id)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-95 ${
                      isExpanded
                        ? 'bg-[#E11D48] text-white'
                        : 'border border-white/[0.08] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="hidden sm:inline">
                      {isExpanded ? 'Close' : 'Edit / Control'}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {/* Expanded Control Area */}
                {isExpanded && (
                  <div className="space-y-4 border-t border-white/[0.06] bg-[#0B0E14]/70 p-4">
                    {/* Quick Stats Strip */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-xl border border-white/[0.06] bg-[#121721] px-3 py-2.5">
                        <div className="text-[10px] font-medium text-slate-400">Total Bets</div>
                        <div className="tabular-nums mt-0.5 text-sm font-bold text-white">
                          {stats.totalBets || 0}
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-[#121721] px-3 py-2.5">
                        <div className="text-[10px] font-medium text-slate-400">Win Rate</div>
                        <div className="tabular-nums mt-0.5 text-sm font-bold text-emerald-400">
                          {stats.actualWinRate ?? 0}%
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-[#121721] px-3 py-2.5">
                        <div className="text-[10px] font-medium text-slate-400">Actual RTP</div>
                        <div className="tabular-nums mt-0.5 text-sm font-bold text-blue-400">
                          {stats.actualRtp ?? 0}%
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-[#121721] px-3 py-2.5">
                        <div className="text-[10px] font-medium text-slate-400">House P/L</div>
                        <div
                          className={`tabular-nums mt-0.5 text-sm font-bold ${
                            net >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {net >= 0 ? '+' : ''}₹{formatMoney(net)}
                        </div>
                      </div>
                    </div>

                    {/* Stake Limits & Payout Controls */}
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                      <label className="rounded-xl border border-white/[0.07] bg-[#121721] px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Min Bet (₹)
                        <input
                          type="number"
                          min="1"
                          value={d.min_bet ?? 1}
                          onChange={(e) => setDraft(g.game_id, { min_bet: e.target.value })}
                          className="tabular-nums mt-1 w-full bg-transparent text-sm font-bold text-white outline-none"
                        />
                      </label>
                      <label className="rounded-xl border border-white/[0.07] bg-[#121721] px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Max Bet (₹)
                        <input
                          type="number"
                          min="1"
                          value={d.max_bet ?? 100000}
                          onChange={(e) => setDraft(g.game_id, { max_bet: e.target.value })}
                          className="tabular-nums mt-1 w-full bg-transparent text-sm font-bold text-white outline-none"
                        />
                      </label>
                      <label className="rounded-xl border border-white/[0.07] bg-[#121721] px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Multiplier Scale %
                        <input
                          type="number"
                          min="50"
                          max="120"
                          value={d.payout_scale_pct ?? 100}
                          onChange={(e) =>
                            setDraft(g.game_id, { payout_scale_pct: e.target.value })
                          }
                          className="tabular-nums mt-1 w-full bg-transparent text-sm font-bold text-emerald-400 outline-none"
                        />
                      </label>
                      <label className="rounded-xl border border-white/[0.07] bg-[#121721] px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Platform Fee %
                        <input
                          type="number"
                          min="0"
                          max="25"
                          step="0.5"
                          value={d.platform_fee_pct ?? 0}
                          onChange={(e) =>
                            setDraft(g.game_id, { platform_fee_pct: e.target.value })
                          }
                          className="tabular-nums mt-1 w-full bg-transparent text-sm font-bold text-amber-400 outline-none"
                        />
                      </label>
                      <label className="col-span-2 rounded-xl border border-white/[0.07] bg-[#121721] px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:col-span-1">
                        Target RTP / Edge %
                        <input
                          type="number"
                          min="50"
                          max="98"
                          value={d.target_rtp ?? 92}
                          onChange={(e) => setDraft(g.game_id, { target_rtp: e.target.value })}
                          className="tabular-nums mt-1 w-full bg-transparent text-sm font-bold text-blue-400 outline-none"
                        />
                      </label>
                    </div>

                    {/* Result Mode Segmented Switch */}
                    <div className="flex flex-col gap-2.5 rounded-xl border border-white/[0.07] bg-[#121721] p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="text-xs font-bold text-white">Result Mode</div>
                        <div className="text-[11px] text-slate-400">
                          Choose RNG fairness, target RTP edge, or manual override.
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#0B0E14] p-1">
                        {MODE_OPTIONS.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setDraft(g.game_id, { result_mode: m.id })}
                            className={`rounded-lg px-2.5 py-1.5 font-mono text-[10px] font-bold transition ${
                              d.result_mode === m.id
                                ? m.id === 'MANUAL'
                                  ? 'bg-amber-500 text-[#1C1202]'
                                  : m.id === 'HOUSE_EDGE'
                                    ? 'bg-blue-500 text-white'
                                    : 'bg-emerald-500 text-[#05150E]'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Live Round Timers & Force Result Controls */}
                    {g.isTimedLive && (
                      <div className="space-y-3 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Clock className="h-4 w-4 text-emerald-400" />
                            <span className="text-xs font-bold text-white">
                              Live Round Timer Controls
                            </span>
                            {lt && (
                              <span className="tabular-nums rounded-md bg-[#0B0E14] px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                                #{lt.roundCode} • {lt.status} • {Math.max(0, lt.secondsLeft ?? 0)}s
                              </span>
                            )}
                          </div>

                          {lt && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleQuickToggleStatus(g)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/25"
                              >
                                {isLive ? (
                                  <>
                                    <Pause className="h-3 w-3" /> Pause
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3 w-3" /> Resume
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmState({
                                    title: `Skip Round — ${g.title}?`,
                                    message:
                                      'This immediately forces the live table to advance to the next phase/round.',
                                    confirmLabel: 'Skip Round',
                                    variant: 'warning',
                                    onConfirm: () => executeNextRound(g.game_id),
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/15 px-2.5 py-1.5 text-[11px] font-bold text-blue-300 transition hover:bg-blue-500/25"
                              >
                                <FastForward className="h-3 w-3" /> Skip Round
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3 py-2">
                            <span className="text-[11px] font-semibold text-slate-300">Timer</span>
                            <ToggleSwitch
                              checked={Boolean(d.timerEnabled)}
                              label="Enable Timer"
                              onChange={() =>
                                setDraft(g.game_id, { timerEnabled: !d.timerEnabled })
                              }
                            />
                          </div>
                          <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3 py-1.5 text-[9px] font-semibold uppercase text-slate-400">
                            Bet (s)
                            <input
                              type="number"
                              min="10"
                              max="180"
                              value={d.bettingDuration ?? 25}
                              onChange={(e) =>
                                setDraft(g.game_id, { bettingDuration: e.target.value })
                              }
                              className="tabular-nums w-full bg-transparent text-xs font-bold text-white outline-none"
                            />
                          </label>
                          <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3 py-1.5 text-[9px] font-semibold uppercase text-slate-400">
                            Lock (s)
                            <input
                              type="number"
                              min="2"
                              max="20"
                              value={d.lockDuration ?? 5}
                              onChange={(e) =>
                                setDraft(g.game_id, { lockDuration: e.target.value })
                              }
                              className="tabular-nums w-full bg-transparent text-xs font-bold text-amber-400 outline-none"
                            />
                          </label>
                          <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3 py-1.5 text-[9px] font-semibold uppercase text-slate-400">
                            Result (s)
                            <input
                              type="number"
                              min="3"
                              max="20"
                              value={d.resultDuration ?? 5}
                              onChange={(e) =>
                                setDraft(g.game_id, { resultDuration: e.target.value })
                              }
                              className="tabular-nums w-full bg-transparent text-xs font-bold text-blue-400 outline-none"
                            />
                          </label>
                        </div>

                        {/* Live Bet Totals & Force Result */}
                        {lt && (
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap gap-1.5">
                              {(lt.options || []).map((opt) => {
                                const st = lt.distribution?.[opt.id] || { count: 0, amount: 0 };
                                return (
                                  <span
                                    key={opt.id}
                                    className="tabular-nums rounded-lg border border-white/[0.07] bg-[#0B0E14] px-2.5 py-1 text-[11px] text-slate-200"
                                  >
                                    <span className="font-semibold text-white">{opt.label}</span>:{' '}
                                    ₹{formatMoney(st.amount)} ({st.count})
                                  </span>
                                );
                              })}
                            </div>

                            {d.result_mode === 'MANUAL' && (
                              <div className="space-y-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3">
                                <div className="flex items-center justify-between">
                                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-amber-300">
                                    <Zap className="h-3.5 w-3.5" />
                                    Force Next Result
                                  </span>
                                  {lt.manualOverride?.selection && (
                                    <button
                                      type="button"
                                      onClick={() => executeLiveOverride(g.game_id, 'clear')}
                                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-0.5 text-[10px] font-semibold text-slate-200"
                                    >
                                      <Shuffle className="h-3 w-3" /> Clear
                                    </button>
                                  )}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {(lt.manualChoices || []).map((c) => {
                                    const active = lt.manualOverride?.selection === c.id;
                                    return (
                                      <button
                                        key={c.id}
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          setConfirmState({
                                            title: `Force Result: ${c.label}?`,
                                            message: `Upcoming round #${lt.roundCode} on ${g.title} will be locked to "${c.label}". This action is logged.`,
                                            confirmLabel: `Force ${c.label}`,
                                            variant: 'warning',
                                            onConfirm: () => executeLiveOverride(g.game_id, c.id),
                                          })
                                        }
                                        className={`rounded-xl px-3.5 py-2 text-xs font-bold uppercase transition active:scale-95 ${
                                          active
                                            ? 'bg-amber-400 text-[#1C1202]'
                                            : 'border border-amber-500/35 bg-[#0B0E14] text-amber-200 hover:bg-amber-500/20'
                                        }`}
                                      >
                                        Force {c.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {isColour && colourSnap && (
                          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/20 bg-[#0B0E14] p-2.5">
                            <span className="tabular-nums font-mono text-[11px] text-slate-300">
                              #{colourSnap.roundCode} • {Math.max(0, colourSnap.secondsLeft ?? 0)}s
                            </span>
                            {['green', 'violet', 'red'].map((c) => (
                              <button
                                key={c}
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmState({
                                    title: `Force Colour: ${c.toUpperCase()}?`,
                                    message: `Forces Colour Prediction round #${colourSnap.roundCode} to settle on ${c.toUpperCase()}.`,
                                    confirmLabel: `Force ${c.toUpperCase()}`,
                                    variant: 'warning',
                                    onConfirm: () => executeLiveOverride('colour_prediction', c),
                                  })
                                }
                                className="rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-bold uppercase text-white transition hover:border-amber-400/50"
                              >
                                Force {c}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSaveOne(g)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-[#05150E] transition hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-60 sm:w-auto"
                      >
                        {savingId === g.game_id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Save className="h-4 w-4" />
                        )}
                        Save {g.title}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        onCancel={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
      />
    </div>
  );
}
