import React, { useState } from 'react';
import { Flame, Sparkles } from 'lucide-react';

export const GAME_BANNER_MAP = {
  // AI-generated 3D glossy Crimson Fury banners (640x360 JPG)
  aviator: '/images/games/aviator.jpg',
  mines: '/images/games/mines.jpg',
  plinko: '/images/games/plinko.jpg',
  limbo: '/images/games/limbo.jpg',
  dice: '/images/games/dice.jpg',
  tower: '/images/games/tower.jpg',
  andar_bahar: '/images/games/andar_bahar.jpg',
  teen_patti: '/images/games/teen_patti.jpg',
  baccarat: '/images/games/baccarat.jpg',
  blackjack: '/images/games/blackjack.jpg',
  colour_prediction: '/images/games/colour_prediction.jpg',
  roulette: '/images/games/roulette.jpg',

  // Custom Crimson Fury illustrated vector banners (640x360 SVG)
  dragon_tiger: '/images/games/dragon_tiger.svg',
  hi_lo: '/images/games/hi_lo.svg',
  spin_wheel: '/images/games/spin_wheel.svg',
  keno: '/images/games/keno.svg',
  seven_up_down: '/images/games/seven_up_down.svg',
  coin_flip: '/images/games/coin_flip.svg',
  quick_ludo: '/images/games/quick_ludo.svg',
  snakes_ladders: '/images/games/snakes_ladders.svg',
  penalty_shootout: '/images/games/penalty_shootout.svg',
  cricket_bbb: '/images/games/cricket_bbb.svg',
  balloon_pop: '/images/games/balloon_pop.svg',
  scratch_cards: '/images/games/scratch_cards.svg',
};

export function getGameBannerUrl(game) {
  const id = typeof game === 'string' ? game : game?.id;
  return game?.image || GAME_BANNER_MAP[id] || null;
}

export default function GameArtwork({ game, size = 'card', className = '' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = getGameBannerUrl(game);
  const heightClass = size === 'hero' ? 'h-40' : 'h-28';

  if (src && !imgFailed) {
    return (
      <div
        className={`relative ${heightClass} w-full overflow-hidden rounded-xl border border-[#2A161A] bg-[#0A0708] ${className}`}
      >
        <img
          src={src}
          alt={game?.title || 'PlayZone Game'}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0708]/80 via-transparent to-transparent" />
      </div>
    );
  }

  return (
    <div
      className={`relative flex ${heightClass} w-full items-center justify-center overflow-hidden rounded-xl border border-[#2A161A] bg-gradient-to-br from-[#2B0C14] via-[#150F11] to-[#0A0708] ${className}`}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#FF2E4D]/35 bg-[#FF2E4D]/15 text-[#FF2E4D] shadow-crimson-sm">
        {game?.status === 'live' ? (
          <Flame className="h-6 w-6" />
        ) : (
          <Sparkles className="h-6 w-6" />
        )}
      </div>
    </div>
  );
}
