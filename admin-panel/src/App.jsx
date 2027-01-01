import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import {
  authApi,
  createAdminSocket,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from './api/client';
import AdminLoginScreen from './components/AdminLoginScreen';
import AdminPanelView from './components/admin/AdminPanelView';

export default function App() {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const [toast, setToast] = useState(null);
  const socketRef = useRef(null);
  const toastTimerRef = useRef(null);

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

  if (initializing) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0D1017] text-slate-300">
        <Loader2 className="h-7 w-7 animate-spin text-[#E11D48]" />
        <span className="mt-3 text-xs font-medium">Loading PlayZone Admin...</span>
      </div>
    );
  }

  if (!token || user?.role !== 'admin') {
    return (
      <AdminLoginScreen
        onLogin={(data) => {
          setStoredToken(data.token);
          setToken(data.token);
          setUser(data.user);
          showToast(`Welcome, ${data.user?.username || 'Admin'}!`, 'success');
        }}
      />
    );
  }

  return (
    <>
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-4 z-[90] flex justify-center px-4">
          <div
            className={`inline-flex max-w-md items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold shadow-2xl ${
              toast.variant === 'error'
                ? 'border-rose-400/45 bg-rose-950/95 text-rose-200'
                : 'border-emerald-400/45 bg-[#072017]/95 text-emerald-200'
            }`}
          >
            {toast.variant === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
      <AdminPanelView
        socketRef={socketRef}
        currentUserId={user?.id}
        onBalanceSync={() => {}}
        onExitAdmin={logout}
        onNotify={showToast}
      />
    </>
  );
}
