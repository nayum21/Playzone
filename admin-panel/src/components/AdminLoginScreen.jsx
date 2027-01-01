import React, { useState } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, Shield } from 'lucide-react';
import { authApi } from '../api/client';

export default function AdminLoginScreen({ onLogin }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!identifier.trim() || !password) {
      setError('Enter your admin email/phone and password.');
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.login({ identifier: identifier.trim(), password });
      if (res.user?.role !== 'admin') {
        setError('Access denied: this account does not have admin privileges.');
        return;
      }
      onLogin(res);
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0D1017] px-4 py-10 text-[#F1F5F9]">
      <div className="glass-card w-full max-w-md space-y-6 rounded-3xl border border-[#E11D48]/30 p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <img
            src="/icons/icon-192.png"
            alt="PlayZone Admin"
            className="h-16 w-16 rounded-2xl border border-[#E11D48]/40 shadow-lg"
          />
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#E11D48]/35 bg-[#E11D48]/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#FDA4AF]">
            <Shield className="h-3 w-3" />
            Standalone Command Center
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white">
            Play<span className="text-[#E11D48]">Zone</span> Admin
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Authorized administrators only (`role = admin`).
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              Admin Email or Phone
            </label>
            <input
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="admin@example.com or 10-digit phone"
              className="w-full rounded-xl border border-white/10 bg-[#0A0D13] px-3.5 py-3 text-sm text-white outline-none focus:border-[#E11D48]/60"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">Password</label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-xl border border-white/10 bg-[#0A0D13] px-3.5 py-3 pr-10 text-sm text-white outline-none focus:border-[#E11D48]/60"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                aria-label="Toggle password visibility"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-crimson inline-flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-extrabold disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
            {loading ? 'Signing in...' : 'Sign In to Admin Panel'}
          </button>
        </form>
      </div>
    </div>
  );
}
