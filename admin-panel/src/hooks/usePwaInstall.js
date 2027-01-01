import { useCallback, useEffect, useState } from 'react';

function detectStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
    window.navigator.standalone === true
  );
}

function detectIos() {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return /iphone|ipad|ipod/i.test(ua) && !window.MSStream;
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(detectStandalone);
  const [isIos, setIsIos] = useState(detectIos);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    setIsInstalled(detectStandalone());
    setIsIos(detectIos());

    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onMqChange = (e) => {
      if (e.matches) setIsInstalled(true);
    };
    mq?.addEventListener?.('change', onMqChange);

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      mq?.removeEventListener?.('change', onMqChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    if (isInstalled) return 'installed';
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        setDeferredPrompt(null);
        if (choice?.outcome === 'accepted') {
          setIsInstalled(true);
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        setDeferredPrompt(null);
        return 'error';
      }
    }
    if (isIos) {
      setShowIosGuide(true);
      return 'ios_guide';
    }
    // Fallback hint for browsers that don't expose beforeinstallprompt (Firefox, already-dismissed Chrome, etc.)
    setShowIosGuide(true);
    return 'manual_guide';
  }, [deferredPrompt, isInstalled, isIos]);

  return {
    isInstalled,
    isIos,
    canPromptNatively: Boolean(deferredPrompt),
    showIosGuide,
    openGuide: () => setShowIosGuide(true),
    closeGuide: () => setShowIosGuide(false),
    triggerInstall,
  };
}
