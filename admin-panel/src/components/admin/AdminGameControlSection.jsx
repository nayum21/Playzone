import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  FastForward,
  History,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Save,
  Search,
  Shuffle,
  SlidersHorizontal,
} from 'lucide-react';
import { adminApi, formatMoney } from '../../api/client';

const CATEGORY_FILTERS = [
  { id: 'all', label: 'All (24)' },
  { id: 'timed', label: 'Timed Live' },
  { id: 'crash_fast', label: 'Crash & Fast' },
  { id: 'card_table', label: 'Cards & Table' },
  { id: 'prediction_wheel', label: 'Prediction & Wheel' },
  { id: 'arcade_sports', label: 'Sports & Arcade' },
];

const MODE_OPTIONS = [
  { id: 'AUTO_RNG', label: 'AUTO RNG' },
  { id: 'HOUSE_EDGE', label: 'HOUSE EDGE' },
  { id: 'MANUAL', label: 'MANUAL' },
];

const CATEGORY_LABELS = {
  crash_fast: 'Crash & Fast',
  card_table: 'Card & Table',
  prediction_wheel: 'Prediction & Wheel',
  arcade_sports: 'Arcade & Sports',
};

export default function AdminGameControlSection({ socketRef, onNotify }) {
  const [games, setGames] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [auditLogs, setAuditLogs] = useState([]);
  const [colourSnap, setColourSnap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [savingAll, setSavingAll] = useState(false);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [expandedId, setExpandedId] = useState('dragon_tiger');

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
      setAuditLogs(data.auditLogs || []);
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

  // Live socket updates for timed tables & colour prediction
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

    socket.on('admin:live_table_update', handleLiveUpdate);
    socket.on('admin:live_table_tick', handleLiveTick);
    socket.on('admin:colour_update', handleColour);
    return () => {
      socket.off('admin:live_table_update', handleLiveUpdate);
      socket.off('admin:live_table_tick', handleLiveTick);
      socket.off('admin:colour_update', handleColour);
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
      onNotify(`Saved: ${game.title}`, 'success');
      adminApi.getAuditLogs(30).then((r) => setAuditLogs(r.logs || [])).catch(() => {});
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSavingId('');
    }
  }

  async function handleSaveAll() {
    setSavingAll(true);
    try {
      const items = games.map((g) => buildPayload(g.game_id));
      const res = await adminApi.bulkSaveGameConfigs(items);
      onNotify(`Saved all ${res.count || items.length} games to PostgreSQL!`, 'success');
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
      onNotify(`${game.title} set to ${nextStatus}.`, 'success');
    } catch (err) {
      setDraft(game.game_id, { status: game.status });
      onNotify(err.message, 'error');
    } finally {
      setSavingId('');
    }
  }

  async function handleLiveOverride(gameId, selection) {
    setSavingId(gameId);
    try {
      if (gameId === 'colour_prediction') {
        const payload =
          selection === 'clear'
            ? { mode: 'auto' }
            : ['green', 'red', 'violet'].includes(selection)
              ? { mode: 'manual', color: selection }
              : { mode: 'manual', number: Number(selection) };
        await adminApi.setColourOverride(payload);
        onNotify('Colour Prediction override updated.', 'success');
      } else {
        const res = await adminApi.overrideLiveTableResult(gameId, selection);
        setGames((prev) =>
          prev.map((g) => (g.game_id === gameId ? { ...g, liveTable: res.table } : g))
        );
        onNotify(
          selection === 'clear'
            ? 'Manual override cleared.'
            : `Forced next result: ${selection.toUpperCase()}`,
          'success'
        );
      }
      adminApi.getAuditLogs(30).then((r) => setAuditLogs(r.logs || [])).catch(() => {});
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSavingId('');
    }
  }

  async function handleNextRound(gameId) {
    setSavingId(gameId);
    try {
      const res = await adminApi.forceLiveTableNextRound(gameId);
      setGames((prev) =>
        prev.map((g) => (g.game_id === gameId ? { ...g, liveTable: res.table } : g))
      );
      onNotify(`${res.table.title} advanced to ${res.table.status}.`, 'success');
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
      if (category !== 'all' && category !== 'timed' && g.category !== category) return false;
      if (q && !g.title.toLowerCase().includes(q) && !g.game_id.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [games, category, search]);

  const liveCount = games.filter((g) => g.status === 'LIVE').length;

  return (
    <div className="animate-fade-in-up space-y-4">
      {/* Top Toolbar */}
      <section className="glass-card space-y-3 rounded-3xl border-[#2A161A] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
              <SlidersHorizontal className="h-4 w-4 text-[#FF2E4D]" />
              All Games Control ({games.length} / 24 Games)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {liveCount} Live • {games.length - liveCount} Maintenance — persisted permanently in PostgreSQL <code className="font-mono text-emerald-300">game_configs</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0E14] px-3 py-2 text-xs font-bold text-slate-200 hover:border-white/25"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Reload
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={savingAll || games.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2 text-xs font-extrabold text-[#06120D] disabled:opacity-60"
            >
              {savingAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save All ({games.length})
            </button>
          </div>
        </div>

        {/* Search + Category Filter Pills */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search any of 24 games..."
              className="w-full rounded-xl border border-white/10 bg-[#0B0E14] py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-emerald-400/50"
            />
          </div>
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CATEGORY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCategory(f.id)}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold transition ${
                  category === f.id
                    ? 'bg-[#E11D48] text-white'
                    : 'border border-white/10 bg-[#0B0E14] text-slate-400 hover:text-white'
                }`}
              >
                {f.id === 'all' ? `All (${games.length})` : f.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Expandable Game Cards */}
      {loading && games.length === 0 ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Loading 24-game registry...
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((g) => {
            const d = drafts[g.game_id] || {};
            const isExpanded = expandedId === g.game_id;
            const isBusy = savingId === g.game_id || savingAll;
            const isLive = g.status === 'LIVE';
            const lt = g.liveTable;
            const stats = g.stats || {};
            const net = Number(stats.netProfitLoss || 0);

            return (
              <div
                key={g.game_id}
                className="glass-card overflow-hidden rounded-2xl border-white/[0.08]"
              >
                {/* Collapsed Summary Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? '' : g.game_id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <div
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        isLive ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-extrabold text-white">
                          {g.title}
                        </span>
                        <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                          {CATEGORY_LABELS[g.category] || g.category}
                        </span>
                        {g.isTimedLive && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-300">
                            <Clock className="h-2.5 w-2.5" />
                            Timed Live
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                        ₹{g.min_bet}–₹{Number(g.max_bet).toLocaleString()} • Scale{' '}
                        {Math.round(Number(g.payout_scale) * 100)}% • Fee {g.platform_fee_pct}% •{' '}
                        Mode: {g.result_mode} • P/L:{' '}
                        <span className={net >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                          {net >= 0 ? '+' : ''}
                          {formatMoney(net)}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleQuickToggleStatus(g)}
                      className={`rounded-lg px-2.5 py-1.5 font-mono text-[10px] font-extrabold uppercase transition ${
                        isLive
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                          : 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/35'
                      }`}
                    >
                      {isLive ? 'LIVE' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? '' : g.game_id)}
                      className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 hover:text-white"
                      aria-label="Toggle details"
                    >
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Expanded Control Drawer */}
                {isExpanded && (
                  <div className="space-y-4 border-t border-white/[0.07] bg-[#0B0E14]/65 p-4">
                    {/* Stats Strip */}
                    <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-2">
                        <div className="text-[9px] uppercase text-slate-500">Total Bets</div>
                        <div className="font-mono text-xs font-extrabold text-white">
                          {stats.totalBets || 0}
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-2">
                        <div className="text-[9px] uppercase text-slate-500">Win Rate</div>
                        <div className="font-mono text-xs font-extrabold text-emerald-300">
                          {stats.actualWinRate ?? 0}%
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-2">
                        <div className="text-[9px] uppercase text-slate-500">Actual RTP</div>
                        <div className="font-mono text-xs font-extrabold text-sky-300">
                          {stats.actualRtp ?? 0}%
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-2">
                        <div className="text-[9px] uppercase text-slate-500">House P/L</div>
                        <div
                          className={`font-mono text-xs font-extrabold ${
                            net >= 0 ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {net >= 0 ? '+' : ''}
                          {formatMoney(net)}
                        </div>
                      </div>
                    </div>

                    {/* Editable Fields */}
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                      <label className="rounded-xl border border-white/10 bg-[#111520] px-3 py-2 text-[10px] font-bold uppercase text-slate-400">
                        Min Bet (₹)
                        <input
                          type="number"
                          min="1"
                          value={d.min_bet ?? 1}
                          onChange={(e) => setDraft(g.game_id, { min_bet: e.target.value })}
                          className="mt-1 w-full bg-transparent font-mono text-sm font-extrabold text-white outline-none"
                        />
                      </label>
                      <label className="rounded-xl border border-white/10 bg-[#111520] px-3 py-2 text-[10px] font-bold uppercase text-slate-400">
                        Max Bet (₹)
                        <input
                          type="number"
                          min="1"
                          value={d.max_bet ?? 100000}
                          onChange={(e) => setDraft(g.game_id, { max_bet: e.target.value })}
                          className="mt-1 w-full bg-transparent font-mono text-sm font-extrabold text-white outline-none"
                        />
                      </label>
                      <label className="rounded-xl border border-white/10 bg-[#111520] px-3 py-2 text-[10px] font-bold uppercase text-slate-400">
                        Payout Scale %
                        <input
                          type="number"
                          min="50"
                          max="120"
                          value={d.payout_scale_pct ?? 100}
                          onChange={(e) =>
                            setDraft(g.game_id, { payout_scale_pct: e.target.value })
                          }
                          className="mt-1 w-full bg-transparent font-mono text-sm font-extrabold text-emerald-300 outline-none"
                        />
                      </label>
                      <label className="rounded-xl border border-white/10 bg-[#111520] px-3 py-2 text-[10px] font-bold uppercase text-slate-400">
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
                          className="mt-1 w-full bg-transparent font-mono text-sm font-extrabold text-amber-300 outline-none"
                        />
                      </label>
                      <label className="col-span-2 rounded-xl border border-white/10 bg-[#111520] px-3 py-2 text-[10px] font-bold uppercase text-slate-400 sm:col-span-1">
                        Target RTP %
                        <input
                          type="number"
                          min="50"
                          max="98"
                          value={d.target_rtp ?? 92}
                          onChange={(e) => setDraft(g.game_id, { target_rtp: e.target.value })}
                          className="mt-1 w-full bg-transparent font-mono text-sm font-extrabold text-sky-300 outline-none"
                        />
                      </label>
                    </div>

                    {/* Result Mode Switch */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#111520] px-3 py-2.5">
                      <span className="text-[11px] font-bold uppercase text-slate-300">
                        Result Mode
                      </span>
                      <div className="flex items-center gap-1">
                        {MODE_OPTIONS.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setDraft(g.game_id, { result_mode: m.id })}
                            className={`rounded-lg px-2.5 py-1 font-mono text-[10px] font-extrabold transition ${
                              d.result_mode === m.id
                                ? 'bg-[#E11D48] text-white'
                                : 'bg-white/[0.05] text-slate-400 hover:text-white'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Timer Controls for Timed Live Tables */}
                    {g.isTimedLive && (
                      <div className="space-y-3 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.04] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-emerald-300">
                            <Clock className="h-3.5 w-3.5" />
                            Live Round Timer Controls
                          </span>
                          {lt && (
                            <div className="flex items-center gap-2 font-mono text-[11px] text-white">
                              <span>
                                #{lt.roundCode} • {lt.status} ({lt.secondsLeft}s)
                              </span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleQuickToggleStatus(g)}
                                className="rounded-lg border border-white/15 bg-white/[0.06] p-1 text-amber-300"
                                title={isLive ? 'Pause' : 'Resume'}
                              >
                                {isLive ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleNextRound(g.game_id)}
                                className="rounded-lg border border-sky-400/35 bg-sky-500/15 p-1 text-sky-300"
                                title="Skip to Next Round"
                              >
                                <FastForward className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft(g.game_id, { timerEnabled: !d.timerEnabled })
                            }
                            className={`rounded-lg py-2 font-mono text-[10px] font-extrabold uppercase ${
                              d.timerEnabled
                                ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/40'
                                : 'bg-slate-700/60 text-slate-300'
                            }`}
                          >
                            Timer: {d.timerEnabled ? 'ON' : 'OFF'}
                          </button>
                          <label className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1 text-[9px] font-bold uppercase text-slate-400">
                            Bet (s)
                            <input
                              type="number"
                              min="10"
                              max="180"
                              value={d.bettingDuration ?? 25}
                              onChange={(e) =>
                                setDraft(g.game_id, { bettingDuration: e.target.value })
                              }
                              className="w-full bg-transparent font-mono text-xs font-extrabold text-white outline-none"
                            />
                          </label>
                          <label className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1 text-[9px] font-bold uppercase text-slate-400">
                            Lock (s)
                            <input
                              type="number"
                              min="2"
                              max="20"
                              value={d.lockDuration ?? 5}
                              onChange={(e) =>
                                setDraft(g.game_id, { lockDuration: e.target.value })
                              }
                              className="w-full bg-transparent font-mono text-xs font-extrabold text-amber-300 outline-none"
                            />
                          </label>
                          <label className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1 text-[9px] font-bold uppercase text-slate-400">
                            Result (s)
                            <input
                              type="number"
                              min="3"
                              max="20"
                              value={d.resultDuration ?? 5}
                              onChange={(e) =>
                                setDraft(g.game_id, { resultDuration: e.target.value })
                              }
                              className="w-full bg-transparent font-mono text-xs font-extrabold text-sky-300 outline-none"
                            />
                          </label>
                        </div>

                        {/* Live Bet Totals + Manual Override */}
                        {lt && (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1.5">
                              {(lt.options || []).map((opt) => {
                                const st = lt.distribution?.[opt.id] || { count: 0, amount: 0 };
                                return (
                                  <span
                                    key={opt.id}
                                    className="rounded-lg border border-white/10 bg-[#0B0E14] px-2 py-1 font-mono text-[10px] text-slate-200"
                                  >
                                    {opt.label}: ₹{formatMoney(st.amount)} ({st.count})
                                  </span>
                                );
                              })}
                            </div>
                            {d.result_mode === 'MANUAL' && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {(lt.manualChoices || []).map((c) => (
                                  <button
                                    key={c.id}
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleLiveOverride(g.game_id, c.id)}
                                    className={`rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                                      lt.manualOverride?.selection === c.id
                                        ? 'bg-amber-400 text-[#1D1303]'
                                        : 'border border-white/15 bg-white/[0.06] text-white'
                                    }`}
                                  >
                                    Force {c.label}
                                  </button>
                                ))}
                                {lt.manualOverride?.selection && (
                                  <button
                                    type="button"
                                    onClick={() => handleLiveOverride(g.game_id, 'clear')}
                                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[10px] text-slate-300"
                                  >
                                    <Shuffle className="h-3 w-3" /> Clear
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {g.game_id === 'colour_prediction' && colourSnap && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="font-mono text-slate-300">
                              #{colourSnap.roundCode} • {colourSnap.secondsLeft}s left
                            </span>
                            {['green', 'violet', 'red'].map((c) => (
                              <button
                                key={c}
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleLiveOverride('colour_prediction', c)}
                                className="rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 font-bold uppercase text-white hover:border-amber-400/50"
                              >
                                Force {c}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSaveOne(g)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 py-2.5 text-xs font-extrabold text-[#06120D] transition hover:brightness-110 disabled:opacity-60"
                    >
                      {savingId === g.game_id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      Save {g.title}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Audit Log */}
      <section className="glass-card rounded-3xl border-[#2A161A] p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <History className="h-4 w-4 text-emerald-400" />
            Admin Game Control Audit Log
          </h3>
          <span className="font-mono text-[11px] text-slate-400">{auditLogs.length} recent</span>
        </div>
        {auditLogs.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">No changes logged yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
            <table className="w-full min-w-[500px] text-left text-xs">
              <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2">Game</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Admin</th>
                  <th className="px-3 py-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="px-3 py-2 font-mono font-bold text-emerald-300">
                      {log.game_key || 'all'}
                    </td>
                    <td className="px-3 py-2 text-white">{log.action}</td>
                    <td className="px-3 py-2 text-slate-300">{log.admin_username || 'system'}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[11px] text-slate-400">
                      {new Date(log.created_at).toLocaleString([], {
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
