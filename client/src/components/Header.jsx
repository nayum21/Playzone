import React, { memo } from 'react';
import { Wallet, Plus, User, Shield, Volume2, VolumeX, Zap } from 'lucide-react';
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
  username,
  soundEnabled = true,
  onToggleSound,
}) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#0D1017]/95">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-3">
        {/* Minimal Brand Logo */}
        <button
          type="button"
          onClick={onLogoClick}
          className="group flex shrink-0 items-center gap-2 text-left focus:outline-none"
        >
          <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-[#E11D48] transition-transform duration-150 ease-out group-active:scale-95">
            <Zap className="h-4 w-4 fill-white text-white" strokeWidth={2.4} />
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-[#0D1017] ${
                isConnected ? 'bg-[#10B981]' : 'bg-amber-400'
              }`}
              title={isConnected ? 'Connected' : 'Connecting...'}
            />
          </div>
          <span className="text-[17px] font-bold tracking-tight text-[#F1F5F9]">
            Play<span className="text-[#E11D48]">Zone</span>
          </span>
        </button>

        {/* Compact Wallet Pill + Clean Action Icons */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onWalletClick}
            className={`flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#161B24] py-1 pl-3 pr-1 transition-colors duration-150 ease-out hover:border-white/[0.16] active:scale-95 ${
              balanceBump ? 'border-[#10B981]/50' : ''
            }`}
            title="Wallet & Deposit"
          >
            <Wallet className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
            <AnimatedBalance
              value={balance}
              prefix="₹ "
              className="tabular-nums whitespace-nowrap font-mono text-xs font-semibold text-[#F1F5F9] sm:text-[13px]"
            />
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#10B981] text-[#052E1E] transition-transform duration-150 ease-out hover:scale-105">
              <Plus className="h-3.5 w-3.5 stroke-[2.8]" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onToggleSound) onToggleSound();
              else soundManager.toggleSound();
            }}
            title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ease-out active:scale-95 ${
              soundEnabled
                ? 'border-white/[0.08] bg-[#161B24] text-[#F1F5F9] hover:border-white/[0.16]'
                : 'border-white/[0.06] bg-[#161B24]/60 text-[#64748B] hover:text-[#94A3B8]'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={onAdminClick}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[#E11D48]/30 bg-[#E11D48]/10 px-2.5 text-[11px] font-semibold text-[#F43F5E] transition-colors duration-150 ease-out hover:bg-[#E11D48]/20 active:scale-95"
              title="Admin Panel"
            >
              <Shield className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={onProfileClick}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#161B24] px-2.5 text-xs font-semibold text-[#F1F5F9] transition-colors duration-150 ease-out hover:border-white/[0.16] active:scale-95"
            title="Profile"
            aria-label="Open Profile"
          >
            <User className="h-4 w-4 text-[#94A3B8]" />
            <span className="hidden max-w-[92px] truncate md:inline">
              {username || 'Profile'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}

export default memo(Header);
