import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ImagePlus,
  Inbox,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Send,
  Unlock,
  X,
} from 'lucide-react';
import { adminApi, formatMoney } from '../../api/client';
import { ListSkeleton } from '../Skeletons';

function statusBadge(status) {
  if (status === 'answered') return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400';
  if (status === 'closed') return 'border-white/10 bg-white/[0.06] text-slate-400';
  return 'border-amber-500/35 bg-amber-500/15 text-amber-400';
}

export default function AdminSupportInboxSection({ socketRef, onNotify, onOpenCountChange }) {
  const [statusFilter, setStatusFilter] = useState('open');
  const [search, setSearch] = useState('');
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activeId, setActiveId] = useState('');
  const [activeTicket, setActiveTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState('');
  const [sending, setSending] = useState(false);
  const [zoomImg, setZoomImg] = useState('');
  const threadEndRef = useRef(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getSupportTickets({
        status: statusFilter,
        search: search.trim(),
      });
      setTickets(res.tickets || []);
      if (typeof onOpenCountChange === 'function') {
        onOpenCountChange(Number(res.openCount || 0));
      }
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, onNotify, onOpenCountChange]);

  const openTicket = useCallback(
    async (id) => {
      setActiveId(id);
      setLoadingThread(true);
      try {
        const res = await adminApi.getSupportTicketDetail(id);
        setActiveTicket(res.ticket);
        setMessages(res.messages || []);
      } catch (err) {
        onNotify(err.message, 'error');
      } finally {
        setLoadingThread(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Live Socket.IO updates
  useEffect(() => {
    const socket = socketRef?.current;
    if (!socket) return undefined;

    const handleNewTicket = () => loadTickets();
    const handleNewMsg = (evt) => {
      loadTickets();
      if (evt?.ticketId && evt.ticketId === activeId && evt.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === evt.message.id) ? prev : [...prev, evt.message]
        );
      }
    };
    socket.on('admin:support_alert', handleNewTicket);
    socket.on('admin:support_message', handleNewMsg);
    return () => {
      socket.off('admin:support_alert', handleNewTicket);
      socket.off('admin:support_message', handleNewMsg);
    };
  }, [socketRef, activeId, loadTickets]);

  function handleAttachFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Upload a PNG, JPG, or WEBP screenshot.', 'error');
      return;
    }
    if (file.size > 1_400_000) {
      onNotify('Screenshot must be under 1.4 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setReplyImage(String(reader.result || ''));
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleSendReply(e) {
    e.preventDefault();
    if (!activeId) return;
    if (!replyText.trim() && !replyImage) {
      onNotify('Enter a reply or attach a screenshot.', 'error');
      return;
    }
    setSending(true);
    try {
      const res = await adminApi.replySupportTicket(activeId, {
        message: replyText.trim(),
        screenshotUrl: replyImage || undefined,
      });
      setMessages((prev) => [...prev, res.message]);
      setActiveTicket((prev) => (prev ? { ...prev, status: 'answered' } : prev));
      setReplyText('');
      setReplyImage('');
      onNotify('Reply sent!', 'success');
      loadTickets();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSending(false);
    }
  }

  async function handleToggleStatus() {
    if (!activeTicket) return;
    const next = activeTicket.status === 'closed' ? 'open' : 'closed';
    try {
      const res = await adminApi.setSupportTicketStatus(activeTicket.id, next);
      setActiveTicket((prev) => (prev ? { ...prev, status: res.ticket.status } : prev));
      onNotify(next === 'closed' ? 'Ticket closed' : 'Ticket reopened', 'info');
      loadTickets();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  }

  return (
    <div className="animate-fade-in-up space-y-3">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[340px_1fr]">
        {/* Ticket List Pane */}
        <section
          className={`cmd-card flex flex-col overflow-hidden rounded-2xl ${
            activeId ? 'hidden lg:flex' : 'flex'
          } lg:max-h-[75dvh]`}
        >
          <div className="space-y-2.5 border-b border-white/[0.06] p-3.5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Inbox className="h-4 w-4 text-emerald-400" />
                Support Inbox
              </h2>
              <button
                type="button"
                onClick={loadTickets}
                className="btn-subtle rounded-lg p-1.5"
                title="Refresh inbox"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search subject or player..."
                className="w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
              />
            </div>

            <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
              {['open', 'answered', 'closed', 'all'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                    statusFilter === st
                      ? 'bg-[#E11D48] text-white'
                      : 'bg-white/[0.04] text-slate-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {loading && tickets.length === 0 ? (
              <ListSkeleton rows={4} />
            ) : tickets.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No {statusFilter === 'all' ? '' : statusFilter} tickets found.
              </p>
            ) : (
              tickets.map((t) => {
                const selected = activeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openTicket(t.id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-emerald-500/45 bg-emerald-500/10'
                        : 'border-white/[0.05] bg-[#0B0E14] hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-xs font-bold text-white">{t.subject}</span>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusBadge(
                          t.status
                        )}`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="truncate font-semibold text-slate-300">
                        {t.username} · {t.category}
                      </span>
                      <span className="tabular-nums shrink-0 font-mono text-slate-500">
                        {new Date(t.last_message_at).toLocaleDateString([], {
                          month: 'short',
                          day: '2-digit',
                        })}
                      </span>
                    </div>
                    {t.last_message && (
                      <p className="mt-1 line-clamp-1 text-[11px] text-slate-400">
                        {t.last_sender === 'admin' ? 'You: ' : ''}
                        {t.last_message}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Thread Detail Pane */}
        <section
          className={`cmd-card flex min-h-[60dvh] flex-col overflow-hidden rounded-2xl lg:max-h-[75dvh] ${
            !activeId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {!activeId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center text-slate-500">
              <Inbox className="h-9 w-9 opacity-40" />
              <p className="mt-3 text-xs font-semibold text-slate-400">
                Select a ticket from the inbox to view screenshots &amp; reply.
              </p>
            </div>
          ) : loadingThread ? (
            <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
              Loading conversation...
            </div>
          ) : activeTicket ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveId('');
                      setActiveTicket(null);
                    }}
                    className="btn-subtle rounded-lg p-1.5 lg:hidden"
                    aria-label="Back to inbox"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-white">
                      {activeTicket.subject}
                    </h3>
                    <div className="tabular-nums truncate font-mono text-[10px] text-slate-400">
                      {activeTicket.username} • {activeTicket.phone || activeTicket.email} • Bal ₹
                      {formatMoney(activeTicket.wallet_balance)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadge(
                      activeTicket.status
                    )}`}
                  >
                    {activeTicket.status}
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleStatus}
                    className="btn-subtle inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold"
                  >
                    {activeTicket.status === 'closed' ? (
                      <>
                        <Unlock className="h-3 w-3 text-emerald-400" /> Reopen
                      </>
                    ) : (
                      <>
                        <Lock className="h-3 w-3 text-slate-300" /> Close
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.map((m) => {
                  const isAdmin = m.sender_role === 'admin';
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] space-y-2 rounded-2xl px-3.5 py-2.5 text-xs ${
                          isAdmin
                            ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-500/35'
                            : 'bg-[#0B0E14] text-slate-100 ring-1 ring-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase opacity-75">
                          <span>{isAdmin ? 'Admin Support' : activeTicket.username}</span>
                          <span className="tabular-nums font-mono font-normal">
                            {new Date(m.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        {m.message && (
                          <p className="whitespace-pre-wrap leading-relaxed">{m.message}</p>
                        )}
                        {m.screenshot_url && (
                          <button
                            type="button"
                            onClick={() => setZoomImg(m.screenshot_url)}
                            className="block overflow-hidden rounded-xl border border-white/15"
                          >
                            <img
                              src={m.screenshot_url}
                              alt="Attachment"
                              className="max-h-48 w-auto object-cover"
                            />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={threadEndRef} />
              </div>

              <form
                onSubmit={handleSendReply}
                className="space-y-2 border-t border-white/[0.06] bg-[#0B0E14]/80 p-3"
              >
                {replyImage && (
                  <div className="relative inline-block">
                    <img
                      src={replyImage}
                      alt="Reply preview"
                      className="h-16 rounded-lg border border-white/15 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setReplyImage('')}
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-500 p-0.5 text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <label
                    className="btn-subtle inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl"
                    title="Attach screenshot"
                  >
                    <ImagePlus className="h-4 w-4 text-emerald-400" />
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleAttachFile}
                    />
                  </label>
                  <textarea
                    rows={1}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Type your reply..."
                    className="max-h-24 flex-1 resize-none rounded-xl border border-white/[0.08] bg-[#121721] px-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
                  />
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-[#042416] transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline">Reply</span>
                  </button>
                </div>
              </form>
            </>
          ) : null}
        </section>
      </div>

      {zoomImg && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setZoomImg('')}
        >
          <div className="relative max-h-[88dvh] max-w-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomImg('')}
              className="absolute right-2 top-2 rounded-lg bg-black/75 p-1.5 text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={zoomImg}
              alt="Support screenshot"
              className="max-h-[85dvh] rounded-2xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
