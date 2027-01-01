import React, { useCallback, useEffect, useState } from 'react';
import { History, Loader2, RefreshCw, Search } from 'lucide-react';
import { adminApi } from '../../api/client';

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
    <section className="animate-fade-in-up glass-card space-y-4 rounded-3xl border-[#2A161A] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
            <History className="h-4 w-4 text-emerald-400" />
            Admin Audit Logs
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Every game toggle, stake limit edit, forced result, timer update, and APK setting change recorded with timestamp and admin ID.
          </p>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0E14] px-3 py-2 text-xs font-bold text-white hover:border-white/25"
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
          className="w-full rounded-xl border border-white/10 bg-[#0B0E14] py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-emerald-400/50"
        />
      </div>

      {loading && logs.length === 0 ? (
        <div className="flex items-center justify-center py-10 text-xs text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
          Loading audit logs...
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500">No audit entries found.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead className="bg-white/[0.04] text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Game / Scope</th>
                <th className="px-3 py-2.5">Action</th>
                <th className="px-3 py-2.5">Admin</th>
                <th className="px-3 py-2.5">Details</th>
                <th className="px-3 py-2.5 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-white/[0.025]">
                  <td className="px-3 py-2.5 font-mono font-bold text-emerald-300">
                    {log.game_key || 'global'}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-white">{log.action}</td>
                  <td className="px-3 py-2.5 text-slate-300">{log.admin_username || 'system'}</td>
                  <td className="max-w-[280px] truncate px-3 py-2.5 font-mono text-[10px] text-slate-400">
                    {JSON.stringify(log.details || {})}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] text-slate-400">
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
  );
}
