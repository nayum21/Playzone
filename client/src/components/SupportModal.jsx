import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Clock,
  Copy,
  Headphones,
  Mail,
  MessageCircle,
  Phone,
  X,
} from 'lucide-react';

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

export default function SupportModal({ open, supportConfig, onClose, onNotify }) {
  const [copiedField, setCopiedField] = useState('');
  const cfg = normalizeSupportConfig(supportConfig);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pz-support-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-bounce-in max-h-[88dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-3xl border border-white/10 bg-[#121721] p-5 shadow-2xl sm:p-6"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#10B981]/30 bg-[#10B981]/15 text-[#34D399]">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <h3 id="pz-support-title" className="text-base font-extrabold text-white">
                Customer Support
              </h3>
              <p className="text-xs text-slate-400">
                Quick help for deposits, withdrawals &amp; account issues
              </p>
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

        {/* Support Timings Badge */}
        <div className="inline-flex items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1.5 text-xs font-semibold text-[#34D399]">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>Support Timings: {cfg.timings}</span>
        </div>

        {/* Action Cards */}
        <div className="space-y-3">
          {/* WhatsApp Support */}
          <a
            href={cfg.whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 transition hover:bg-emerald-500/20 active:scale-[0.99]"
          >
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
            <span className="shrink-0 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-[#042416]">
              Chat
            </span>
          </a>

          {/* Call Support */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-blue-500/30 bg-blue-500/10 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-500 text-white">
                <Phone className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-white">Call Support</div>
                <div className="tabular-nums truncate font-mono text-xs text-blue-200">
                  {cfg.displayPhone}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCopy(cfg.displayPhone, 'phone', 'Phone number')}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0D1017]/80 text-slate-200 transition hover:text-white active:scale-95"
                title="Copy phone number"
                aria-label="Copy phone number"
              >
                {copiedField === 'phone' ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
              <a
                href={cfg.telHref}
                className="rounded-xl bg-blue-500 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-blue-400 active:scale-95"
              >
                Call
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
                title="Copy email"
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
        </div>

        <p className="text-center text-[11px] text-slate-500">
          For faster resolution, please share your registered phone/email and transaction UTR if applicable.
        </p>
      </div>
    </div>,
    document.body
  );
}
