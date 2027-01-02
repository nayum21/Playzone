import React from 'react';
import { ShieldCheck, Lock, Zap } from 'lucide-react';
import PlayZoneLogo from '../PlayZoneLogo';

/**
 * Shared obsidian animated backdrop & trust frame for PlayZone Login/Register/OTP screens.
 * Uses strictly GPU-composited transform/opacity ambient glow orbs (60fps, zero blur animation).
 */
export default function AuthBackdrop({ title, subtitle, children }) {
  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-x-hidden bg-[#0B0E14] px-4 py-8 text-[#F1F5F9]">
      {/* Subtle static dot-grid texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'radial-gradient(rgba(148,163,184,0.14) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      {/* Ambient slow-drifting emerald & rose glow pools */}
      <div
        aria-hidden="true"
        className="pz-auth-orb-a pointer-events-none fixed -left-24 -top-20 h-[340px] w-[340px] rounded-full opacity-55"
        style={{
          background:
            'radial-gradient(circle, rgba(16,185,129,0.20) 0%, rgba(16,185,129,0) 70%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pz-auth-orb-b pointer-events-none fixed -bottom-24 -right-24 h-[360px] w-[360px] rounded-full opacity-50"
        style={{
          background:
            'radial-gradient(circle, rgba(225,29,72,0.18) 0%, rgba(225,29,72,0) 70%)',
        }}
      />

      <div className="relative z-10 w-full max-w-[420px] pz-auth-enter">
        {/* Brand header */}
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="relative mb-3 flex items-center justify-center">
            <div
              aria-hidden="true"
              className="absolute h-16 w-16 rounded-2xl bg-[#10B981]/15"
            />
            <PlayZoneLogo iconOnly size={56} className="relative z-10" />
          </div>
          <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-[#F8FAFC]">
            {title}
          </h1>
          <p className="mt-1 max-w-[300px] text-xs leading-relaxed text-[#94A3B8]">
            {subtitle}
          </p>
        </div>

        {/* Main sleek card with subtle top accent hairline */}
        <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#121721]/95 p-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(16,185,129,0) 0%, rgba(16,185,129,0.75) 35%, rgba(225,29,72,0.75) 65%, rgba(225,29,72,0) 100%)',
            }}
          />
          {children}
        </div>

        {/* Minimal trust strip */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[10px] font-semibold tracking-wide text-[#64748B]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
            Bot Protected
          </span>
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3.5 w-3.5 text-[#10B981]" />
            Encrypted Auth
          </span>
          <span className="inline-flex items-center gap-1">
            <Zap className="h-3.5 w-3.5 text-[#E11D48]" />
            18+ Verified
          </span>
        </div>
      </div>
    </div>
  );
}
