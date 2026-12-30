import React from 'react';
import {
  User,
  ShieldCheck,
  Mail,
  Smartphone,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  LogOut,
  Calendar,
} from 'lucide-react';
import { formatMoney } from '../api/client';

export default function ProfileView({
  user,
  balance,
  soundEnabled,
  onToggleSound,
  isConnected,
  onLogout,
}) {
  return (
    <div className="animate-fade-in-up space-y-4">
      <section className="glass-card relative overflow-hidden rounded-3xl p-5">
        <div className="pointer-events-none absolute -left-8 -top-8 h-32 w-32 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-emerald-sm">
            <User className="h-8 w-8 text-[#06120D]" strokeWidth={2.3} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-extrabold text-white">
                {user?.username || 'Player'}
              </h2>
              <span className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                {user?.role || 'user'}
              </span>
            </div>
            <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              {user?.is_verified ? 'OTP Verified Account' : 'Verification Pending'}
            </div>
            <div className="mt-1 font-mono text-xs text-slate-400">
              Wallet: <span className="font-bold text-white">{formatMoney(balance)}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="glass-card divide-y divide-white/[0.06] rounded-3xl">
        <div className="flex items-center gap-3 p-4">
          <Smartphone className="h-4 w-4 text-emerald-400" />
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Phone</div>
            <div className="truncate font-mono text-xs font-semibold text-white">
              {user?.phone || 'Not linked'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 p-4">
          <Mail className="h-4 w-4 text-emerald-400" />
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Email</div>
            <div className="truncate text-xs font-semibold text-white">
              {user?.email || 'Not linked'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 p-4">
          <Calendar className="h-4 w-4 text-emerald-400" />
          <div>
            <div className="text-[11px] text-slate-400">Member Since</div>
            <div className="text-xs font-semibold text-white">
              {user?.created_at
                ? new Date(user.created_at).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })
                : '—'}
            </div>
          </div>
        </div>
      </section>

      <section className="glass-card divide-y divide-white/[0.06] rounded-3xl">
        <div className="flex items-center justify-between p-4">
          <div className="flex items-center gap-3">
            {isConnected ? (
              <Wifi className="h-5 w-5 text-emerald-400" />
            ) : (
              <WifiOff className="h-5 w-5 text-amber-400" />
            )}
            <div>
              <div className="text-sm font-bold text-white">Live Socket Connection</div>
              <div className="text-xs text-slate-400">
                {isConnected ? 'Authenticated room active' : 'Reconnecting to server...'}
              </div>
            </div>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              isConnected
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {isConnected ? 'Online' : 'Offline'}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          className="flex w-full items-center justify-between p-4 text-left transition hover:bg-white/[0.02]"
        >
          <div className="flex items-center gap-3">
            {soundEnabled ? (
              <Volume2 className="h-5 w-5 text-emerald-400" />
            ) : (
              <VolumeX className="h-5 w-5 text-slate-400" />
            )}
            <div>
              <div className="text-sm font-bold text-white">Sound Effects</div>
              <div className="text-xs text-slate-400">Audio chime on round wins &amp; credits</div>
            </div>
          </div>
          <div
            className={`flex h-6 w-11 items-center rounded-full p-0.5 transition ${
              soundEnabled ? 'bg-emerald-500 justify-end' : 'bg-white/15 justify-start'
            }`}
          >
            <span className="h-5 w-5 rounded-full bg-white shadow" />
          </div>
        </button>

        <div className="p-4">
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 py-2.5 text-xs font-bold text-rose-200 transition hover:bg-rose-500/20"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
}
