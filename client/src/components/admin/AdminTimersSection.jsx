import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  FastForward,
  History,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
} from 'lucide-react';
import { adminApi, formatMoney } from '../../api/client';

const MODE_OPTIONS = [
  { id: 'AUTO_RNG', label: 'AUTO RNG' },
  { id: 'HOUSE_EDGE', label: 'HOUSE EDGE' },
  { id: 'MANUAL', label: 'MANUAL' },
];

function statusBadge(status, paused) {
  if (paused || status === 'PAUSED') return 'border-amber-400/40 bg-amber-500/15 text-amber-300';
  if (status === 'BETTING') return 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300';
  if (status === 'LOCKED') return 'border-rose-400/45 bg-rose-500/20 text-rose-200';
  return 'border-sky-400/40 bg-sky-500/15 text-sky-200';
}

export default function AdminTimersSection({ socketRef, onNotify }) {
  const [tables, setTables] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');

  const syncDrafts = useCallback((list) => {
    const next = {};
    for (const t of list) {
      next[t.gameKey] = {
        timerEnabled: Boolean(t.config?.timerEnabled),
        bettingDuration: String(t.config?.bettingDuration ?? 25),
        lockDuration: String(t.config?.lockDuration ?? 5),
        resultDuration: String(t.config?.resultDuration ?? 5),
        mode: t.config?.mode || 'AUTO_RNG',
        targetRtp: String(t.config?.targetRtp ?? 92),
      };
    }
    setDrafts(next);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.getLiveTables();
      setTables(data.tables || []);
      setAuditLogs(data.auditLogs || []);
      syncDrafts(data.tables || []);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify, syncDrafts]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Real-time countdown & bet distribution updates over admin socket room
  useEffect(() => {
    const socket = socketRef?.current;
    if (!socket) return undefined;

    const handleUpdate = (snap) => {
      setTables((prev) => prev.map((t) => (t.gameKey === snap.gameKey ? snap : t)));
    };
    const handleTick = (tick) => {
      setTables((prev) =>
        prev.map((t) =>
          t.gameKey === tick.gameKey
            ? {
                ...t,
                roundCode: tick.roundCode ?? t.roundCode,
                status: t.paused ? 'PAUSED' : tick.status ?? t.status,
                secondsLeft: tick.secondsLeft,
              }
            : t
        )
      );
    };

    socket.on('admin:live_table_update', handleUpdate);
    socket.on('admin:live_table_tick', handleTick);
    return () => {
      socket.off('admin:live_table_update', handleUpdate);
      socket.off('admin:live_table_tick', handleTick);
    };
  }, [socketRef]);

  function updateDraft(gameKey, patch) {
    setDrafts((prev) => ({
      ...prev,
      [gameKey]: { ...(prev[gameKey] || {}), ...patch },
    }));
  }

  async function saveConfig(gameKey, extraPatch = {}) {
    const d = drafts[gameKey] || {};
    setBusyKey(gameKey);
    try {
      const res = await adminApi.updateLiveTableConfig(gameKey, {
        timerEnabled: d.timerEnabled,
        bettingDuration: Number(d.bettingDuration),
        lockDuration: Number(d.lockDuration),
        resultDuration: Number(d.resultDuration),
        mode: d.mode,
        targetRtp: Number(d.targetRtp),
        ...extraPatch,
      });
      setTables((prev) => prev.map((t) => (t.gameKey === gameKey ? res.table : t)));
      updateDraft(gameKey, {
        timerEnabled: res.table.config.timerEnabled,
        bettingDuration: String(res.table.config.bettingDuration),
        lockDuration: String(res.table.config.lockDuration),
        resultDuration: String(res.table.config.resultDuration),
        mode: res.table.config.mode,
        targetRtp: String(res.table.config.targetRtp),
      });
      onNotify(`${res.table.title} timer settings saved to DB.`, 'success');
      adminApi.getAuditLogs(30).then((r) => setAuditLogs(r.logs || [])).catch(() => {});
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusyKey('');
    }
  }

  async function handleOverride(gameKey, selection) {
    setBusyKey(gameKey);
    try {
      const res = await adminApi.overrideLiveTableResult(gameKey, selection);
      setTables((prev) => prev.map((t) => (t.gameKey === gameKey ? res.table : t)));
      onNotify(
        selection === 'clear'
          ? 'Manual override cleared.'
          : `Next result forced to ${selection.toUpperCase()}.`,
        'success'
      );
      adminApi.getAuditLogs(30).then((r) => setAuditLogs(r.logs || [])).catch(() => {});
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusyKey('');
    }
  }

  async function handleNextRound(gameKey) {
    setBusyKey(gameKey);
    try {
      const res = await adminApi.forceLiveTableNextRound(gameKey);
      setTables((prev) => prev.map((t) => (t.gameKey === gameKey ? res.table : t)));
      onNotify(`${res.table.title}: moved to ${res.table.status}.`, 'success');
      adminApi.getAuditLogs(30).then((r) => setAuditLogs(r.logs || [])).catch(() => {});
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBusyKey('');
    }
  }

  return (
    <div className="animate-fade-in-up space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
            <SlidersHorizontal className="h-4 w-4 text-[#FF2E4D]" />
            Game Timers &amp; Controls
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Configure live countdown durations, Timer ON/OFF, Result Mode (AUTO RNG / HOUSE EDGE / MANUAL), and force upcoming results. Persisted in PostgreSQL <code className="font-mono text-emerald-300">app_settings</code>.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2A161A] bg-[#150F11] px-3 py-2 text-xs font-bold text-white hover:border-[#FF2E4D]/50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Reload
        </button>
      </div>

      {loading && tables.length === 0 ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
          Loading live round tables...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {tables.map((t) => {
            const d = drafts[t.gameKey] || {};
            const isBusy = busyKey === t.gameKey;
            const forced = t.manualOverride?.selection;

            return (
              <section
                key={t.gameKey}
                className="glass-card space-y-4 rounded-3xl border-[#2A161A] p-4 sm:p-5"
              >
                {/* Header row */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-extrabold text-white">{t.title}</h3>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${statusBadge(
                          t.status,
                          t.paused
                        )}`}
                      >
                        {t.paused ? 'PAUSED' : t.status}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-400">
                      Round #{t.roundCode} • {t.totalBets || 0} bet(s) • ₹{formatMoney(t.totalStake || 0)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="rounded-xl border border-white/10 bg-[#0B0E14] px-3 py-1.5 text-center">
                      <div className="flex items-center justify-center gap-1 text-[9px] font-bold uppercase text-slate-400">
                        <Clock className="h-2.5 w-2.5" /> Timer
                      </div>
                      <div className="tabular-nums font-mono text-base font-extrabold text-white">
                        {String(Math.max(0, t.secondsLeft ?? 0)).padStart(2, '0')}s
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => saveConfig(t.gameKey, { paused: !t.paused })}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                        t.paused
                          ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                          : 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                      }`}
                      title={t.paused ? 'Resume' : 'Pause'}
                    >
                      {t.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleNextRound(t.gameKey)}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-300 transition hover:bg-sky-500/25"
                      title="Force Next Phase / Round"
                    >
                      <FastForward className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Live Bet Distribution per Side */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {(t.options || []).map((opt) => {
                    const st = t.distribution?.[opt.id] || { count: 0, amount: 0 };
                    return (
                      <div
                        key={opt.id}
                        className="rounded-xl border border-white/[0.08] bg-[#0B0E14]/75 px-3 py-2"
                      >
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          {opt.label} ({opt.mult}×)
                        </div>
                        <div className="tabular-nums mt-0.5 font-mono text-xs font-extrabold text-emerald-300">
                          ₹{formatMoney(st.amount)}
                        </div>
                        <div className="text-[10px] text-slate-500">{st.count} bet(s)</div>
                      </div>
                    );
                  })}
                </div>

                {/* Timer ON/OFF + Durations */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <label className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0B0E14]/70 px-3 py-2 text-[11px] font-semibold text-slate-300">
                    <span>Timer Mode</span>
                    <button
                      type="button"
                      onClick={() => updateDraft(t.gameKey, { timerEnabled: !d.timerEnabled })}
                      className={`mt-1.5 rounded-lg py-1 font-mono text-[10px] font-extrabold uppercase ${
                        d.timerEnabled
                          ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/40'
                          : 'bg-slate-700/60 text-slate-300'
                      }`}
                    >
                      {d.timerEnabled ? 'ON (Live)' : 'OFF (Instant)'}
                    </button>
                  </label>

                  <label className="rounded-xl border border-white/10 bg-[#0B0E14]/70 px-3 py-2 text-[10px] font-semibold uppercase text-slate-400">
                    Bet (s)
                    <input
                      type="number"
                      min="10"
                      max="180"
                      value={d.bettingDuration ?? 25}
                      onChange={(e) =>
                        updateDraft(t.gameKey, { bettingDuration: e.target.value })
                      }
                      className="mt-1 w-full bg-transparent font-mono text-sm font-extrabold text-white outline-none"
                    />
                  </label>

                  <label className="rounded-xl border border-white/10 bg-[#0B0E14]/70 px-3 py-2 text-[10px] font-semibold uppercase text-slate-400">
                    Lock (s)
                    <input
                      type="number"
                      min="2"
                      max="20"
                      value={d.lockDuration ?? 5}
                      onChange={(e) => updateDraft(t.gameKey, { lockDuration: e.target.value })}
                      className="mt-1 w-full bg-transparent font-mono text-sm font-extrabold text-amber-300 outline-none"
                    />
                  </label>

                  <label className="rounded-xl border border-white/10 bg-[#0B0E14]/70 px-3 py-2 text-[10px] font-semibold uppercase text-slate-400">
                    Result (s)
                    <input
                      type="number"
                      min="3"
                      max="20"
                      value={d.resultDuration ?? 5}
                      onChange={(e) => updateDraft(t.gameKey, { resultDuration: e.target.value })}
                      className="mt-1 w-full bg-transparent font-mono text-sm font-extrabold text-sky-300 outline-none"
                    />
                  </label>
                </div>

                {/* Result Mode Switch */}
                <div className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#0B0E14]/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-300">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#FF2E4D]" />
                      Result Mode
                    </span>
                    <div className="flex items-center gap-1">
                      {MODE_OPTIONS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateDraft(t.gameKey, { mode: m.id })}
                          className={`rounded-lg px-2.5 py-1 font-mono text-[10px] font-extrabold transition ${
                            d.mode === m.id
                              ? 'bg-[#E11D48] text-white'
                              : 'bg-white/[0.05] text-slate-400 hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {d.mode === 'HOUSE_EDGE' && (
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-slate-400">Target RTP % (50–98):</span>
                      <input
                        type="number"
                        min="50"
                        max="98"
                        value={d.targetRtp ?? 92}
                        onChange={(e) => updateDraft(t.gameKey, { targetRtp: e.target.value })}
                        className="w-20 rounded-lg border border-white/15 bg-[#150F11] px-2 py-1 font-mono text-xs font-bold text-white outline-none"
                      />
                    </div>
                  )}

                  {d.mode === 'MANUAL' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">
                          Forced next result:{' '}
                          <strong className={forced ? 'text-amber-300' : 'text-slate-500'}>
                            {forced ? forced.toUpperCase() : 'None (Auto)'}
                          </strong>
                        </span>
                        {forced && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleOverride(t.gameKey, 'clear')}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-0.5 text-[10px] font-bold text-slate-300 hover:text-white"
                          >
                            <Shuffle className="h-3 w-3" /> Clear
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(t.manualChoices || []).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            disabled={isBusy || t.status === 'RESULT'}
                            onClick={() => handleOverride(t.gameKey, c.id)}
                            className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold uppercase transition disabled:opacity-40 ${
                              forced === c.id
                                ? 'bg-amber-400 text-[#1E1302] ring-2 ring-amber-200'
                                : 'border border-white/15 bg-white/[0.06] text-white hover:border-amber-400/60'
                            }`}
                          >
                            Force {c.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => saveConfig(t.gameKey)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 py-2.5 text-xs font-extrabold text-[#06120D] transition hover:brightness-110 disabled:opacity-60"
                >
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save {t.title} Settings
                </button>
              </section>
            );
          })}
        </div>
      )}

      {/* Admin Audit Logs */}
      <section className="glass-card rounded-3xl border-[#2A161A] p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <History className="h-4 w-4 text-emerald-400" />
            Admin Override &amp; Timer Audit Log
          </h3>
          <span className="font-mono text-[11px] text-slate-400">{auditLogs.length} recent</span>
        </div>

        {auditLogs.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            No timer/mode changes recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="bg-white/[0.04] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3 py-2">Game</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Admin</th>
                  <th className="px-3 py-2">Details</th>
                  <th className="px-3 py-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.025]">
                    <td className="px-3 py-2 font-mono font-bold text-emerald-300">
                      {log.game_key || 'global'}
                    </td>
                    <td className="px-3 py-2 font-semibold text-white">{log.action}</td>
                    <td className="px-3 py-2 text-slate-300">{log.admin_username || 'system'}</td>
                    <td className="max-w-[260px] truncate px-3 py-2 font-mono text-[10px] text-slate-400">
                      {JSON.stringify(log.details || {})}
                    </td>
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
