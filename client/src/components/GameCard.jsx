import React, { useState } from 'react';
import { Flame, Lock, Play, Users } from 'lucide-react';
import { getGameAccentColor, getGameBannerUrl } from './GameArtwork';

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

function getDisplayPlayers(id = '') {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) % 390;
  }
  return 110 + hash;
}

export default function GameCard({ game, onSelect, index = 0, accentColor }) {
  const [imgFailed, setImgFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const isLive = game.status === 'live';
  const bannerSrc = getGameBannerUrl(game);
  const accent = accentColor || getGameAccentColor(game);
  const delayMs = Math.min(index, 12) * 40;
  const isHot = HOT_GAMES.has(game.id);
  const isNew = NEW_GAMES.has(game.id);
  const players = getDisplayPlayers(game.id);

  return (
    <button
      type="button"
      onClick={() => onSelect(game)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        animationDelay: `${delayMs}ms`,
        borderColor: hovered ? accent : 'rgba(255,255,255,0.12)',
        boxShadow: hovered
          ? `0 14px 32px -10px ${accent}77, 0 0 0 1px ${accent}55`
          : '0 8px 24px rgba(0,0,0,0.45)',
      }}
      className="stagger-card group relative flex aspect-[4/3] w-full flex-col justify-between overflow-hidden rounded-2xl border bg-[#111114] text-left transition-all duration-300 hover:-translate-y-1 focus:outline-none active:scale-[0.96]"
    >
      {/* Full-bleed vibrant game banner — NO uniform red tint or filter */}
      {bannerSrc && !imgFailed ? (
        <img
          src={bannerSrc}
          alt={game.title}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        />
      ) : (
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{
            backgroundImage: `radial-gradient(circle at 50% 45%, ${accent}44, #0A0708 80%)`,
          }}
        >
          <Flame className="h-12 w-12" style={{ color: accent, opacity: 0.6 }} />
        </div>
      )}

      {/* Clean neutral bottom gradient so real banner colors stay bright & readable */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

      {/* Top Row: Unique per-game accent badges + Max Multiplier */}
      <div className="relative z-10 flex w-full items-start justify-between gap-1.5 p-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {isLive ? (
            <span
              className="inline-flex animate-live-pulse items-center gap-1 rounded-full border bg-black/75 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider backdrop-blur-md"
              style={{ borderColor: `${accent}88`, color: accent }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: accent, boxShadow: `0 0 6px ${accent}` }}
              />
              LIVE
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/75 px-2 py-0.5 text-[9px] font-semibold text-slate-300 backdrop-blur-md">
              <Lock className="h-2.5 w-2.5" />
              Soon
            </span>
          )}
          {isHot && (
            <span
              className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#0A0708]"
              style={{ backgroundColor: accent }}
            >
              <Flame className="h-2.5 w-2.5 fill-current" />
              HOT
            </span>
          )}
          {!isHot && isNew && (
            <span
              className="rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#0A0708]"
              style={{ backgroundColor: accent }}
            >
              NEW
            </span>
          )}
        </div>

        <span className="shrink-0 rounded-md border border-white/15 bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-white backdrop-blur-md">
          {game.maxMultiplier}
        </span>
      </div>

      {/* Bottom Row: Crisp Title, Category, Live Players & Accent Play Button */}
      <div className="relative z-10 flex w-full items-end justify-between gap-2 p-2.5 sm:p-3">
        <div className="min-w-0">
          <h3 className="truncate text-xs font-extrabold tracking-tight text-white drop-shadow sm:text-[15px]">
            {game.title}
          </h3>
          <div className="mt-0.5 flex items-center gap-1.5 text-[9px] font-medium text-slate-200/85 sm:gap-2 sm:text-[10px]">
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
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-[#0A0708] shadow-lg transition-transform duration-200 group-hover:scale-110 sm:h-8 sm:w-8"
            style={{
              backgroundColor: accent,
              boxShadow: `0 0 14px -2px ${accent}AA`,
            }}
          >
            <Play className="h-3 w-3 translate-x-[0.5px] fill-current sm:h-3.5 sm:w-3.5" />
          </span>
        )}
      </div>
    </button>
  );
}
