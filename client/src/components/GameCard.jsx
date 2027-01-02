import React, { memo, useCallback, useState } from 'react';
import { Lock, Play } from 'lucide-react';
import { getGameBannerUrl } from './GameArtwork';

function GameCard({ game, onSelect, index = 0 }) {
  const [imgFailed, setImgFailed] = useState(false);
  const isLive = game.status === 'live';
  const bannerSrc = getGameBannerUrl(game);
  const delayMs = Math.min(index, 6) * 24;

  const handleClick = useCallback(() => onSelect(game), [onSelect, game]);

  return (
    <button
      type="button"
      onClick={handleClick}
      style={{ animationDelay: `${delayMs}ms` }}
      className="stagger-card group relative flex aspect-[4/3] w-full flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.07] bg-[#161B24] text-left transition-[transform,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-white/[0.18] focus:outline-none active:scale-[0.98]"
    >
      {/* Full-bleed photorealistic studio banner */}
      {bannerSrc && !imgFailed ? (
        <img
          src={bannerSrc}
          alt={game.title}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-150 ease-out group-hover:scale-[1.03]"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-[#161B24]">
          <Play className="h-8 w-8 text-[#64748B]" />
        </div>
      )}

      {/* Clean neutral bottom gradient so artwork stays vibrant and titles stay crisp */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0E14]/95 via-[#0B0E14]/40 to-transparent" />

      {/* Top Row: At most ONE minimal subtle pill badge */}
      <div className="relative z-10 flex w-full items-start justify-start p-2.5">
        {isLive ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#0B0E14]/80 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#F1F5F9]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            LIVE
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#0B0E14]/80 px-2 py-0.5 text-[10px] font-medium text-[#94A3B8]">
            <Lock className="h-2.5 w-2.5" />
            Soon
          </span>
        )}
      </div>

      {/* Bottom Row: Clean Title, Category & crisp tabular multiplier pill */}
      <div className="relative z-10 flex w-full items-end justify-between gap-2 px-3 pb-3 pt-1">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[13px] font-bold leading-snug text-[#F1F5F9] sm:text-[15px]">
            {game.title}
          </h3>
          <div className="truncate text-[10px] font-medium leading-snug text-[#94A3B8] sm:text-[11px]">
            {game.categoryLabel}
          </div>
        </div>

        <span className="tabular-nums shrink-0 rounded-md border border-[#10B981]/25 bg-[#0B0E14]/80 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-[#34D399] sm:text-[11px]">
          {game.maxMultiplier}
        </span>
      </div>
    </button>
  );
}

export default memo(GameCard);
