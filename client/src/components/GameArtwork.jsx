import React, { useState } from 'react';
import { Flame, Sparkles } from 'lucide-react';

export const GAME_BANNER_MAP = {
  aviator: '/images/games/aviator.webp',
  mines: '/images/games/mines.webp',
  plinko: '/images/games/plinko.webp',
  limbo: '/images/games/limbo.webp',
  dice: '/images/games/dice.webp',
  tower: '/images/games/tower.webp',
  dragon_tiger: '/images/games/dragon_tiger.webp',
  andar_bahar: '/images/games/andar_bahar.webp',
  teen_patti: '/images/games/teen_patti.webp',
  baccarat: '/images/games/baccarat.webp',
  blackjack: '/images/games/blackjack.webp',
  hi_lo: '/images/games/hi_lo.webp',
  colour_prediction: '/images/games/colour_prediction.webp',
  roulette: '/images/games/roulette.webp',
  spin_wheel: '/images/games/spin_wheel.webp',
  keno: '/images/games/keno.webp',
  seven_up_down: '/images/games/seven_up_down.webp',
  coin_flip: '/images/games/coin_flip.webp',
  quick_ludo: '/images/games/quick_ludo.webp',
  snakes_ladders: '/images/games/snakes_ladders.webp',
  penalty_shootout: '/images/games/penalty_shootout.webp',
  cricket_bbb: '/images/games/cricket_bbb.webp',
  balloon_pop: '/images/games/balloon_pop.webp',
  scratch_cards: '/images/games/scratch_cards.webp',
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
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-150 ease-out group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D1017]/85 via-transparent to-transparent" />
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
