import React, { memo } from 'react';

function PlayingCard({
  card,
  faceDown = false,
  highlight = 'none', // 'none' | 'win' | 'joker' | 'lose'
  size = 'md', // 'sm' | 'md' | 'lg'
}) {
  const sizeClass =
    size === 'sm'
      ? 'h-16 w-12 text-xs rounded-lg'
      : size === 'lg'
        ? 'h-32 w-24 text-lg rounded-2xl'
        : 'h-24 w-16 text-sm rounded-xl';

  const ringClass =
    highlight === 'win'
      ? 'ring-2 ring-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.55)]'
      : highlight === 'joker'
        ? 'ring-2 ring-violet-400 shadow-[0_0_24px_rgba(139,92,246,0.55)]'
        : highlight === 'lose'
          ? 'ring-1 ring-rose-500/40 opacity-85'
          : 'ring-1 ring-white/15';

  if (faceDown || !card) {
    return (
      <div
        className={`flex ${sizeClass} items-center justify-center border border-emerald-400/25 bg-gradient-to-br from-[#122026] via-[#0E1520] to-[#112A22] shadow-lg ${ringClass}`}
      >
        <div className="flex h-[82%] w-[78%] items-center justify-center rounded-md border border-dashed border-emerald-400/35">
          <span className="font-mono text-[10px] font-bold text-emerald-400/70">PZ</span>
        </div>
      </div>
    );
  }

  const isRed = card.color === 'red' || card.symbol === '♥' || card.symbol === '♦';

  return (
    <div
      className={`animate-fade-in-up relative flex ${sizeClass} flex-col justify-between bg-gradient-to-br from-white to-slate-100 p-2 font-mono font-extrabold shadow-xl ${ringClass} ${
        isRed ? 'text-rose-600' : 'text-slate-900'
      }`}
    >
      <div className="flex items-center justify-between leading-none">
        <span>{card.rank}</span>
        <span className="text-[11px]">{card.symbol}</span>
      </div>
      <div className="text-center text-2xl leading-none sm:text-3xl">{card.symbol}</div>
      <div className="flex rotate-180 items-center justify-between leading-none">
        <span>{card.rank}</span>
        <span className="text-[11px]">{card.symbol}</span>
      </div>
    </div>
  );
}

export default memo(PlayingCard);
