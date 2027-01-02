import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Bell, CheckCheck, Gift, Loader2, X } from 'lucide-react';

function typeMeta(type) {
  if (type === 'bonus') {
    return {
      icon: Gift,
      badge: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400',
      label: 'Bonus',
    };
  }
  if (type === 'alert') {
    return {
      icon: AlertCircle,
      badge: 'border-rose-500/30 bg-rose-500/15 text-rose-400',
      label: 'Alert',
    };
  }
  return {
    icon: Bell,
    badge: 'border-blue-500/30 bg-blue-500/15 text-blue-400',
    label: 'Reminder',
  };
}

export default function NotificationsDrawer({
  open,
  notifications = [],
  unreadCount = 0,
  loading = false,
  onClose,
  onMarkRead,
  onMarkAllRead,
}) {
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
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] backdrop-blur-sm sm:items-start sm:justify-end sm:p-4 sm:pt-16"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-bounce-in flex max-h-[82dvh] w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#121721] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3.5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#10B981]" />
            <h3 className="text-sm font-extrabold text-white">Notifications</h3>
            {unreadCount > 0 && (
              <span className="tabular-nums rounded-full bg-[#E11D48] px-1.5 py-0.5 text-[10px] font-bold text-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all as read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
              aria-label="Close notifications"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {loading && notifications.length === 0 ? (
            <div className="flex items-center justify-center py-10 text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#10B981]" />
              Loading reminders...
            </div>
          ) : notifications.length === 0 ? (
            <div className="py-12 text-center">
              <Bell className="mx-auto h-7 w-7 text-slate-600" />
              <p className="mt-2 text-xs font-semibold text-slate-300">No reminders yet</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Bonus alerts and updates from PlayZone will appear here.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const meta = typeMeta(n.type);
              const Icon = meta.icon;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => !n.isRead && onMarkRead?.(n.id)}
                  className={`w-full rounded-2xl border p-3 text-left transition ${
                    n.isRead
                      ? 'border-white/[0.05] bg-[#0B0E14]/70 opacity-80'
                      : 'border-emerald-500/25 bg-[#0B0E14] hover:border-emerald-500/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase ${meta.badge}`}
                      >
                        <Icon className="h-2.5 w-2.5" />
                        {meta.label}
                      </span>
                      {!n.isRead && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
                      )}
                    </div>
                    <span className="tabular-nums shrink-0 font-mono text-[10px] text-slate-500">
                      {new Date(n.createdAt).toLocaleString([], {
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-bold text-white">{n.title}</div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">{n.message}</p>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
