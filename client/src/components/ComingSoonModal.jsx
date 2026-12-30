import React from 'react';
import { X, Sparkles, CheckCircle2, Play } from 'lucide-react';
import GameArtwork from './GameArtwork';

export default function ComingSoonModal({ game, onClose, onPlayLive }) {
  if (!game) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="glass-card animate-fade-in-up w-full max-w-md overflow-hidden rounded-3xl border-white/15 bg-[#101520]/95 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3 w-3" />
              Coming Soon
            </span>
            <h3 className="mt-1.5 text-xl font-extrabold text-white">{game.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <GameArtwork gameId={game.id} />

        <p className="mt-4 text-sm leading-relaxed text-slate-300">{game.description}</p>

        <div className="mt-4 space-y-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Planned Features
          </div>
          {game.highlights.map((item) => (
            <div key={item} className="flex items-center gap-2 text-xs text-slate-200">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>{item}</span>
            </div>
          ))}
        </div>

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-bold text-slate-200 transition hover:bg-white/10"
          >
            Back to Lobby
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onPlayLive();
            }}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 py-2.5 text-xs font-extrabold text-[#06120D] shadow-emerald-sm transition hover:brightness-110"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Play Live Game
          </button>
        </div>
      </div>
    </div>
  );
}
