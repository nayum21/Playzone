import React, { useState } from 'react';
import { Flame, Lock, Play, Users } from 'lucide-react';
import { getGameBannerUrl } from './GameArtwork';

const HOT_GAMES = new Set([
  'colour_prediction',
  'aviator',
  'mines',
  'dragon_tiger',
  'teen_patti',
  'cricket_bbb',
]);
const NEW_GAMES = new Set([
  'balloon_pop',
  'scratch_cards',
  'penalty_shootout',
  'snakes_ladders',
  'quick_ludo',
]);

// Deterministic subtle live player count feel per game id
function getDisplayPlayers(id = '') {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) % 390;
  }
  return 110 + hash;
}

export default function GameCard({ game, onSelect, index = 0 }) {
  const [imgFailed, setImgFailed] = useState(false);
  const isLive = game.status === 'live';
  const bannerSrc = getGameBannerUrl(game);
  const delayMs = Math.min(index, 12) * 45;
  const isHot = HOT_GAMES.has(game.id);
  const isNew = NEW_GAMES.has(game.id);
  const players = getDisplayPlayers(game.id);

  return (
    <button
      type="button"
      onClick={() => onSelect(game)}
      style={{ animationDelay: `${delayMs}ms` }}
      className="stagger-card group relative flex aspect-[4/3] w-full flex-col justify-between overflow-hidden rounded-2xl border border-[#2A161A] bg-[#150F11] text-left shadow-glass transition-all duration-300 hover:-translate-y-1 hover:border-[#FF2E4D]/70 hover:shadow-crimson focus:outline-none focus:ring-2 focus:ring-[#FF2E4D]/60 active:scale-[0.96]"
    >
      {/* Full-bleed background banner image */}
      {bannerSrc && !imgFailed ? (
        <img
          src={bannerSrc}
          alt={game.title}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-110"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#2B0C14] via-[#150F11] to-[#0A0708]">
          <Flame className="h-12 w-12 text-[#FF2E4D]/45" />
        </div>
      )}

      {/* Subtle top vignette + strong bottom dark gradient for crisp readable text */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0A0708]/55 via-transparent to-transparent" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0708] via-[#0A0708]/72 to-transparent" />

      {/* Top Row: LIVE / HOT / NEW Badge + Max Multiplier */}
      <div className="relative z-10 flex w-full items-start justify-between gap-1.5 p-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {isLive ? (
            <span className="live-badge inline-flex items-center gap-1 rounded-full border border-[#FF2E4D]/65 bg-[#1B080C]/90 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#FF2E4D] backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FF2E4D] shadow-[0_0_6px_#FF2E4D]" />
              LIVE
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#2A161A] bg-[#0A0708]/85 px-2 py-0.5 text-[9px] font-semibold text-[#94A3B8] backdrop-blur-md">
              <Lock className="h-2.5 w-2.5" />
              Soon
            </span>
          )}
          {isHot && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-[#FF2E4D] to-[#F97316] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white shadow-crimson-sm">
              <Flame className="h-2.5 w-2.5 fill-current" />
              HOT
            </span>
          )}
          {!isHot && isNew && (
            <span className="rounded-full bg-[#F97316] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white">
              NEW
            </span>
          )}
        </div>

        <span className="shrink-0 rounded-md border border-white/15 bg-[#0A0708]/80 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-[#FDE68A] backdrop-blur-md">
          {game.maxMultiplier}
        </span>
      </div>

      {/* Bottom Row: Title, Player Count & Fiery Play Action */}
      <div className="relative z-10 flex w-full items-end justify-between gap-2 p-2.5 sm:p-3">
        <div className="min-w-0">
          <h3 className="truncate text-xs font-extrabold tracking-tight text-[#F8FAFC] drop-shadow-sm transition-colors group-hover:text-[#FF2E4D] sm:text-[15px]">
            {game.title}
          </h3>
          <div className="mt-0.5 flex items-center gap-1.5 text-[9px] font-medium text-[#94A3B8] sm:gap-2 sm:text-[10px]">
            <span className="truncate">{game.categoryLabel}</span>
            {isLive && (
              <span className="hidden shrink-0 items-center gap-0.5 font-mono text-[9px] text-emerald-300 sm:inline-flex">
                <Users className="h-2.5 w-2.5" />
                {players}
              </span>
            )}
          </div>
        </div>

        {isLive && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF2E4D] to-[#F97316] text-white shadow-crimson-sm transition-transform duration-200 group-hover:scale-110 sm:h-8 sm:w-8">
            <Play className="h-3 w-3 translate-x-[0.5px] fill-current sm:h-3.5 sm:w-3.5" />
          </span>
        )}
      </div>
    </button>
  );
}
