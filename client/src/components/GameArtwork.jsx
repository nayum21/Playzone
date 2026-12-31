import React, { useState } from 'react';
import { Flame, Sparkles } from 'lucide-react';

export const GAME_BANNER_MAP = {
  aviator: '/images/games/aviator.svg',
  mines: '/images/games/mines.svg',
  plinko: '/images/games/plinko.svg',
  limbo: '/images/games/limbo.svg',
  dice: '/images/games/dice.svg',
  tower: '/images/games/tower.svg',
  dragon_tiger: '/images/games/dragon_tiger.svg',
  andar_bahar: '/images/games/andar_bahar.svg',
  teen_patti: '/images/games/teen_patti.svg',
  baccarat: '/images/games/baccarat.svg',
  blackjack: '/images/games/blackjack.svg',
  hi_lo: '/images/games/hi_lo.svg',
  colour_prediction: '/images/games/colour_prediction.svg',
  roulette: '/images/games/roulette.svg',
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

export const GAME_ACCENT_COLORS = {
  aviator: '#38BDF8',
  mines: '#22D3EE',
  plinko: '#EC4899',
  limbo: '#84CC16',
  dice: '#E879F9',
  tower: '#10B981',
  dragon_tiger: '#F59E0B',
  andar_bahar: '#A855F7',
  teen_patti: '#10B981',
  baccarat: '#3B82F6',
  blackjack: '#22C55E',
  hi_lo: '#14B8A6',
  colour_prediction: '#A855F7',
  roulette: '#F59E0B',
  spin_wheel: '#FACC15',
  keno: '#0EA5E9',
  seven_up_down: '#F97316',
  coin_flip: '#FACC15',
  quick_ludo: '#FACC15',
  snakes_ladders: '#84CC16',
  penalty_shootout: '#38BDF8',
  cricket_bbb: '#10B981',
  balloon_pop: '#F472B6',
  scratch_cards: '#2DD4BF',
};

export function getGameBannerUrl(game) {
  const id = typeof game === 'string' ? game : game?.id;
  return game?.image || GAME_BANNER_MAP[id] || null;
}

export function getGameAccentColor(game) {
  const id = typeof game === 'string' ? game : game?.id;
  return game?.accentColor || GAME_ACCENT_COLORS[id] || '#38BDF8';
}

export default function GameArtwork({ game, size = 'card', className = '' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = getGameBannerUrl(game);
  const accent = getGameAccentColor(game);
  const heightClass = size === 'hero' ? 'h-40' : 'h-28';

  if (src && !imgFailed) {
    return (
      <div
        className={`relative ${heightClass} w-full overflow-hidden rounded-xl border border-white/10 bg-[#0A0708] ${className}`}
      >
        <img
          src={src}
          alt={game?.title || 'PlayZone Game'}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
      </div>
    );
  }

  return (
    <div
      className={`relative flex ${heightClass} w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#150F11] ${className}`}
      style={{
        backgroundImage: `radial-gradient(circle at 50% 45%, ${accent}33, #0A0708 75%)`,
      }}
    >
      <div
        className="flex h-12 w-12 items-center justify-center rounded-2xl border bg-black/40"
        style={{ borderColor: `${accent}66`, color: accent }}
      >
        {game?.status === 'live' ? (
          <Flame className="h-6 w-6" />
        ) : (
          <Sparkles className="h-6 w-6" />
        )}
      </div>
    </div>
  );
}
