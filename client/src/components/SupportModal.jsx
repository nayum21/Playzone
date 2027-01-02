import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Headphones,
  ImagePlus,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquarePlus,
  Send,
  X,
} from 'lucide-react';
import { supportApi } from '../api/client';

export const DEFAULT_SUPPORT = {
  email: 'king0921y@gmail.com',
  phone: '7372980921',
  timings: '10:00 AM – 10:00 PM IST',
};

export function normalizeSupportConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const digits = String(src.phone || DEFAULT_SUPPORT.phone).replace(/\D/g, '').slice(-10);
  const cleanPhone = digits.length === 10 ? digits : DEFAULT_SUPPORT.phone;
  const cleanEmail =
    typeof src.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(src.email.trim())
      ? src.email.trim()
      : DEFAULT_SUPPORT.email;
  const cleanTimings =
    typeof src.timings === 'string' && src.timings.trim()
      ? src.timings.trim()
      : DEFAULT_SUPPORT.timings;

  return {
    email: cleanEmail,
    phone: cleanPhone,
    displayPhone: `+91 ${cleanPhone}`,
    telHref: `tel:+91${cleanPhone}`,
    whatsappHref: `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(
      'Hi PlayZone Support, I need help with my account.'
    )}`,
    mailtoHref: `mailto:${cleanEmail}`,
    timings: cleanTimings,
  };
}

function ticketBadge(status) {
  if (status === 'answered') return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400';
  if (status === 'closed') return 'border-white/10 bg-white/[0.06] text-slate-400';
  return 'border-amber-500/35 bg-amber-500/15 text-amber-400';
}

