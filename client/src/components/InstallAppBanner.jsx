import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, Share, PlusSquare, X, CheckCircle2 } from 'lucide-react';

function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIosDevice() {
  if (typeof window === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
}

/**
 * Shared hook to manage PWA install prompt state on Android/Desktop & iOS Safari.
 */
export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installed, setInstalled] = useState(() => isStandaloneMode());
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const isIos = isIosDevice();

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setIosGuideOpen(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  async function triggerInstall() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setInstalled(true);
        }
      } catch {
        // ignore
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIos) {
      setIosGuideOpen(true);
      return;
    }
    // Fallback guide for browsers that haven't fired beforeinstallprompt yet
    setIosGuideOpen(true);
  }

  return {
    installed,
    canInstall: !installed,
    hasNativePrompt: Boolean(deferredPrompt),
    isIos,
    iosGuideOpen,
    setIosGuideOpen,
    triggerInstall,
  };
}

export function IosInstallModal({ open, isIos, onClose }) {
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/75 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-md sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-card modal-bounce-in w-full max-w-sm space-y-4 rounded-3xl border-[#FF2E4D]/45 bg-[#150F11]/98 p-5 shadow-crimson-lg"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <img
              src="/icons/icon-192.png"
              alt="PlayZone"
              className="h-10 w-10 rounded-xl border border-[#FF2E4D]/40 shadow-crimson-sm"
            />
            <div>
              <h3 className="text-base font-extrabold text-[#F8FAFC]">Install PlayZone App</h3>
              <p className="text-[11px] text-[#94A3B8]">
                {isIos ? 'iPhone / iPad Safari Guide' : 'Add PlayZone to Home Screen'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#2A161A] p-1.5 text-[#94A3B8] hover:border-[#FF2E4D]/50 hover:text-white"
            aria-label="Close install guide"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="space-y-2.5 text-xs text-[#F8FAFC]">
          <li className="flex items-start gap-2.5 rounded-2xl border border-[#2A161A] bg-[#0A0708]/75 p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF2E4D] to-[#F97316] font-mono text-[11px] font-extrabold text-white">
              1
            </span>
            <span className="pt-0.5 text-[#94A3B8]">
              {isIos ? (
                <>
                  Tap the <strong className="text-white">Share</strong> button{' '}
                  <Share className="inline h-3.5 w-3.5 text-[#FF2E4D]" /> at the bottom of Safari.
                </>
              ) : (
                <>
                  Open your browser menu (<strong className="text-white">⋮</strong> or Share icon).
                </>
              )}
            </span>
          </li>
          <li className="flex items-start gap-2.5 rounded-2xl border border-[#2A161A] bg-[#0A0708]/75 p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF2E4D] to-[#F97316] font-mono text-[11px] font-extrabold text-white">
              2
            </span>
            <span className="pt-0.5 text-[#94A3B8]">
              Scroll down and tap <strong className="text-white">Add to Home Screen</strong>{' '}
              <PlusSquare className="inline h-3.5 w-3.5 text-[#F97316]" />.
            </span>
          </li>
          <li className="flex items-start gap-2.5 rounded-2xl border border-[#2A161A] bg-[#0A0708]/75 p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 font-mono text-[11px] font-extrabold text-[#06120D]">
              3
            </span>
            <span className="pt-0.5 text-[#94A3B8]">
              Tap <strong className="text-emerald-300">Add</strong> — PlayZone launches full-screen
              like a native app! <CheckCircle2 className="inline h-3.5 w-3.5 text-emerald-400" />
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="btn-crimson w-full rounded-xl py-3 text-xs font-extrabold"
        >
          Got It
        </button>
      </div>
    </div>,
    document.body
  );
}

export default function InstallAppBanner({ pwa }) {
  const [dismissed, setDismissed] = useState(false);
  if (!pwa || !pwa.canInstall || dismissed) return null;

  return (
    <section className="glass-card stagger-card relative overflow-hidden rounded-2xl border-[#FF2E4D]/45 bg-gradient-to-r from-[#240B11]/95 via-[#150F11]/95 to-[#24130D]/95 p-3.5 shadow-crimson-sm sm:p-4">
      <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-[#FF2E4D]/25 blur-2xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src="/icons/icon-192.png"
            alt="PlayZone"
            className="h-11 w-11 shrink-0 rounded-xl border border-[#FF2E4D]/50 shadow-crimson-sm"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#FF2E4D]" />
              <h3 className="truncate text-sm font-extrabold text-[#F8FAFC]">
                Install PlayZone App
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[#94A3B8]">
              Fast full-screen launch • Works smoothly on Android, iOS &amp; Desktop
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={pwa.triggerInstall}
            className="btn-crimson cta-pulse-ring inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold"
          >
            <Download className="h-3.5 w-3.5" />
            Install App
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-lg border border-[#2A161A] p-1.5 text-[#94A3B8] hover:text-white"
            aria-label="Dismiss install banner"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
