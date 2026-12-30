import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  authApi,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
  walletApi,
} from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [balance, setBalance] = useState(0);
  const [features, setFeatures] = useState({ demoTopupEnabled: false });
  const [initializing, setInitializing] = useState(true);

  const clearSession = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setBalance(0);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // Hydrate current user on load if a JWT exists
  useEffect(() => {
    let active = true;
    async function hydrate() {
      const existingToken = getStoredToken();
      if (!existingToken) {
        if (active) setInitializing(false);
        return;
      }
      try {
        const data = await authApi.me();
        if (!active) return;
        setUser(data.user);
        setBalance(Number(data.user.wallet_balance) || 0);
        setFeatures(data.features || { demoTopupEnabled: false });
      } catch {
        if (active) clearSession();
      } finally {
        if (active) setInitializing(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, [clearSession]);

  const applySession = useCallback((data) => {
    if (data?.token) {
      setStoredToken(data.token);
      setToken(data.token);
    }
    if (data?.user) {
      setUser(data.user);
      setBalance(Number(data.user.wallet_balance) || 0);
    }
    if (data?.features) {
      setFeatures(data.features);
    }
  }, []);

  const refreshBalance = useCallback(async () => {
    if (!getStoredToken()) return null;
    const data = await walletApi.getBalance();
    const nextBalance = Number(data.balance) || 0;
    setBalance(nextBalance);
    setUser((prev) => (prev ? { ...prev, wallet_balance: nextBalance } : prev));
    return nextBalance;
  }, []);

  const setLiveBalance = useCallback((nextBalance) => {
    const numeric = Number(nextBalance);
    if (!Number.isFinite(numeric)) return;
    setBalance(numeric);
    setUser((prev) => (prev ? { ...prev, wallet_balance: numeric } : prev));
  }, []);

  const updateUser = useCallback((nextUser) => {
    if (!nextUser) return;
    setUser((prev) => ({ ...prev, ...nextUser }));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        balance,
        features,
        initializing,
        isAuthenticated: Boolean(token && user),
        applySession,
        logout: clearSession,
        refreshBalance,
        setLiveBalance,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
