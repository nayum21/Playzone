import React, { memo, useMemo, useState } from 'react';
import { Search, X, Sparkles, Flame, Radio, ChevronRight, ShieldCheck } from 'lucide-react';
import { CATEGORIES, GAMES, LIVE_GAMES_COUNT } from '../data/games';
import GameCard from './GameCard';
import InstallAppBanner from './InstallAppBanner';

function LobbyView({
  username,
  colorGame,
  onSelectGame,
  pwa = null,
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
    <div className="animate-fade-in-up space-y-5">
      {showHero && (
        <section className="glass-card relative overflow-hidden rounded-3xl border-[#FF2E4D]/35 p-5 shadow-crimson sm:p-6">
          <div className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-[#FF2E4D]/22 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 left-10 h-44 w-44 rounded-full bg-[#F97316]/15 blur-3xl" />
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-lg">
              <div className="live-badge inline-flex items-center gap-1.5 rounded-full border border-[#FF2E4D]/50 bg-[#230B10]/90 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#FF2E4D]">
                <Sparkles className="h-3 w-3" />
                {GAMES.length} Games • {LIVE_GAMES_COUNT} LIVE NOW
              </div>
              <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#F8FAFC] sm:text-3xl">
                Welcome back,{' '}
                <span className="bg-gradient-to-r from-[#FF2E4D] via-[#EF4444] to-[#F97316] bg-clip-text text-transparent">
                  {username || 'Player'}
                </span>
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8] sm:text-sm">
                One atomic PostgreSQL wallet across every arena. Play Colour Prediction, Mines,
                Dragon Tiger, Andar Bahar, Dice, 7 Up 7 Down &amp; Coin Flip live now.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onSelectGame(GAMES.find((g) => g.id === 'colour_prediction'))}
              className="btn-crimson cta-pulse-ring inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl px-5 py-3 text-xs font-extrabold sm:text-sm"
            >
              <Radio className="h-4 w-4" />
              Play Now
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#2A161A] pt-3.5 text-[11px] font-medium text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-[#FF2E4D]" />
              Round #{colorGame?.roundCode || '—'} •{' '}
              <span className="font-mono font-bold text-[#F97316]">
                00:{String(colorGame?.secondsLeft ?? 0).padStart(2, '0')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Atomic ledger settlement
            </span>
          </div>
        </section>
      )}

      {showHero && <InstallAppBanner pwa={pwa} />}

      {/* Search + Live Toggle + Category Filter Tabs */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center gap-2 rounded-2xl border border-[#2A161A] bg-[#150F11] px-3.5 py-2.5 transition focus-within:border-[#FF2E4D]/65 focus-within:shadow-crimson-sm">
            <Search className="h-4 w-4 shrink-0 text-[#94A3B8]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search all 24 games..."
              className="w-full bg-transparent text-xs text-[#F8FAFC] outline-none placeholder:text-[#94A3B8]/70 sm:text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-[#94A3B8] hover:text-white"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setLiveOnly((v) => !v)}
            className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition active:scale-95 ${
              liveOnly
                ? 'border-[#FF2E4D]/60 bg-[#FF2E4D]/20 text-rose-200 shadow-crimson-sm'
                : 'border-[#2A161A] bg-[#150F11] text-[#94A3B8] hover:border-[#FF2E4D]/40 hover:text-[#F8FAFC]'
            }`}
          >
            <span className="h-2 w-2 animate-live-pulse rounded-full bg-[#FF2E4D]" />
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
                className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-95 ${
                  active
                    ? 'bg-gradient-to-r from-[#FF2E4D]/25 to-[#F97316]/20 text-[#F8FAFC] ring-1 ring-[#FF2E4D]/50 shadow-crimson-sm'
                    : 'border border-[#2A161A] bg-[#150F11] text-[#94A3B8] hover:border-[#FF2E4D]/35 hover:text-[#F8FAFC]'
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
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-base font-extrabold tracking-tight text-[#F8FAFC] sm:text-lg">
                  {section.label}
                </h2>
                <button
                  type="button"
                  onClick={() => setCategory(section.id)}
                  className="text-xs font-semibold text-[#FF2E4D] hover:text-[#F97316]"
                >
                  {section.games.filter((g) => g.status === 'live').length} live / {section.games.length}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3">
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
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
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