export default function SupportModal({ open, supportConfig, socketRef, onClose, onNotify }) {
  const [tab, setTab] = useState('contact'); // 'contact' | 'tickets'
  const [copiedField, setCopiedField] = useState('');

  // Tickets state
  const [ticketView, setTicketView] = useState('list'); // 'list' | 'new' | 'chat'
  const [tickets, setTickets] = useState([]);
  const [loadingTickets, setLoadingTickets] = useState(false);

  // New ticket form
  const [category, setCategory] = useState('deposit');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [screenshot, setScreenshot] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Active thread
  const [activeTicket, setActiveTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyImg, setReplyImg] = useState('');
  const [replying, setReplying] = useState(false);
  const [zoomImg, setZoomImg] = useState('');
  const endRef = useRef(null);

  const cfg = normalizeSupportConfig(supportConfig);

  const loadTickets = useCallback(async () => {
    setLoadingTickets(true);
    try {
      const res = await supportApi.listTickets();
      setTickets(res.tickets || []);
    } catch {
      // silent
    } finally {
      setLoadingTickets(false);
    }
  }, []);

  const openTicket = useCallback(
    async (id) => {
      setTicketView('chat');
      setLoadingThread(true);
      try {
        const res = await supportApi.getTicket(id);
        setActiveTicket(res.ticket);
        setMessages(res.messages || []);
      } catch (err) {
        onNotify?.(err.message, 'error');
        setTicketView('list');
      } finally {
        setLoadingThread(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    if (open && tab === 'tickets') loadTickets();
  }, [open, tab, loadTickets]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, ticketView]);

  // Real-time Admin replies inside open chat thread
  useEffect(() => {
    const socket = socketRef?.current;
    if (!socket) return undefined;
    const onReply = (evt) => {
      if (evt?.ticketId && activeTicket?.id === evt.ticketId && evt.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === evt.message.id) ? prev : [...prev, evt.message]
        );
        if (evt.ticket) setActiveTicket(evt.ticket);
      }
      if (open && tab === 'tickets') loadTickets();
    };
    socket.on('support:reply', onReply);
    return () => socket.off('support:reply', onReply);
  }, [socketRef, activeTicket?.id, open, tab, loadTickets]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (zoomImg) setZoomImg('');
        else onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, zoomImg, onClose]);

  if (!open || typeof document === 'undefined') return null;

  function handleCopy(value, field, label) {
    if (!navigator.clipboard?.writeText) {
      onNotify?.(`${label}: ${value}`, 'info');
      return;
    }
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopiedField(field);
        onNotify?.(`Copied ${label}`, 'success');
        setTimeout(() => setCopiedField((prev) => (prev === field ? '' : prev)), 1800);
      })
      .catch(() => onNotify?.('Could not copy to clipboard', 'error'));
  }

  function readImage(file, setter) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify?.('Please upload a PNG, JPG, or WEBP image.', 'error');
      return;
    }
    if (file.size > 1_400_000) {
      onNotify?.('Screenshot must be under 1.4 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setter(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  async function handleCreateTicket(e) {
    e.preventDefault();
    if (!subject.trim()) {
      onNotify?.('Enter a short subject.', 'error');
      return;
    }
    if (!body.trim() && !screenshot) {
      onNotify?.('Write your message or attach a screenshot.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await supportApi.createTicket({
        category,
        subject: subject.trim(),
        message: body.trim(),
        screenshotUrl: screenshot || undefined,
      });
      setSubject('');
      setBody('');
      setScreenshot('');
      setActiveTicket(res.ticket);
      setMessages(res.messages || []);
      setTicketView('chat');
      loadTickets();
      onNotify?.('Ticket submitted! Support will reply shortly.', 'success');
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendReply(e) {
    e.preventDefault();
    if (!activeTicket) return;
    if (!replyText.trim() && !replyImg) return;
    setReplying(true);
    try {
      const res = await supportApi.replyTicket(activeTicket.id, {
        message: replyText.trim(),
        screenshotUrl: replyImg || undefined,
      });
      setMessages((prev) => [...prev, res.message]);
      setActiveTicket(res.ticket);
      setReplyText('');
      setReplyImg('');
      loadTickets();
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setReplying(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pz-support-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-bounce-in flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#121721] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-5 pb-3 pt-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#10B981]/30 bg-[#10B981]/15 text-[#34D399]">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <h3 id="pz-support-title" className="text-sm font-extrabold text-white">
                Customer Support
              </h3>
              <p className="text-[11px] text-slate-400">{cfg.timings}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 p-1.5 text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Close support dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contact / Tickets Switcher */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-white/[0.06] bg-[#0B0E14]/60 p-2">
          {[
            { id: 'contact', label: 'Contact' },
            { id: 'tickets', label: 'Support Tickets' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                if (t.id === 'tickets' && ticketView === 'chat' && !activeTicket) {
                  setTicketView('list');
                }
              }}
              className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                tab === t.id
                  ? 'bg-[#10B981] text-[#042416]'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        {tab === 'contact' ? (
          <div className="flex-1 space-y-3.5 overflow-y-auto p-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1.5 text-xs font-semibold text-[#34D399]">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Support Timings: {cfg.timings}</span>
            </div>

            {/* WhatsApp Chat Support */}
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-[#042416]">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-white">WhatsApp Support</div>
                  <div className="tabular-nums truncate font-mono text-xs text-emerald-300">
                    {cfg.displayPhone}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopy(cfg.displayPhone, 'phone', 'WhatsApp number')}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0D1017]/80 text-slate-200 transition hover:text-white active:scale-95"
                  aria-label="Copy WhatsApp number"
                >
                  {copiedField === 'phone' ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
                <a
                  href={cfg.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-[#042416] transition hover:bg-emerald-400 active:scale-95"
                >
                  Chat
                </a>
              </div>
            </div>

            {/* Email Support */}
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#E11D48]/30 bg-[#E11D48]/10 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E11D48] text-white">
                  <Mail className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-white">Email Support</div>
                  <div className="truncate font-mono text-xs text-rose-200">{cfg.email}</div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopy(cfg.email, 'email', 'Support email')}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0D1017]/80 text-slate-200 transition hover:text-white active:scale-95"
                  aria-label="Copy email"
                >
                  {copiedField === 'email' ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
                <a
                  href={cfg.mailtoHref}
                  className="rounded-xl bg-[#E11D48] px-3 py-2 text-xs font-extrabold text-white transition hover:bg-[#F43F5E] active:scale-95"
                >
                  Email
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setTab('tickets');
                setTicketView('new');
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#0B0E14] py-3 text-xs font-bold text-white transition hover:border-emerald-500/40"
            >
              <MessageSquarePlus className="h-4 w-4 text-emerald-400" />
              Raise Support Ticket with Screenshot
            </button>
          </div>
        ) : ticketView === 'new' ? (
          <form onSubmit={handleCreateTicket} className="flex-1 space-y-3 overflow-y-auto p-4">
            <button
              type="button"
              onClick={() => setTicketView('list')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to My Tickets
            </button>

            <div className="grid grid-cols-2 gap-2">
              {['deposit', 'withdrawal', 'game', 'account'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`rounded-xl py-2 text-xs font-bold capitalize transition ${
                    category === c
                      ? 'bg-[#10B981]/20 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'border border-white/[0.08] bg-[#0B0E14] text-slate-400'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <input
              type="text"
              maxLength={160}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject (e.g. Deposit not credited)"
              className="w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
            />

            <textarea
              rows={3}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Describe your issue (include UTR or round ID if applicable)..."
              className="w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#0B0E14] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-500/40">
                <ImagePlus className="h-4 w-4 text-emerald-400" />
                Attach Screenshot
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    readImage(e.target.files?.[0], setScreenshot);
                    e.target.value = '';
                  }}
                />
              </label>
              {screenshot && (
                <div className="relative">
                  <img
                    src={screenshot}
                    alt="Preview"
                    className="h-11 w-11 rounded-lg border border-white/15 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setScreenshot('')}
                    className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-500 p-0.5 text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-xs font-extrabold text-[#042416] transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Submit Ticket
            </button>
          </form>
        ) : ticketView === 'chat' ? (
          <div className="flex min-h-[340px] flex-1 flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5">
              <button
                type="button"
                onClick={() => {
                  setTicketView('list');
                  setActiveTicket(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              {activeTicket && (
                <span
                  className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${ticketBadge(
                    activeTicket.status
                  )}`}
                >
                  {activeTicket.status}
                </span>
              )}
            </div>

            {activeTicket && (
              <div className="border-b border-white/[0.05] bg-[#0B0E14]/50 px-4 py-2 text-xs font-bold text-white">
                {activeTicket.subject}
              </div>
            )}

            <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
              {loadingThread ? (
                <div className="flex items-center justify-center py-10 text-xs text-slate-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" /> Loading chat...
                </div>
              ) : (
                messages.map((m) => {
                  const isMe = m.sender_role === 'user';
                  return (
                    <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] space-y-1.5 rounded-2xl px-3 py-2 text-xs ${
                          isMe
                            ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-500/35'
                            : 'bg-[#0B0E14] text-slate-100 ring-1 ring-white/10'
                        }`}
                      >
                        <div className="text-[9px] font-bold uppercase opacity-70">
                          {isMe ? 'You' : 'PlayZone Support'}
                        </div>
                        {m.message && <p className="whitespace-pre-wrap">{m.message}</p>}
                        {m.screenshot_url && (
                          <button
                            type="button"
                            onClick={() => setZoomImg(m.screenshot_url)}
                            className="block overflow-hidden rounded-lg border border-white/15"
                          >
                            <img
                              src={m.screenshot_url}
                              alt="Attachment"
                              className="max-h-40 object-cover"
                            />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={handleSendReply}
              className="space-y-2 border-t border-white/[0.06] bg-[#0B0E14]/80 p-3"
            >
              {replyImg && (
                <div className="relative inline-block">
                  <img src={replyImg} alt="Preview" className="h-12 rounded-lg border border-white/15" />
                  <button
                    type="button"
                    onClick={() => setReplyImg('')}
                    className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-500 p-0.5 text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#121721] text-emerald-400">
                  <ImagePlus className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      readImage(e.target.files?.[0], setReplyImg);
                      e.target.value = '';
                    }}
                  />
                </label>
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a reply..."
                  className="flex-1 rounded-xl border border-white/10 bg-[#121721] px-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/50"
                />
                <button
                  type="submit"
                  disabled={replying}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-[#042416] disabled:opacity-50"
                >
                  {replying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            <button
              type="button"
              onClick={() => setTicketView('new')}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2 text-xs font-extrabold text-[#042416] hover:bg-emerald-400"
            >
              <MessageSquarePlus className="h-4 w-4" /> New Support Ticket
            </button>

            {loadingTickets && tickets.length === 0 ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" /> Loading tickets...
              </div>
            ) : tickets.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No tickets yet. Raise a ticket above for help with screenshots!
              </p>
            ) : (
              <div className="space-y-2">
                {tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openTicket(t.id)}
                    className="w-full rounded-2xl border border-white/[0.07] bg-[#0B0E14] p-3 text-left transition hover:border-emerald-500/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-xs font-bold text-white">{t.subject}</span>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${ticketBadge(
                          t.status
                        )}`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="capitalize">{t.category}</span>
                      <span className="tabular-nums font-mono">
                        {new Date(t.last_message_at).toLocaleDateString([], {
                          month: 'short',
                          day: '2-digit',
                        })}
                      </span>
                    </div>
                    {t.last_message && (
                      <p className="mt-1 line-clamp-1 text-[11px] text-slate-400">
                        {t.last_sender === 'admin' ? 'Support: ' : 'You: '}
                        {t.last_message}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {zoomImg && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/90 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setZoomImg('');
          }}
        >
          <img
            src={zoomImg}
            alt="Support screenshot"
            className="max-h-[85dvh] max-w-full rounded-2xl object-contain"
          />
        </div>
      )}
    </div>,
    document.body
  );
}
