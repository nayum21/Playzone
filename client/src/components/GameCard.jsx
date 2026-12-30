import React from 'react';
import { Lock, Play } from 'lucide-react';
import GameArtwork from './GameArtwork';

export default function GameCard({ game, onSelect }) {
  const isLive = game.status === 'live';

  return (
    <button
      type="button"
      onClick={() => onSelect(game)}
      className={`glass-card glass-card-hover group flex h-full w-full flex-col overflow-hidden rounded-2xl p-2.5 text-left focus:outline-none focus:ring-2 focus:ring-emerald-400/60 sm:p-3 ${
        isLive ? 'border-emerald-500/30' : 'border-white/[0.07]'
      }`}
    >
      <div className="relative w-full">
        <GameArtwork game={game} />

        <div className="absolute left-2 top-2">
          {isLive ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-[#061811]/90 px-2 py-0.5 text-[10px] font-bold text-emerald-300 backdrop-blur-md">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              Live
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#0B0E14]/85 px-2 py-0.5 text-[9px] font-semibold text-slate-300 backdrop-blur-md">
              <Lock className="h-2.5 w-2.5 text-slate-400" />
              Soon
            </span>
          )}
        </div>

        <span className="absolute right-2 top-2 rounded-md border border-white/10 bg-[#0B0E14]/80 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-200 backdrop-blur-md">
          {game.maxMultiplier}
        </span>
      </div>

      <div className="mt-2.5 flex flex-1 flex-col px-0.5">
        <h3 className="truncate text-sm font-bold tracking-tight text-white transition-colors group-hover:text-emerald-300">
          {game.title}
        </h3>
        <p className="mt-0.5 text-[10px] font-medium text-slate-400">{game.categoryLabel}</p>

        <div className="mt-auto pt-2.5">
          {isLive ? (
            <span className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-emerald-500/15 py-1.5 text-[11px] font-bold text-emerald-300 ring-1 ring-inset ring-emerald-400/35 transition group-hover:bg-emerald-500 group-hover:text-[#06120D]">
              <Play className="h-3 w-3 fill-current" />
              Play
            </span>
          ) : (
            <span className="inline-flex w-full items-center justify-center rounded-xl bg-white/[0.04] py-1.5 text-[10px] font-semibold text-slate-400 ring-1 ring-inset ring-white/10">
              Coming Soon
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
