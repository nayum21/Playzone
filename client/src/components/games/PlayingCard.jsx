import React, { memo } from 'react';

export function CardBack({ size = 'md', highlight = 'none', className = '' }) {
  const sizeClass =
    size === 'sm'
      ? 'h-16 w-12 rounded-lg'
      : size === 'lg'
        ? 'h-32 w-24 rounded-2xl'
        : 'h-24 w-16 rounded-xl';

  const ringClass =
    highlight === 'win'
      ? 'ring-2 ring-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.55)]'
      : highlight === 'joker'
        ? 'ring-2 ring-violet-400 shadow-[0_0_24px_rgba(139,92,246,0.55)]'
        : highlight === 'lose'
          ? 'ring-1 ring-rose-500/40 opacity-85'
          : 'ring-1 ring-amber-300/35';

  return (
    <div
      className={`relative flex ${sizeClass} items-center justify-center overflow-hidden border-2 border-[#E5D3B3]/90 bg-[#3B0B14] p-1 shadow-xl ${ringClass} ${className}`}
    >
      <div className="dt-card-back-pattern relative flex h-full w-full items-center justify-center rounded-[10px] border border-amber-300/55">
        <div className="flex h-[74%] w-[72%] items-center justify-center rounded-md border border-amber-200/40 bg-[#2A060C]/65">
          <div className="flex h-7 w-7 rotate-45 items-center justify-center border border-amber-300/75 bg-amber-400/15">
            <span className="-rotate-45 font-mono text-[9px] font-extrabold tracking-tight text-amber-200">
              PZ
            </span>
          </div>
        </div>
        <span className="absolute left-1 top-0.5 text-[7px] text-amber-200/75">♦</span>
        <span className="absolute bottom-0.5 right-1 text-[7px] text-amber-200/75">♦</span>
      </div>
    </div>
  );
}

function CardFront({ card, size = 'md', highlight = 'none', className = '' }) {
  const sizeClass =
    size === 'sm'
      ? 'h-16 w-12 text-xs rounded-lg'
      : size === 'lg'
        ? 'h-32 w-24 text-lg rounded-2xl'
        : 'h-24 w-16 text-sm rounded-xl';

  const ringClass =
    highlight === 'win'
      ? 'ring-2 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.55)]'
      : highlight === 'joker'
        ? 'ring-2 ring-violet-400 shadow-[0_0_24px_rgba(139,92,246,0.55)]'
        : highlight === 'lose'
          ? 'ring-1 ring-white/15 opacity-75'
          : 'ring-1 ring-white/25';

  const isRed = card.color === 'red' || card.symbol === '♥' || card.symbol === '♦';

  return (
    <div
      className={`relative flex ${sizeClass} flex-col justify-between border border-slate-300/70 bg-gradient-to-br from-[#FFFDF9] via-white to-[#EEF2F6] p-2 font-mono font-extrabold shadow-xl ${ringClass} ${
        isRed ? 'text-rose-600' : 'text-slate-900'
      } ${className}`}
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

function PlayingCard({
  card,
  faceDown = false,
  highlight = 'none', // 'none' | 'win' | 'joker' | 'lose'
  size = 'md', // 'sm' | 'md' | 'lg'
  flip3d = false,
  anticipate = false,
}) {
  if (flip3d) {
    const sizeClass =
      size === 'sm'
        ? 'h-16 w-12'
        : size === 'lg'
          ? 'h-32 w-24'
          : 'h-24 w-16';
    const showFront = !faceDown && Boolean(card);
    return (
      <div
        className={`dt-card-perspective ${sizeClass} ${
          !showFront && anticipate ? 'pz-card-locked-pulse' : ''
        }`}
      >
        <div className={`dt-card-inner h-full w-full ${showFront ? 'is-flipped' : ''}`}>
          <div className="dt-card-face">
            <CardBack size={size} highlight={showFront ? 'none' : highlight} />
          </div>
          <div className="dt-card-face dt-card-front">
            {/* Only mount face rank/suit in DOM once revealed (zero leakage before RESULT) */}
            {showFront ? (
              <CardFront size={size} card={card} highlight={highlight} />
            ) : (
              <CardBack size={size} highlight="none" />
            )}
          </div>
        </div>
      </div>
    );
  }

  if (faceDown || !card) {
    return (
      <CardBack
        size={size}
        highlight={highlight}
        className={anticipate ? 'pz-card-locked-pulse' : ''}
      />
    );
  }

  return <CardFront size={size} card={card} highlight={highlight} className="animate-fade-in-up" />;
}

export default memo(PlayingCard);
