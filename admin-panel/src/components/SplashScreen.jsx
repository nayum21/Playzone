import React from 'react';
import PlayZoneLogo from './PlayZoneLogo';

/**
 * Sleek obsidian native-feel splash loader for standalone PZ Admin.
 */
export default function SplashScreen({ fading = false }) {
  return (
    <div
      className={`fixed inset-0 z-[200] flex min-h-[100dvh] flex-col items-center justify-center bg-[#0B0E14] px-6 transition-opacity duration-300 ease-out ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      aria-label="Loading PZ Admin"
    >
      <div className="pz-splash-emblem flex flex-col items-center">
        <div className="relative">
          <div className="pz-splash-ring absolute -inset-3 rounded-[28px] border border-[#E11D48]/35" />
          <PlayZoneLogo iconOnly size={84} />
        </div>

        <div className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-[#F8FAFC]">
          PZ <span className="text-[#E11D48]">Admin</span>
        </div>
        <div className="mt-1 text-[11px] font-medium tracking-wider text-[#64748B] uppercase">
          Command Center
        </div>

        <div className="mt-7 h-[3px] w-36 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="pz-splash-bar h-full w-1/2 rounded-full bg-[#E11D48]" />
        </div>
      </div>
    </div>
  );
}
