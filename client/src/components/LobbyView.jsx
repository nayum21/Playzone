import React, { memo, useMemo, useState } from 'react';
import {
  Search,
  X,
  Flame,
  Radio,
  ChevronRight,
  ShieldCheck,
  Wallet,
  Gift,
  Headphones,
} from 'lucide-react';
import { CATEGORIES, GAMES, LIVE_GAMES_COUNT } from '../data/games';
import GameCard from './GameCard';
import InstallAppBanner from './InstallAppBanner';

function LobbyView({
  username,
  colorGame,
  onSelectGame,
  onOpenWallet = null,
  onOpenProfile = null,
  onOpenSupport = null,
  pwa = null,
  apkConfig = null,
  showHero = true,
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [liveOnly, setLiveOnly] = useState(false);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GAMES.filter((game) => {
      if (category !== 'all' && game.category !== category) return false;
      if (liveOnly && game.status !== 'live') return false;
      if (q) {
        return (
          game.title.toLowerCase().includes(q) ||
          game.categoryLabel.toLowerCase().includes(q) ||
          game.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [search, category, liveOnly]);

  const groupedSections = useMemo(() => {
    if (category !== 'all' || search.trim() || liveOnly) {
      return null;
    }
    return CATEGORIES.filter((c) => c.id !== 'all').map((cat) => ({
      ...cat,
      games: GAMES.filter((g) => g.category === cat.id),
    }));
  }, [category, search, liveOnly]);

  return (
    <div className="animate-fade-in-up space-y-4 sm:space-y-5">
      {showHero && (
        <section className="glass-card relative overflow-hidden rounded-2xl p-4 sm:p-5 lg:p-6">
          <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/25 bg-[#10B981]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#34D399]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                {LIVE_GAMES_COUNT} Live Games
              </div>
              <h1 className="fluid-h1 mt-2 font-bold tracking-tight text-[#F1F5F9]">
                Welcome back, {username || 'Player'}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8] sm:text-sm">
                Fast UPI deposits, instant payouts, and 24 live games.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onSelectGame(GAMES.find((g) => g.id === 'colour_prediction'))}
              className="btn-crimson inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-semibold sm:w-auto sm:text-sm"
            >
              <Radio className="h-4 w-4" />
              Play Colour Live
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Quick action pills (mobile-first, zero overlap with game cards) */}
          <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-white/[0.07] pt-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <div className="col-span-3 grid grid-cols-3 gap-2 sm:flex sm:items-center">
              {onOpenWallet && (
                <button
                  type="button"
                  onClick={onOpenWallet}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-[#10B981]/25 bg-[#10B981]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#34D399] transition hover:bg-[#10B981]/15 active:scale-95"
                >
                  <Wallet className="h-3.5 w-3.5 shrink-0" />
                  <span>Deposit</span>
                </button>
              )}
              {onOpenProfile && (
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-500/15 active:scale-95"
                >
                  <Gift className="h-3.5 w-3.5 shrink-0" />
                  <span>Refer</span>
                </button>
              )}
              {onOpenSupport && (
                <button
                  type="button"
                  onClick={onOpenSupport}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-[#F1F5F9] transition hover:border-white/[0.2] hover:bg-white/[0.08] active:scale-95"
                >
                  <Headphones className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  <span>Support</span>
                </button>
              )}
            </div>

            <div className="col-span-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-[#94A3B8] sm:justify-end">
              <span className="inline-flex items-center gap-1.5">
                <Flame className="h-3.5 w-3.5 text-[#E11D48]" />
                Round #{colorGame?.roundCode || '—'} ·{' '}
                <span className="tabular-nums font-mono font-semibold text-[#F1F5F9]">
                  00:{String(colorGame?.secondsLeft ?? 0).padStart(2, '0')}
                </span>
              </span>
              <span className="hidden items-center gap-1.5 sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                Verified secure wallet
              </span>
            </div>
          </div>
        </section>
      )}

      {showHero && <InstallAppBanner pwa={pwa} apkConfig={apkConfig} />}

      {/* Search + Live Toggle + Category Filter Tabs */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/[0.07] bg-[#161B24] px-3.5 py-2.5 transition-colors duration-150 focus-within:border-white/[0.18]">
            <Search className="h-4 w-4 shrink-0 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search games..."
              className="w-full bg-transparent text-xs text-[#F1F5F9] outline-none placeholder:text-[#64748B] sm:text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-[#64748B] hover:text-[#F1F5F9]"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setLiveOnly((v) => !v)}
            className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors duration-150 active:scale-95 ${
              liveOnly
                ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#34D399]'
                : 'border-white/[0.07] bg-[#161B24] text-[#94A3B8] hover:border-white/[0.16] hover:text-[#F1F5F9]'
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            Live Only ({LIVE_GAMES_COUNT})
          </button>
        </div>

        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
          {CATEGORIES.map((tab) => {
            const count =
              tab.id === 'all'
                ? GAMES.length
                : GAMES.filter((g) => g.category === tab.id).length;
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors duration-150 active:scale-95 ${
                  active
                    ? 'border-[#E11D48]/40 bg-[#E11D48] text-white'
                    : 'border-white/[0.07] bg-[#161B24] text-[#94A3B8] hover:border-white/[0.16] hover:text-[#F1F5F9]'
                }`}
              >
                {tab.label} <span className="ml-1 font-mono text-[10px] opacity-75">{count}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Games Grid (Grouped by 4 categories on default view, flat when searching/filtering) */}
      {groupedSections ? (
        <div className="space-y-6">
          {groupedSections.map((section) => (
            <section key={section.id}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[15px] font-bold tracking-tight text-[#F1F5F9] sm:text-base">
                  {section.label}
                </h2>
                <button
                  type="button"
                  onClick={() => setCategory(section.id)}
                  className="text-xs font-medium text-[#94A3B8] transition-colors hover:text-[#F1F5F9]"
                >
                  View all ({section.games.length})
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                {section.games.map((game, idx) => (
                  <GameCard key={game.id} game={game} onSelect={onSelectGame} index={idx} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : filteredGames.length === 0 ? (
        <div className="glass-card rounded-3xl p-8 text-center">
          <p className="text-sm font-bold text-[#F8FAFC]">No games match your search</p>
          <p className="mt-1 text-xs text-[#94A3B8]">Try clearing the filter or search query.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategory('all');
              setLiveOnly(false);
            }}
            className="btn-crimson mt-4 rounded-xl px-4 py-2 text-xs font-bold"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <section>
          <div className="mb-2.5 flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Showing {filteredGames.length} game(s)</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {filteredGames.map((game, idx) => (
              <GameCard key={game.id} game={game} onSelect={onSelectGame} index={idx} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default memo(LobbyView);
