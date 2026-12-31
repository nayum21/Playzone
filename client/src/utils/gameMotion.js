/**
 * PlayZone Shared AAA 60fps Motion, Haptics & Particle Burst Engine
 * - GPU-only Web Animations API screen-shake (zero React re-renders)
 * - Safe mobile haptics via navigator.vibrate
 * - Dispatches lightweight events to the single global <ParticleCanvas /> overlay
 */
import { useEffect, useRef, useState } from 'react';

export const HAPTICS = {
  tap: [10],
  clash: [22, 14, 28],
  win: [18, 24, 30],
  bigWin: [28, 18, 35, 18, 45],
  impact: [25, 15, 25],
  bust: [40, 22, 55],
};

export function triggerHaptic(pattern = HAPTICS.tap) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore on browsers blocking vibration before user gesture
  }
}

/**
 * Crisp 2–4px micro screen-shake on the active game arena using WAAPI (GPU transform only).
 */
export function triggerScreenShake(intensity = 3, duration = 140) {
  if (typeof document === 'undefined') return;
  const target = document.querySelector('[data-pz-arena="true"]') || document.querySelector('main');
  if (!target || typeof target.animate !== 'function') return;

  const px = Math.max(1.5, Math.min(6, Number(intensity) || 3));
  try {
    target.animate(
      [
        { transform: 'translate3d(0, 0, 0)' },
        { transform: `translate3d(-${px}px, ${px * 0.4}px, 0)` },
        { transform: `translate3d(${px}px, -${px * 0.35}px, 0)` },
        { transform: `translate3d(-${px * 0.65}px, ${px * 0.25}px, 0)` },
        { transform: `translate3d(${px * 0.4}px, 0, 0)` },
        { transform: 'translate3d(0, 0, 0)' },
      ],
      { duration, easing: 'ease-out' }
    );
  } catch {
    // Ignore WAAPI unsupported environments
  }
}

/**
 * Trigger a 2D canvas particle burst anywhere in the viewport.
 * @param {'coins'|'gems'|'embers'|'shockwave'|'confetti'|'sparks'} type
 * @param {object} [opts] { x?: number, y?: number, count?: number, color?: string }
 */
export function spawnBurst(type = 'coins', opts = {}) {
  if (typeof window === 'undefined') return;
  const x = opts.x ?? window.innerWidth * 0.5;
  const y = opts.y ?? window.innerHeight * 0.42;
  window.dispatchEvent(
    new CustomEvent('playzone:burst', {
      detail: {
        type,
        x,
        y,
        count: opts.count,
        color: opts.color,
      },
    })
  );
}

/**
 * Compute viewport center coordinates for a DOM selector or fallback center.
 */
export function getArenaCenter() {
  if (typeof document === 'undefined') return { x: 200, y: 300 };
  const el = document.querySelector('[data-pz-arena="true"]');
  if (el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + Math.min(r.height * 0.45, 220) };
  }
  return { x: window.innerWidth / 2, y: window.innerHeight * 0.38 };
}

/**
 * Convenience combo feedback for big wins / losses / impacts.
 */
export function feedbackWin(isBig = false) {
  const c = getArenaCenter();
  spawnBurst(isBig ? 'confetti' : 'coins', { x: c.x, y: c.y, count: isBig ? 42 : 22 });
  if (isBig) {
    spawnBurst('coins', { x: c.x, y: c.y, count: 24 });
    triggerHaptic(HAPTICS.bigWin);
    triggerScreenShake(2.5, 160);
  } else {
    triggerHaptic(HAPTICS.win);
  }
}

export function feedbackImpact(type = 'shockwave', intensity = 4) {
  const c = getArenaCenter();
  spawnBurst(type, { x: c.x, y: c.y });
  triggerScreenShake(intensity, 180);
  triggerHaptic(HAPTICS.bust);
}

/**
 * Smooth rolling numeric counter hook (tabular-nums friendly).
 */
export function useRollingNumber(target, duration = 260) {
  const numTarget = Number(target) || 0;
  const [value, setValue] = useState(numTarget);
  const currentRef = useRef(numTarget);

  useEffect(() => {
    const start = currentRef.current;
    const end = numTarget;
    if (Math.abs(end - start) < 0.005) {
      currentRef.current = end;
      setValue(end);
      return undefined;
    }

    let rafId = null;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = start + (end - start) * eased;
      currentRef.current = next;
      setValue(next);
      if (p < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        currentRef.current = end;
        setValue(end);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [numTarget, duration]);

  return value;
}
