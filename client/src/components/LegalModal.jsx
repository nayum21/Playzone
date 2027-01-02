import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, ShieldCheck, AlertTriangle, RefreshCcw, X } from 'lucide-react';

const TABS = [
  { id: 'terms', label: 'Terms', icon: FileText },
  { id: 'privacy', label: 'Privacy', icon: ShieldCheck },
  { id: 'responsible', label: '18+ Gaming', icon: AlertTriangle },
  { id: 'refunds', label: 'Withdrawals', icon: RefreshCcw },
];

export default function LegalModal({ open, initialTab = 'terms', onClose }) {
  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[105] flex items-end justify-center bg-black/75 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Legal & Policies"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-bounce-in flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#121721] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <h3 className="text-sm font-extrabold text-white">Policies &amp; Responsible Gaming</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Close legal dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.06] px-4 py-2.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#10B981]/15 text-[#34D399] ring-1 ring-[#10B981]/35'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-slate-300">
          {tab === 'terms' && (
            <>
              <h4 className="text-sm font-bold text-white">Terms &amp; Conditions</h4>
              <p>
                By creating an account or placing entries on PlayZone, you confirm that you are at
                least <strong>18 years of age</strong> and legally eligible to participate from your
                jurisdiction.
              </p>
              <p>
                Each player may maintain only <strong>one account</strong>. Creating duplicate
                accounts to abuse referral rewards or bonuses may result in account suspension and
                forfeiture of bonus balances.
              </p>
              <p>
                All game outcomes, timers, wallet debits, and payouts are computed and validated
                strictly on the server using atomic database transactions.
              </p>
            </>
          )}

          {tab === 'privacy' && (
            <>
              <h4 className="text-sm font-bold text-white">Privacy Policy</h4>
              <p>
                We collect only essential account data (username, phone/email, hashed password, and
                transaction records) required to operate your PlayZone wallet, OTP verification, and
                customer support.
              </p>
              <p>
                Passwords and OTP codes are strictly hashed before storage. We never sell or share
                your personal contact details with third-party advertisers.
              </p>
              <p>
                For account deletion or privacy inquiries, reach out anytime via our{' '}
                <strong className="text-white">Customer Support</strong> section.
              </p>
            </>
          )}

          {tab === 'responsible' && (
            <>
              <h4 className="text-sm font-bold text-amber-300">18+ Responsible Gaming</h4>
              <p>
                PlayZone is strictly intended for adults aged <strong>18+</strong>. Play solely for
                entertainment and never wager funds needed for essential expenses.
              </p>
              <ul className="list-disc space-y-1.5 pl-4 text-slate-300">
                <li>Set personal time and spending limits before playing.</li>
                <li>Never chase losses with larger bets.</li>
                <li>Take regular breaks and keep gameplay balanced.</li>
                <li>
                  Contact Customer Support if you need your account temporarily paused or blocked.
                </li>
              </ul>
            </>
          )}

          {tab === 'refunds' && (
            <>
              <h4 className="text-sm font-bold text-white">Withdrawals &amp; Refund Rules</h4>
              <p>
                Manual UPI deposits are credited after UTR verification by our admin team. Please
                ensure the exact UTR number and amount are entered when submitting a deposit request.
              </p>
              <p>
                Approved withdrawals are transferred to the UPI or bank account provided. If a
                withdrawal request is rejected, the held amount is automatically refunded to your
                PlayZone wallet atomically.
              </p>
              <p>
                Completed and settled game rounds cannot be reversed. If a technical disconnection
                occurs mid-round, server settlement rules determine the final wallet balance.
              </p>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
