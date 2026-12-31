import React from 'react';
import { Lock, Play } from 'lucide-react';
import GameArtwork from './GameArtwork';

export default function GameCard({ game, onSelect, index = 0 }) {
  const isLive = game.status === 'live';
  const delayMs = Math.min(index, 12) * 45;

  return (
    <button
      type="button"
      onClick={() => onSelect(game)}
      style={{ animationDelay: `${delayMs}ms` }}
      className={`glass-card glass-card-hover stagger-card group flex h-full w-full flex-col overflow-hidden rounded-2xl p-2.5 text-left focus:outline-none focus:ring-2 focus:ring-[#FF2E4D]/60 active:scale-[0.97] sm:p-3 ${
        isLive ? 'border-[#2A161A] hover:border-[#FF2E4D]/55' : 'border-white/[0.07]'
      }`}
    >
      <div className="relative w-full">
        <GameArtwork game={game} />

        <div className="absolute left-2 top-2">
          {isLive ? (
            <span className="live-badge inline-flex items-center gap-1 rounded-full border border-[#FF2E4D]/60 bg-[#1B080C]/92 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#FF2E4D] backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FF2E4D] shadow-[0_0_6px_#FF2E4D]" />
              LIVE
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#2A161A] bg-[#0A0708]/85 px-2 py-0.5 text-[9px] font-semibold text-[#94A3B8] backdrop-blur-md">
              <Lock className="h-2.5 w-2.5 text-[#94A3B8]" />
              Soon
            </span>
          )}
        </div>

        <span className="absolute right-2 top-2 rounded-md border border-[#2A161A] bg-[#0A0708]/85 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F8FAFC] backdrop-blur-md">
          {game.maxMultiplier}
        </span>
      </div>

      <div className="mt-2.5 flex flex-1 flex-col px-0.5">
        <h3 className="truncate text-sm font-bold tracking-tight text-[#F8FAFC] transition-colors group-hover:text-[#FF2E4D]">
          {game.title}
        </h3>
        <p className="mt-0.5 text-[10px] font-medium text-[#94A3B8]">{game.categoryLabel}</p>

        <div className="mt-auto pt-2.5">
          {isLive ? (
            <span className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-[#FF2E4D]/18 to-[#F97316]/18 py-1.5 text-[11px] font-bold text-rose-200 ring-1 ring-inset ring-[#FF2E4D]/40 transition-all duration-200 group-hover:from-[#FF2E4D] group-hover:to-[#F97316] group-hover:text-white group-hover:shadow-crimson-sm">
              <Play className="h-3 w-3 fill-current" />
              Play Now
            </span>
          ) : (
            <span className="inline-flex w-full items-center justify-center rounded-xl bg-white/[0.04] py-1.5 text-[10px] font-semibold text-[#94A3B8] ring-1 ring-inset ring-[#2A161A]">
              Coming Soon
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
