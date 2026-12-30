import React from 'react';
import {
  Plane,
  Gem,
  Triangle,
  Zap,
  Dices,
  Layers,
  Flame,
  Spade,
  Crown,
  Club,
  ArrowUpDown,
  Palette,
  Disc3,
  Compass,
  Grid3X3,
  Dice5,
  Coins,
  Target,
  Route,
  CircleDot,
  Trophy,
  Sparkles,
  Ticket,
  Bomb,
} from 'lucide-react';

const ICON_MAP = {
  plane: Plane,
  gem: Gem,
  triangle: Triangle,
  zap: Zap,
  dices: Dices,
  layers: Layers,
  layers2: Layers,
  flame: Flame,
  spade: Spade,
  crown: Crown,
  club: Club,
  arrowUpDown: ArrowUpDown,
  palette: Palette,
  disc: Disc3,
  compass: Compass,
  grid: Grid3X3,
  dice5: Dice5,
  coins: Coins,
  target: Target,
  route: Route,
  circleDot: CircleDot,
  trophy: Trophy,
  sparkles: Sparkles,
  ticket: Ticket,
};

export default function GameArtwork({ game, size = 'card' }) {
  const id = typeof game === 'string' ? game : game?.id;
  const heightClass = size === 'hero' ? 'h-36' : 'h-24';

  // Custom vibrant artwork for featured live games
  if (id === 'colour_prediction') {
    return (
      <div
        className={`relative flex ${heightClass} w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br from-emerald-500/20 via-[#101827] to-rose-500/20`}
      >
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 font-mono text-xs font-extrabold text-[#06120D] shadow-[0_0_18px_rgba(16,185,129,0.5)]">
            G
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-violet-400 to-purple-700 font-mono text-sm font-extrabold text-white shadow-[0_0_20px_rgba(139,92,246,0.5)]">
            V
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-rose-400 to-red-600 font-mono text-xs font-extrabold text-white shadow-[0_0_18px_rgba(244,63,94,0.45)]">
            R
          </div>
        </div>
      </div>
    );
  }

  if (id === 'mines') {
    const tiles = [1, 0, 1, 1, 2, 0, 1, 1, 1];
    return (
      <div
        className={`relative flex ${heightClass} w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br from-sky-500/20 via-[#0E1520] to-emerald-500/20`}
      >
        <div className="grid grid-cols-3 gap-1">
          {tiles.map((t, idx) => (
            <div
              key={idx}
              className={`flex h-6 w-6 items-center justify-center rounded-md border ${
                t === 2
                  ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.45)]'
                  : t === 1
                    ? 'border-white/10 bg-white/[0.05] text-sky-300'
                    : 'border-rose-400/35 bg-rose-500/15 text-rose-300'
              }`}
            >
              {t === 0 ? <Bomb className="h-3 w-3" /> : <Gem className="h-3 w-3" />}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (id === 'dragon_tiger') {
    return (
      <div
        className={`relative flex ${heightClass} w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br from-rose-500/25 via-[#131222] to-amber-500/20`}
      >
        <div className="flex h-12 w-9 -rotate-6 items-center justify-center rounded-lg border border-rose-300/40 bg-[#1B1218] font-mono text-sm font-extrabold text-rose-300 shadow">
          K♥
        </div>
        <span className="font-mono text-[10px] font-extrabold text-amber-300">VS</span>
        <div className="flex h-12 w-9 rotate-6 items-center justify-center rounded-lg border border-amber-300/40 bg-[#1B1912] font-mono text-sm font-extrabold text-amber-300 shadow">
          Q♠
        </div>
      </div>
    );
  }

  if (id === 'andar_bahar') {
    return (
      <div
        className={`relative flex ${heightClass} w-full items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br from-emerald-500/20 via-[#111524] to-violet-500/25`}
      >
        <div className="rounded-md border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-2 font-mono text-[10px] font-bold text-emerald-300">
          A
        </div>
        <div className="flex h-12 w-9 items-center justify-center rounded-lg border border-violet-300/50 bg-[#171226] font-mono text-sm font-extrabold text-white shadow-[0_0_16px_rgba(139,92,246,0.4)]">
          7♦
        </div>
        <div className="rounded-md border border-rose-400/30 bg-rose-500/15 px-1.5 py-2 font-mono text-[10px] font-bold text-rose-300">
          B
        </div>
      </div>
    );
  }

  if (id === 'coin_flip') {
    return (
      <div
        className={`relative flex ${heightClass} w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br from-yellow-500/25 via-[#111622] to-teal-500/20`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-yellow-300/70 bg-gradient-to-br from-amber-300 to-yellow-600 font-mono text-lg font-extrabold text-[#1E1403] shadow-[0_0_20px_rgba(250,204,21,0.45)]">
          H
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-slate-300/60 bg-gradient-to-br from-slate-200 to-slate-500 font-mono text-sm font-extrabold text-[#0B0E14] shadow">
          T
        </div>
      </div>
    );
  }

  if (id === 'seven_up_down') {
    return (
      <div
        className={`relative flex ${heightClass} w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br from-amber-500/25 via-[#101522] to-emerald-500/20`}
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 bg-white/10 font-mono text-sm font-extrabold text-white">
          3
        </div>
        <span className="font-mono text-base font-extrabold text-emerald-300">7</span>
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 bg-white/10 font-mono text-sm font-extrabold text-white">
          4
        </div>
      </div>
    );
  }

  if (id === 'dice') {
    return (
      <div
        className={`relative flex ${heightClass} w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br from-violet-500/25 via-[#0E1520] to-emerald-500/20 px-4`}
      >
        <span className="font-mono text-lg font-extrabold text-white">74.20</span>
        <div className="relative h-1.5 w-full max-w-[120px] rounded-full bg-rose-500/35">
          <div className="h-1.5 w-[64%] rounded-full bg-gradient-to-r from-emerald-400 to-teal-300" />
          <div className="absolute -top-1 left-[64%] h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-[#0B0E14] bg-white" />
        </div>
      </div>
    );
  }

  if (id === 'aviator') {
    return (
      <div
        className={`relative flex ${heightClass} w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br from-teal-500/20 via-[#0E1520] to-emerald-950/50`}
      >
        <svg viewBox="0 0 180 80" className="h-full w-full" fill="none">
          <path d="M12 70 Q84 62 158 14 L158 70 Z" fill="rgba(16,185,129,0.22)" />
          <path d="M12 70 Q84 62 158 14" stroke="#34D399" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="158" cy="14" r="4" fill="#6EE7B7" />
        </svg>
        <span className="absolute left-2.5 top-2 font-mono text-xs font-bold text-emerald-300">
          4.82×
        </span>
      </div>
    );
  }

  // Sleek icon badge fallback for the other 16 upcoming games
  const Icon = ICON_MAP[game?.icon] || Sparkles;
  const gradient = game?.gradient || 'from-emerald-500/20 via-[#101522] to-slate-900';
  const accent = game?.accent || 'text-emerald-300';

  return (
    <div
      className={`relative flex ${heightClass} w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.07] bg-gradient-to-br ${gradient}`}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#0B0E14]/55 shadow-inner backdrop-blur-sm">
        <Icon className={`h-6 w-6 ${accent}`} />
      </div>
    </div>
  );
}
