import React, { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw, Search } from 'lucide-react';
import { adminApi } from '../../api/client';
import { ListSkeleton } from '../Skeletons';

export default function AdminAuditLogsSection({ onNotify }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.getAuditLogs(100);
      setLogs(data.logs || []);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const q = search.trim().toLowerCase();
  const filtered = q
    ? logs.filter(
        (l) =>
          String(l.game_key || '').toLowerCase().includes(q) ||
          String(l.action || '').toLowerCase().includes(q) ||
          String(l.admin_username || '').toLowerCase().includes(q)
      )
    : logs;

  return (
    <section className="animate-fade-in-up space-y-4">
      <div className="cmd-card space-y-3 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <History className="h-4 w-4 text-emerald-400" />
              Admin Audit Logs
              <span className="tabular-nums rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                {filtered.length}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              All game toggles, limits, forced results, timer updates, and settings changes.
            </p>
          </div>
          <button
            type="button"
            onClick={loadLogs}
            className="btn-subtle inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by game, action, or admin..."
            className="w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
          />
        </div>
      </div>

      {loading && logs.length === 0 ? (
        <ListSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <div className="cmd-card rounded-2xl p-10 text-center text-xs text-slate-400">
          No audit entries found.
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="space-y-2 md:hidden">
            {filtered.map((log) => (
              <div key={log.id} className="cmd-card space-y-2 rounded-2xl p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">{log.action}</div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
                        {log.game_key || 'global'}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {log.admin_username || 'system'}
                      </span>
                    </div>
                  </div>
                  <span className="tabular-nums shrink-0 font-mono text-[10px] text-slate-500">
                    {new Date(log.created_at).toLocaleString([], {
                      month: 'short',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                {log.details && Object.keys(log.details).length > 0 && (
                  <pre className="overflow-x-auto rounded-lg bg-[#0B0E14] px-2.5 py-1.5 font-mono text-[10px] text-slate-400">
                    {JSON.stringify(log.details)}
                  </pre>
                )}
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="cmd-card hidden overflow-hidden rounded-2xl md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.06] bg-[#0B0E14]/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Scope</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Admin</th>
                    <th className="px-4 py-3">Details</th>
                    <th className="px-4 py-3 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {filtered.map((log) => (
                    <tr key={log.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
                          {log.game_key || 'global'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-white">{log.action}</td>
                      <td className="px-4 py-3 text-slate-300">
                        {log.admin_username || 'system'}
                      </td>
                      <td className="max-w-[320px] truncate px-4 py-3 font-mono text-[10px] text-slate-400">
                        {JSON.stringify(log.details || {})}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-4 py-3 text-right font-mono text-[11px] text-slate-400">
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
          </div>
        </>
      )}
    </section>
  );
}
