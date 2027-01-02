import React, { memo } from 'react';
import { Wallet, Plus, User, Volume2, VolumeX, Bell } from 'lucide-react';
import AnimatedBalance from './AnimatedBalance';
import PlayZoneLogo from './PlayZoneLogo';
import { soundManager } from '../utils/soundManager';

function Header({
  balance,
  balanceBump,
  pageTitle,
  onLogoClick,
  onWalletClick,
  onProfileClick,
  isConnected,
  username,
  soundEnabled = true,
  onToggleSound,
  unreadCount = 0,
  onNotificationsClick,
}) {
  return (
    <header className="sticky top-0 z-40 overflow-x-hidden border-b border-white/[0.07] bg-[#0D1017]/95 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
      <div className="mx-auto flex h-[56px] w-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:h-[60px] sm:px-6 lg:h-[64px] lg:px-8">
        {/* Mobile & Tablet Brand Logo */}
        <button
          type="button"
          onClick={onLogoClick}
          className="group flex shrink-0 items-center text-left transition-transform focus:outline-none active:scale-95 lg:hidden"
        >
          <span className="relative inline-flex">
            <PlayZoneLogo size={32} wordmarkClassName="hidden min-[430px]:flex" />
            <span
              className={`absolute -bottom-0.5 left-[23px] h-2 w-2 rounded-full border-2 border-[#0D1017] ${
                isConnected ? 'bg-[#10B981]' : 'bg-amber-400'
              }`}
              title={isConnected ? 'Connected' : 'Connecting...'}
            />
          </span>
        </button>

        {/* Laptop & PC Section Title */}
        <div className="hidden min-w-0 items-center gap-3 lg:flex">
          <h2 className="truncate text-base font-bold tracking-tight text-[#F1F5F9]">
            {pageTitle || 'Lobby'}
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.06] bg-[#161B24] px-2.5 py-0.5 text-[10px] font-semibold text-[#94A3B8]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isConnected ? 'bg-[#10B981]' : 'bg-amber-400'
              }`}
            />
            {isConnected ? 'Live' : 'Syncing'}
          </span>
        </div>

        {/* Compact Wallet Pill + Clean Action Icons */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onWalletClick}
            className={`flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#161B24] py-0.5 pl-2.5 pr-1 transition-colors duration-150 ease-out hover:border-white/[0.16] active:scale-95 sm:min-h-[40px] sm:gap-2 sm:py-1 sm:pl-3.5 sm:pr-1.5 ${
              balanceBump ? 'border-[#10B981]/50' : ''
            }`}
            title="Wallet & Deposit"
          >
            <Wallet className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
            <AnimatedBalance
              value={balance}
              prefix="₹"
              className="tabular-nums whitespace-nowrap font-mono text-xs font-semibold text-[#F1F5F9] sm:text-[13px]"
            />
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#10B981] text-[#052E1E] transition-transform duration-150 ease-out hover:scale-105">
              <Plus className="h-3.5 w-3.5 stroke-[2.8]" />
            </span>
          </button>

          <button
            type="button"
            onClick={onNotificationsClick}
            title="Notifications"
            aria-label="Open notifications"
            className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-[#161B24] text-[#F1F5F9] transition-colors duration-150 ease-out hover:border-white/[0.16] active:scale-95 sm:h-10 sm:w-10"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="tabular-nums absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E11D48] px-1 text-[9px] font-bold leading-none text-white ring-2 ring-[#0D1017]">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (onToggleSound) onToggleSound();
              else soundManager.toggleSound();
            }}
            title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ease-out active:scale-95 sm:h-10 sm:w-10 ${
              soundEnabled
                ? 'border-white/[0.08] bg-[#161B24] text-[#F1F5F9] hover:border-white/[0.16]'
                : 'border-white/[0.06] bg-[#161B24]/60 text-[#64748B] hover:text-[#94A3B8]'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onProfileClick}
            className="hidden h-10 shrink-0 items-center gap-2 rounded-full border border-white/[0.08] bg-[#161B24] px-3 text-xs font-semibold text-[#F1F5F9] transition-colors duration-150 ease-out hover:border-white/[0.16] active:scale-95 sm:inline-flex"
            title="Profile"
            aria-label="Open Profile"
          >
            <User className="h-4 w-4 text-[#94A3B8]" />
            <span className="hidden max-w-[110px] truncate md:inline">
              {username || 'Profile'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}

export default memo(Header);
