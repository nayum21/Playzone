import React, { useEffect, useRef } from 'react';

const SCRIPT_ID = 'cf-turnstile-script';
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
// Cloudflare official always-pass test site key for local dev only
const DEV_TEST_SITE_KEY = '1x00000000000000000000AA';

let warnedMissingKey = false;

export function getTurnstileSiteKey() {
  const configured = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
  if (configured) return configured;
  if (import.meta.env.DEV) return DEV_TEST_SITE_KEY;
  if (!warnedMissingKey && typeof console !== 'undefined') {
    warnedMissingKey = true;
    console.warn(
      '[Turnstile] VITE_TURNSTILE_SITE_KEY is missing in this build. Set VITE_TURNSTILE_SITE_KEY in Vercel Environment Variables and redeploy.'
    );
  }
  return '';
}

let scriptPromise = null;

function loadTurnstileScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(SCRIPT_ID);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.turnstile));
      existing.addEventListener('error', () => reject(new Error('Turnstile failed to load')));
      return;
    }

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Turnstile failed to load'));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/**
 * Dark-themed Cloudflare Turnstile widget matching PlayZone's Crimson Fury aesthetic.
 * - Uses `VITE_TURNSTILE_SITE_KEY` (or Cloudflare's official test key in local dev).
 * - Increment `resetSignal` after failed submits or after OTP is sent to fetch a fresh token.
 */
export default function TurnstileWidget({
  onToken,
  resetSignal = 0,
  enabled = true,
  className = '',
}) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenRef = useRef(onToken);
  const siteKey = getTurnstileSiteKey();

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!enabled || !siteKey) {
      onTokenRef.current?.('');
      return undefined;
    }

    let cancelled = false;

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !turnstile || !containerRef.current) return;
        if (widgetIdRef.current !== null) {
          try {
            turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore
          }
          widgetIdRef.current = null;
        }
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'dark',
          appearance: 'always',
          size: 'flexible',
          callback: (token) => onTokenRef.current?.(token || ''),
          'expired-callback': () => onTokenRef.current?.(''),
          'error-callback': () => onTokenRef.current?.(''),
        });
      })
      .catch(() => {
        if (!cancelled) onTokenRef.current?.('');
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [enabled, siteKey]);

  useEffect(() => {
    if (!enabled || !siteKey || resetSignal === 0) return;
    onTokenRef.current?.('');
    if (widgetIdRef.current !== null && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore
      }
    }
  }, [resetSignal, enabled, siteKey]);

  if (!enabled) return null;

  if (!siteKey) {
    return (
      <div className={`rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-center text-[11px] text-amber-200 ${className}`}>
        Cloudflare Turnstile awaiting <code className="font-mono font-bold">VITE_TURNSTILE_SITE_KEY</code>
      </div>
    );
  }

  return (
    <div
      className={`flex min-h-[65px] w-full items-center justify-center overflow-hidden rounded-xl ${className}`}
    >
      <div ref={containerRef} className="w-full" />
    </div>
  );
}
