import React, { memo } from 'react';
import { Wallet, Zap, Plus, Loader2, User, Shield, Download, Volume2, VolumeX } from 'lucide-react';
import AnimatedBalance from './AnimatedBalance';
import { soundManager } from '../utils/soundManager';

function Header({
  balance,
  balanceBump,
  onLogoClick,
  onWalletClick,
  onProfileClick,
  onAdminClick,
  isAdmin = false,
  isConnected,
  showDemoTopup = false,
  addingFunds = false,
  onDemoTopup,
  username,
  pwa = null,
  soundEnabled = true,
  onToggleSound,
}) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#2A161A] bg-[#0A0708]/90 backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:px-5">
        {/* App Logo */}
        <button
          type="button"
          onClick={onLogoClick}
          className="group flex shrink-0 items-center gap-2.5 text-left focus:outline-none"
        >
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF2E4D] to-[#F97316] shadow-crimson-sm transition-transform group-hover:scale-105 group-active:scale-95">
            <Zap className="h-5 w-5 fill-white text-white" strokeWidth={2.2} />
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0A0708] ${
                isConnected ? 'animate-live-pulse bg-emerald-400' : 'bg-amber-400'
              }`}
              title={isConnected ? 'Live server connected' : 'Connecting...'}
            />
          </div>
          <div className="leading-tight">
            <span className="text-base font-extrabold tracking-tight text-[#F8FAFC] sm:text-lg">
              Play<span className="text-[#FF2E4D]">Zone</span>
            </span>
            <span className="hidden text-[10px] font-medium uppercase tracking-widest text-[#94A3B8] sm:block">
              Crimson Arena
            </span>
          </div>
        </button>

        {/* Right Controls: Live Balance + Optional Test Credit + Admin + Profile */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onWalletClick}
            className={`flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-[#150F11] px-2.5 py-1.5 transition hover:scale-[1.02] hover:border-emerald-400/60 active:scale-95 sm:px-3.5 sm:py-2 ${
              balanceBump ? 'animate-balance-pop border-emerald-400/70 shadow-emerald-sm' : ''
            }`}
            title="Open Wallet"
          >
            <Wallet className="h-4 w-4 shrink-0 text-emerald-400" />
            <AnimatedBalance
              value={balance}
              prefix="₹"
              className="whitespace-nowrap font-mono text-xs font-bold text-emerald-300 sm:text-sm"
            />
          </button>

          {isAdmin && showDemoTopup && (
            <button
              type="button"
              onClick={onDemoTopup}
              disabled={addingFunds}
              title="Add test funds (dev mode only)"
              className="btn-crimson hidden shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-60 sm:inline-flex"
            >
              {addingFunds ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5 stroke-[3]" />
              )}
              <span>Add Demo</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (onToggleSound) onToggleSound();
              else soundManager.toggleSound();
            }}
            title={soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
            aria-label={soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
            className={`inline-flex shrink-0 items-center justify-center rounded-xl border p-2 transition active:scale-95 ${
              soundEnabled
                ? 'border-[#FF2E4D]/40 bg-[#FF2E4D]/15 text-[#FF2E4D] hover:bg-[#FF2E4D]/25'
                : 'border-[#2A161A] bg-[#150F11] text-[#94A3B8] hover:text-white'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {pwa?.canInstall && (
            <button
              type="button"
              onClick={pwa.triggerInstall}
              className="hidden shrink-0 items-center gap-1 rounded-xl border border-[#FF2E4D]/45 bg-[#FF2E4D]/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 transition hover:scale-[1.02] hover:bg-[#FF2E4D] hover:text-white active:scale-95 md:inline-flex md:px-3 md:py-2 md:text-xs"
              title="Install PlayZone App"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={onAdminClick}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#FF2E4D]/45 bg-[#FF2E4D]/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 transition hover:scale-[1.02] hover:bg-[#FF2E4D] hover:text-white active:scale-95 sm:px-3 sm:py-2 sm:text-xs"
              title="Open Admin Panel"
            >
              <Shield className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={onProfileClick}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#2A161A] bg-[#150F11] px-2.5 py-1.5 text-xs font-bold text-[#F8FAFC] transition hover:border-[#FF2E4D]/55 hover:bg-[#FF2E4D]/10 active:scale-95 sm:px-3 sm:py-2"
            title="Open Profile & User Panel"
            aria-label="Open Profile"
          >
            <User className="h-4 w-4 text-[#FF2E4D]" />
            <span className="hidden max-w-[96px] truncate md:inline">
              {username || 'Profile'}
            </span>
            <span className="hidden sm:inline md:hidden">Profile</span>
          </button>
        </div>
      </div>
    </header>
  );
}

export default memo(Header);
