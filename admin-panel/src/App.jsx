import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import {
  authApi,
  createAdminSocket,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from './api/client';
import { usePwaInstall } from './hooks/usePwaInstall';
import AdminLoginScreen from './components/AdminLoginScreen';
import IosInstallModal from './components/IosInstallModal';
import SplashScreen from './components/SplashScreen';
import AdminPanelView from './components/admin/AdminPanelView';

export default function App() {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const [minSplashDone, setMinSplashDone] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setMinSplashDone(true), 600);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!initializing && minSplashDone) {
      const t = setTimeout(() => setShowSplash(false), 320);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [initializing, minSplashDone]);
  const socketRef = useRef(null);
  const toastTimerRef = useRef(null);
  const pwa = usePwaInstall();

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const showToast = useCallback((message, variant = 'success') => {
    setToast({ message, variant, id: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      const existing = getStoredToken();
      if (!existing) {
        if (active) setInitializing(false);
        return;
      }
      try {
        const res = await authApi.me();
        if (!active) return;
        if (res.user?.role !== 'admin') {
          logout();
        } else {
          setUser(res.user);
        }
      } catch {
        if (active) logout();
      } finally {
        if (active) setInitializing(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, [logout]);

  useEffect(() => {
    if (!token || user?.role !== 'admin') return undefined;
    const socket = createAdminSocket(token);
    socketRef.current = socket;
    return () => {
      socketRef.current = null;
      socket.disconnect();
    };
  }, [token, user?.role]);

  const toastNode = toast ? (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[120] flex justify-center px-3">
      <div
        className={`animate-toast-in pointer-events-auto inline-flex max-w-md items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold shadow-2xl ${
          toast.variant === 'error'
            ? 'border-rose-500/40 bg-[#1B0D12]/95 text-rose-100'
            : toast.variant === 'warning'
              ? 'border-amber-500/40 bg-[#1A1409]/95 text-amber-100'
              : toast.variant === 'info'
                ? 'border-blue-500/40 bg-[#0D1624]/95 text-blue-100'
                : 'border-emerald-500/40 bg-[#091A14]/95 text-emerald-100'
        }`}
      >
        {toast.variant === 'error' || toast.variant === 'warning' ? (
          <AlertTriangle
            className={`h-4 w-4 shrink-0 ${
              toast.variant === 'error' ? 'text-rose-400' : 'text-amber-400'
            }`}
          />
        ) : toast.variant === 'info' ? (
          <Info className="h-4 w-4 shrink-0 text-blue-400" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
        )}
        <span className="leading-snug">{toast.message}</span>
        <button
          type="button"
          onClick={dismissToast}
          className="ml-1 rounded-md p-0.5 opacity-70 transition hover:opacity-100"
          aria-label="Dismiss notification"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  ) : null;

  if (initializing) {
    return <SplashScreen fading={false} />;
  }

  if (!token || user?.role !== 'admin') {
    return (
      <>
        {toastNode}
        <AdminLoginScreen
          pwa={pwa}
          onLogin={(data) => {
            setStoredToken(data.token);
            setToken(data.token);
            setUser(data.user);
            showToast(`Signed in as ${data.user?.username || 'Admin'}`, 'success');
          }}
        />
        <IosInstallModal open={pwa.showIosGuide} isIos={pwa.isIos} onClose={pwa.closeGuide} />
      </>
    );
  }

  return (
    <>
      {toastNode}
      <AdminPanelView
        socketRef={socketRef}
        currentUserId={user?.id}
        adminUser={user}
        pwa={pwa}
        onBalanceSync={() => {}}
        onExitAdmin={logout}
        onNotify={showToast}
      />
      <IosInstallModal open={pwa.showIosGuide} isIos={pwa.isIos} onClose={pwa.closeGuide} />
      {showSplash && <SplashScreen fading={minSplashDone && !initializing} />}
    </>
  );
}
