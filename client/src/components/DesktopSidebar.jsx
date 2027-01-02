import React, { memo } from 'react';
import {
  Home,
  Gamepad2,
  Wallet,
  User,
  Zap,
  Flame,
  LogOut,
  Volume2,
  VolumeX,
  Download,
  PlusSquare,
  Headphones,
} from 'lucide-react';
import { GAMES, LIVE_GAMES_COUNT } from '../data/games';

const PRIMARY_NAV = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'games', label: 'All Games', icon: Gamepad2, badge: LIVE_GAMES_COUNT },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'profile', label: 'Profile', icon: User },
];

const QUICK_GAME_IDS = ['colour_prediction', 'dragon_tiger', 'aviator', 'mines'];

function DesktopSidebar({
  activeTab,
  activeGameId,
  isConnected,
  soundEnabled,
  onToggleSound,
  onChangeTab,
  onSelectGame,
  onOpenSupport,
  onLogout,
  pwa,
  apkConfig,
}) {
  const apkUrl = String(apkConfig?.apk_download_url || '').trim();
  const showApk = Boolean(apkConfig?.apk_download_enabled && apkUrl);
  const quickGames = QUICK_GAME_IDS.map((id) => GAMES.find((g) => g.id === id)).filter(Boolean);

  return (
    <aside
      aria-label="Desktop navigation"
      className="hidden lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:w-[228px] lg:shrink-0 lg:flex-col lg:border-r lg:border-white/[0.07] lg:bg-[#0A0D13] xl:w-[244px]"
    >
      {/* Brand */}
      <div className="flex h-[64px] items-center justify-between border-b border-white/[0.07] px-4">
        <button
          type="button"
          onClick={() => onChangeTab('home')}
          className="group flex items-center gap-2.5 text-left focus:outline-none"
        >
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-[#E11D48] transition-transform duration-150 group-active:scale-95">
            <Zap className="h-4 w-4 fill-white text-white" strokeWidth={2.4} />
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0A0D13] ${
                isConnected ? 'bg-[#10B981]' : 'bg-amber-400'
              }`}
            />
          </div>
          <div>
            <div className="text-[17px] font-extrabold leading-tight tracking-tight text-[#F1F5F9]">
              Play<span className="text-[#E11D48]">Zone</span>
            </div>
            <div className="text-[10px] font-medium text-[#64748B]">
              {isConnected ? 'Live Arena' : 'Connecting...'}
            </div>
          </div>
        </button>
      </div>

      {/* Nav Links */}
      <div className="flex-1 space-y-5 overflow-y-auto p-3">
        <nav className="space-y-1">
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
            Menu
          </div>
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id && !(item.id === 'games' && activeGameId);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#E11D48]/15 text-white ring-1 ring-[#E11D48]/35'
                    : 'text-[#94A3B8] hover:bg-white/[0.04] hover:text-[#F1F5F9]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#E11D48]' : ''}`} />
                <span className="truncate">{item.label}</span>
                {item.badge && (
                  <span className="tabular-nums ml-auto rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold text-[#94A3B8]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Quick Play Shortcuts */}
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
            <Flame className="h-3 w-3 text-[#E11D48]" />
            Popular
          </div>
          {quickGames.map((game) => {
            const active = activeTab === 'games' && activeGameId === game.id;
            return (
              <button
                key={game.id}
                type="button"
                onClick={() => onSelectGame(game)}
                className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-white/[0.08] text-white'
                    : 'text-[#94A3B8] hover:bg-white/[0.04] hover:text-[#F1F5F9]'
                }`}
              >
                <span className="truncate">{game.title}</span>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
              </button>
            );
          })}
        </div>

        {/* App Downloads */}
        {(showApk || pwa?.canInstall) && (
          <div className="space-y-1.5 rounded-2xl border border-white/[0.06] bg-[#121721] p-2.5">
            {showApk && (
              <a
                href={apkUrl}
                download="PlayZone.apk"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-crimson flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
              >
                <Download className="h-3.5 w-3.5" />
                Download APK
              </a>
            )}
            {pwa?.canInstall && (
              <button
                type="button"
                onClick={pwa.triggerInstall}
                className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] text-[11px] font-semibold text-[#F1F5F9] transition hover:bg-white/[0.08]"
              >
                <PlusSquare className="h-3.5 w-3.5 text-[#94A3B8]" />
                Add to Home Screen
              </button>
            )}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="space-y-1.5 border-t border-white/[0.07] p-3">
        <button
          type="button"
          onClick={onOpenSupport}
          className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold text-[#94A3B8] transition hover:bg-emerald-500/10 hover:text-emerald-300"
        >
          <Headphones className="h-4 w-4 text-[#10B981]" />
          Customer Support
        </button>
        <button
          type="button"
          onClick={onToggleSound}
          className="flex min-h-[38px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold text-[#94A3B8] transition hover:bg-white/[0.04] hover:text-white"
        >
          <span>Sound Effects</span>
          {soundEnabled ? (
            <Volume2 className="h-4 w-4 text-[#10B981]" />
          ) : (
            <VolumeX className="h-4 w-4 text-[#64748B]" />
          )}
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold text-[#94A3B8] transition hover:bg-rose-500/10 hover:text-rose-300"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </aside>
  );
}

export default memo(DesktopSidebar);
