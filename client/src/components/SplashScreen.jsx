import React from 'react';
import PlayZoneLogo from './PlayZoneLogo';

/**
 * Sleek obsidian native-feel splash loader shown during initial hydration.
 * Pure GPU-composited transform/opacity animation (60fps on mobile).
 */
export default function SplashScreen({ fading = false }) {
  return (
    <div
      className={`fixed inset-0 z-[200] flex min-h-[100dvh] flex-col items-center justify-center bg-[#0B0E14] px-6 transition-opacity duration-300 ease-out ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      aria-label="Loading PlayZone"
    >
      <div className="pz-splash-emblem flex flex-col items-center">
        <div className="relative">
          <div className="pz-splash-ring absolute -inset-3 rounded-[28px] border border-[#10B981]/30" />
          <PlayZoneLogo iconOnly size={84} />
        </div>

        <div className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-[#F8FAFC]">
          Play<span className="text-[#10B981]">Zone</span>
        </div>
        <div className="mt-1 text-[11px] font-medium tracking-wider text-[#64748B] uppercase">
          Multi-Game Arena
        </div>

        <div className="mt-7 h-[3px] w-36 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="pz-splash-bar h-full w-1/2 rounded-full bg-[#10B981]" />
        </div>
      </div>
    </div>
  );
}
