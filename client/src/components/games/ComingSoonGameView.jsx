import React from 'react';
import { ArrowLeft, CheckCircle2, Lock, Play, Sparkles } from 'lucide-react';
import GameArtwork from '../GameArtwork';
import { GAMES } from '../../data/games';

export default function ComingSoonGameView({ game, onBack, onLaunchGame }) {
  const liveSuggestions = GAMES.filter((g) => g.status === 'live').slice(0, 4);

  return (
    <div className="animate-fade-in-up space-y-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-400/35 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Lobby
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-[11px] font-bold text-amber-300">
          <Lock className="h-3.5 w-3.5" />
          Coming Soon
        </span>
      </div>

      <section className="glass-card rounded-3xl border-white/10 p-5 sm:p-6">
        <GameArtwork game={game} size="hero" />

        <div className="mt-5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            {game.categoryLabel} • Max {game.maxMultiplier}
          </div>
          <h2 className="mt-1 text-2xl font-extrabold text-white">{game.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">{game.description}</p>
        </div>

        <div className="mt-5 space-y-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Upcoming Features
          </div>
          {(game.highlights || []).map((item) => (
            <div key={item} className="flex items-center gap-2 text-xs text-slate-200">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>{item}</span>
            </div>
          ))}
        </div>

        <div className="mt-5 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] p-4">
          <div className="mb-3 text-xs font-bold text-emerald-300">
            Play Live Games While We Build {game.title}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {liveSuggestions.map((live) => (
              <button
                key={live.id}
                type="button"
                onClick={() => onLaunchGame(live)}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-400/30 bg-[#0B0E14]/70 px-2.5 py-2 text-[11px] font-bold text-white transition hover:bg-emerald-500 hover:text-[#06120D]"
              >
                <Play className="h-3 w-3 fill-current" />
                {live.title}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
