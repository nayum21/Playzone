import React, { useMemo, useState } from 'react';
import { Search, X, Sparkles, Flame, Radio, ChevronRight, ShieldCheck } from 'lucide-react';
import { CATEGORIES, GAMES, LIVE_GAMES_COUNT } from '../data/games';
import GameCard from './GameCard';

export default function LobbyView({
  username,
  colorGame,
  onSelectGame,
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
        <section className="glass-card relative overflow-hidden rounded-3xl border-emerald-500/25 p-5 sm:p-6">
          <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-emerald-500/20 blur-3xl" />
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-lg">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                <Sparkles className="h-3 w-3" />
                {GAMES.length} Games • {LIVE_GAMES_COUNT} Live Now
              </div>
              <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Welcome back,{' '}
                <span className="bg-gradient-to-r from-emerald-300 to-teal-300 bg-clip-text text-transparent">
                  {username || 'Player'}
                </span>
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                One atomic PostgreSQL wallet across every arena. Play Colour Prediction, Mines,
                Dragon Tiger, Andar Bahar, Dice, 7 Up 7 Down &amp; Coin Flip live now.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onSelectGame(GAMES.find((g) => g.id === 'colour_prediction'))}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 px-5 py-3 text-xs font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-95 sm:text-sm"
            >
              <Radio className="h-4 w-4" />
              Colour Prediction
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/[0.07] pt-3.5 text-[11px] font-medium text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-emerald-400" />
              Round #{colorGame?.roundCode || '—'} •{' '}
              <span className="font-mono text-emerald-300">
                00:{String(colorGame?.secondsLeft ?? 0).padStart(2, '0')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-300" />
              Atomic ledger settlement
            </span>
          </div>
        </section>
      )}

      {/* Search + Live Toggle + Category Filter Tabs */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center gap-2 rounded-2xl border border-white/10 bg-[#0F141F]/90 px-3.5 py-2.5 focus-within:border-emerald-400/55">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search all 24 games..."
              className="w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-500 sm:text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-slate-400 hover:text-white"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setLiveOnly((v) => !v)}
            className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
              liveOnly
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300 shadow-emerald-sm'
                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:text-white'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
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
                className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                    : 'border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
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
                <h2 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                  {section.label}
                </h2>
                <button
                  type="button"
                  onClick={() => setCategory(section.id)}
                  className="text-xs font-semibold text-emerald-300 hover:text-emerald-200"
                >
                  {section.games.filter((g) => g.status === 'live').length} live / {section.games.length}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {section.games.map((game) => (
                  <GameCard key={game.id} game={game} onSelect={onSelectGame} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : filteredGames.length === 0 ? (
        <div className="glass-card rounded-3xl p-8 text-center">
          <p className="text-sm font-bold text-white">No games match your search</p>
          <p className="mt-1 text-xs text-slate-400">Try clearing the filter or search query.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategory('all');
              setLiveOnly(false);
            }}
            className="mt-4 rounded-xl bg-emerald-500/20 px-4 py-2 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/35"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <section>
          <div className="mb-2.5 flex items-center justify-between text-xs text-slate-400">
            <span>Showing {filteredGames.length} game(s)</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {filteredGames.map((game) => (
              <GameCard key={game.id} game={game} onSelect={onSelectGame} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
