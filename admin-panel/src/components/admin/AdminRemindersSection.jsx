import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Loader2,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import { adminApi } from '../../api/client';
import ConfirmDialog from '../ConfirmDialog';
import { ListSkeleton } from '../Skeletons';

const QUICK_TEMPLATES = [
  {
    id: 'bonus',
    label: 'Bonus Added',
    type: 'bonus',
    title: 'Bonus Added to Your Wallet!',
    message: 'Rs. 100 aapke PlayZone account me add ho gaye hain — abhi khelein!',
  },
  {
    id: 'comeback',
    label: 'Come Back & Play',
    type: 'reminder',
    title: 'Naye Rounds Live Hain!',
    message: 'Naye rounds live hain! Apna balance check karein aur khelein.',
  },
  {
    id: 'deposit',
    label: 'Deposit Reminder',
    type: 'alert',
    title: 'Deposit Reminder',
    message: 'Aapka deposit pending hai — turant complete karein.',
  },
];

function channelBadge(status) {
  if (status === true || status === 'sent') {
    return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400';
  }
  if (status === 'failed') {
    return 'border-rose-500/30 bg-rose-500/15 text-rose-400';
  }
  return 'border-white/10 bg-white/[0.04] text-slate-400';
}

export default function AdminRemindersSection({ onNotify }) {
  const [targetMode, setTargetMode] = useState('single'); // 'single' | 'all'
  const [userSearch, setUserSearch] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [manualEmail, setManualEmail] = useState('');
  const [manualPhone, setManualPhone] = useState('');

  const [sendInApp, setSendInApp] = useState(true);
  const [sendEmail, setSendEmail] = useState(false);
  const [sendSms, setSendSms] = useState(false);
  const [type, setType] = useState('reminder');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');

  const [sending, setSending] = useState(false);
  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await adminApi.getReminders(50);
      setLogs(res.logs || []);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoadingLogs(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  async function handleSearchUsers(e) {
    e?.preventDefault();
    setSearchingUsers(true);
    try {
      const res = await adminApi.getUsers({ search: userSearch.trim(), limit: 10 });
      setUserResults(res.users || []);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSearchingUsers(false);
    }
  }

  function applyTemplate(tpl) {
    setType(tpl.type);
    setTitle(tpl.title);
    setMessage(tpl.message);
    onNotify(`Template loaded: ${tpl.label}`, 'info');
  }

  async function executeSend() {
    setConfirmOpen(false);
    setSending(true);
    try {
      const payload = {
        broadcastAll: targetMode === 'all',
        userId: targetMode === 'single' ? selectedUser?.id || undefined : undefined,
        targetEmail: targetMode === 'single' ? manualEmail.trim() || undefined : undefined,
        targetPhone: targetMode === 'single' ? manualPhone.trim() || undefined : undefined,
        title: title.trim(),
        message: message.trim(),
        type,
        sendInApp,
        sendEmail,
        sendSms,
      };
      const res = await adminApi.sendReminder(payload);
      const r = res.results || {};
      const parts = [];
      if (sendInApp) parts.push(r.inApp ? 'In-App added' : 'In-App skipped');
      if (sendEmail) parts.push(`Email ${r.email}`);
      if (sendSms) parts.push(`SMS ${r.sms}`);
      const hasFail = r.email === 'failed' || r.sms === 'failed';
      onNotify(parts.join(', ') || 'Reminder processed', hasFail ? 'warning' : 'success');
      if (res.log) {
        setLogs((prev) => [res.log, ...prev]);
      } else {
        loadLogs();
      }
      setTitle('');
      setMessage('');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      onNotify('Enter both title and message.', 'error');
      return;
    }
    if (!sendInApp && !sendEmail && !sendSms) {
      onNotify('Select at least one delivery channel.', 'error');
      return;
    }
    if (
      targetMode === 'single' &&
      !selectedUser &&
      !manualEmail.trim() &&
      !manualPhone.trim()
    ) {
      onNotify('Select a user or enter an email / phone number.', 'error');
      return;
    }
    if (targetMode === 'all') {
      setConfirmOpen(true);
      return;
    }
    executeSend();
  }

  return (
    <div className="animate-fade-in-up space-y-4">
      {/* Compose Reminder Card */}
      <section className="cmd-card space-y-4 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-500/25 bg-blue-500/10 text-blue-400">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Send User Reminders</h2>
              <p className="text-xs text-slate-400">
                Dispatch In-App notifications, Brevo Email, and Fast2SMS alerts to one user or all players.
              </p>
            </div>
          </div>
        </div>

        {/* Quick Templates */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Sparkles className="h-3 w-3 text-amber-400" />
            Quick Templates
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className="btn-subtle rounded-xl px-3 py-1.5 text-xs font-semibold hover:border-emerald-500/40 hover:text-emerald-300"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Target Selector */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/[0.06] bg-[#0B0E14] p-1">
              <button
                type="button"
                onClick={() => setTargetMode('single')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  targetMode === 'single'
                    ? 'bg-[#E11D48] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <User className="h-3.5 w-3.5" />
                Single User
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('all')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  targetMode === 'all'
                    ? 'bg-[#E11D48] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                All Users (Broadcast)
              </button>
            </div>

            {targetMode === 'single' && (
              <div className="space-y-2.5 rounded-xl border border-white/[0.06] bg-[#0B0E14] p-3">
                {selectedUser ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-white">
                        {selectedUser.username}
                      </div>
                      <div className="truncate font-mono text-[10px] text-emerald-300">
                        {selectedUser.phone || 'no phone'} • {selectedUser.email || 'no email'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedUser(null)}
                      className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
                      aria-label="Clear selected user"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                        <input
                          type="text"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSearchUsers(e);
                          }}
                          placeholder="Search player name, email, or phone..."
                          className="w-full rounded-xl border border-white/[0.08] bg-[#121721] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleSearchUsers}
                        disabled={searchingUsers}
                        className="btn-subtle inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold"
                      >
                        {searchingUsers && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Find
                      </button>
                    </div>

                    {userResults.length > 0 && (
                      <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-white/[0.06] bg-[#121721] p-1.5">
                        {userResults.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              setSelectedUser(u);
                              setUserResults([]);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-white/[0.06]"
                          >
                            <span className="font-semibold text-white">{u.username}</span>
                            <span className="truncate font-mono text-[10px] text-slate-400">
                              {u.phone || u.email}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="email"
                    value={manualEmail}
                    onChange={(e) => setManualEmail(e.target.value)}
                    placeholder="Manual email (optional override)"
                    className="rounded-xl border border-white/[0.08] bg-[#121721] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
                  />
                  <input
                    type="tel"
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                    placeholder="Manual phone +91... (optional override)"
                    className="rounded-xl border border-white/[0.08] bg-[#121721] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Delivery Channels */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {[
              {
                id: 'inApp',
                label: 'In-App Notification',
                icon: Bell,
                checked: sendInApp,
                toggle: () => setSendInApp((v) => !v),
              },
              {
                id: 'email',
                label: 'Email (Brevo)',
                icon: Mail,
                checked: sendEmail,
                toggle: () => setSendEmail((v) => !v),
              },
              {
                id: 'sms',
                label: 'SMS (Fast2SMS)',
                icon: MessageSquare,
                checked: sendSms,
                toggle: () => setSendSms((v) => !v),
              },
            ].map((ch) => {
              const Icon = ch.icon;
              return (
                <label
                  key={ch.id}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                    ch.checked
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-white'
                      : 'border-white/[0.07] bg-[#0B0E14] text-slate-400 hover:border-white/15'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={ch.checked}
                    onChange={ch.toggle}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  <Icon className={`h-4 w-4 ${ch.checked ? 'text-emerald-400' : ''}`} />
                  <span>{ch.label}</span>
                </label>
              );
            })}
          </div>

          {/* Type + Title + Message */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Type
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="mt-1 block w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3 py-2.5 text-xs font-semibold text-white outline-none"
              >
                <option value="reminder">Reminder</option>
                <option value="bonus">Bonus</option>
                <option value="alert">Alert</option>
              </select>
            </label>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Title
              <input
                type="text"
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Naye Rounds Live Hain!"
                className="mt-1 block w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3.5 py-2.5 text-xs font-medium text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
              />
            </label>
          </div>

          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Message
            <textarea
              rows={3}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your reminder message here..."
              className="mt-1 block w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3.5 py-2.5 text-xs font-medium text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
            />
          </label>

          <button
            type="submit"
            disabled={sending}
            className="btn-crimson inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold disabled:opacity-60 sm:w-auto"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {sending
              ? 'Sending...'
              : targetMode === 'all'
                ? 'Send to All Users'
                : 'Send Reminder'}
          </button>
        </form>
      </section>

      {/* Recent Reminders Sent Log */}
      <section className="cmd-card space-y-3 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            Recent Reminders Sent
          </h3>
          <button
            type="button"
            onClick={loadLogs}
            className="btn-subtle inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loadingLogs && logs.length === 0 ? (
          <ListSkeleton rows={4} />
        ) : logs.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">No reminders sent yet.</p>
        ) : (
          <>
            {/* Mobile Card List (< 768px) */}
            <div className="space-y-2 md:hidden">
              {logs.map((l) => {
                const res = l.results || {};
                const ch = l.channels || {};
                return (
                  <div key={l.id} className="rounded-xl border border-white/[0.06] bg-[#0B0E14] p-3 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-white">{l.title}</div>
                        <div className="truncate text-[11px] text-slate-400">{l.target_label}</div>
                      </div>
                      <span className="tabular-nums shrink-0 font-mono text-[10px] text-slate-500">
                        {new Date(l.created_at).toLocaleString([], {
                          month: 'short',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-[11px] text-slate-300">{l.message}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {ch.sendInApp && (
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${channelBadge(res.inApp)}`}>
                          In-App: {res.inApp ? 'added' : 'skipped'}
                        </span>
                      )}
                      {ch.sendEmail && (
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${channelBadge(res.email)}`}>
                          Email: {res.email}
                        </span>
                      )}
                      {ch.sendSms && (
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${channelBadge(res.sms)}`}>
                          SMS: {res.sms}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden overflow-x-auto rounded-xl border border-white/[0.06] md:block">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-[#0B0E14]/70 text-[10px] font-bold uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Target</th>
                    <th className="px-4 py-2.5">Title &amp; Message</th>
                    <th className="px-4 py-2.5">Channels / Status</th>
                    <th className="px-4 py-2.5 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {logs.map((l) => {
                    const res = l.results || {};
                    const ch = l.channels || {};
                    return (
                      <tr key={l.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 font-semibold text-white">{l.target_label}</td>
                        <td className="max-w-[300px] px-4 py-3">
                          <div className="truncate font-bold text-slate-100">{l.title}</div>
                          <div className="truncate text-[11px] text-slate-400">{l.message}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {ch.sendInApp && (
                              <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${channelBadge(res.inApp)}`}>
                                In-App: {res.inApp ? 'added' : 'skipped'}
                              </span>
                            )}
                            {ch.sendEmail && (
                              <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${channelBadge(res.email)}`}>
                                Email: {res.email}
                              </span>
                            )}
                            {ch.sendSms && (
                              <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${channelBadge(res.sms)}`}>
                                SMS: {res.sms}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="tabular-nums whitespace-nowrap px-4 py-3 text-right font-mono text-[11px] text-slate-400">
                          {new Date(l.created_at).toLocaleString([], {
                            month: 'short',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <ConfirmDialog
        open={confirmOpen}
        title="Broadcast Reminder to ALL Users?"
        message={`This will dispatch "${title}" via selected channels (${[sendInApp && 'In-App', sendEmail && 'Email', sendSms && 'SMS'].filter(Boolean).join(', ')}) to active PlayZone players.`}
        confirmLabel="Send Broadcast"
        variant="warning"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={executeSend}
      />
    </div>
  );
}
