import React, { useEffect, useState } from 'react';
import {
  Zap,
  Lock,
  Smartphone,
  Mail,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  KeyRound,
} from 'lucide-react';
import { authApi } from '../../api/client';
import OtpInput from './OtpInput';

export default function LoginScreen({ onSuccess, onSwitchToRegister }) {
  const [mode, setMode] = useState('password'); // 'password' | 'otp'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  function switchMode(nextMode) {
    setMode(nextMode);
    setDevOtp('');
    setError('');
    setInfo('');
  }

  async function handleSendOtp() {
    setError('');
    setInfo('');
    setDevOtp('');
    if (!identifier.trim()) {
      setError('Enter your registered email or phone number first.');
      return;
    }
    setSendingOtp(true);
    try {
      const res = await authApi.sendOtp({ identifier: identifier.trim(), purpose: 'login' });
      setOtpSent(true);
      setCooldown(30);
      if (res.devOtp) {
        setDevOtp(String(res.devOtp));
      }
      setInfo(res.message || 'OTP sent. Check your server console in dev mode.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!identifier.trim()) {
      setError(
        mode === 'password'
          ? 'Enter your email, phone, or username.'
          : 'Enter your email or phone number.'
      );
      return;
    }

    if (mode === 'password' && !password) {
      setError('Enter your password.');
      return;
    }

    if (mode === 'otp' && otp.replace(/\D/g, '').length !== 6) {
      setError('Enter the 6-digit OTP code.');
      return;
    }

    setLoading(true);
    try {
      const payload =
        mode === 'password'
          ? { mode: 'password', identifier: identifier.trim(), password }
          : { mode: 'otp', identifier: identifier.trim(), otp: otp.trim() };

      const data = await authApi.login(payload);
      onSuccess(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#0B0E14] px-4 py-8 text-white">
      <div className="pointer-events-none fixed inset-0 bg-grid-pattern opacity-60" />
      <div className="pointer-events-none fixed -top-28 left-1/2 h-[360px] w-[540px] -translate-x-1/2 rounded-full bg-emerald-500/[0.13] blur-[120px]" />

      <div className="relative z-10 w-full max-w-md animate-fade-in-up">
        {/* Brand */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-emerald">
            <Zap className="h-6 w-6 fill-[#0B0E14] text-[#0B0E14]" strokeWidth={2.4} />
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight">
            Play<span className="text-emerald-400">Zone</span>
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Sign in securely to access your wallet and live arenas
          </p>
        </div>

        {/* Auth Card */}
        <div className="glass-card rounded-3xl border-white/10 p-5 sm:p-6">
          {/* Password / OTP Toggle */}
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-[#0B0E14]/70 p-1">
            <button
              type="button"
              onClick={() => switchMode('password')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                mode === 'password'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              Password
            </button>
            <button
              type="button"
              onClick={() => switchMode('otp')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                mode === 'otp'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              OTP Login
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                {mode === 'password' ? 'Email, Phone, or Username' : 'Email or Phone Number'}
              </label>
              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0B0E14]/85 px-3.5 py-3 focus-within:border-emerald-400/60">
                {identifier.includes('@') ? (
                  <Mail className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <Smartphone className="h-4 w-4 shrink-0 text-emerald-400" />
                )}
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={mode === 'password' ? 'player@example.com or +91...' : 'player@example.com or +91...'}
                  className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                  autoComplete="username"
                />
              </div>
            </div>

            {mode === 'password' ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Password
                </label>
                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0B0E14]/85 px-3.5 py-3 focus-within:border-emerald-400/60">
                  <Lock className="h-4 w-4 shrink-0 text-emerald-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-slate-400 hover:text-white"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">6-Digit OTP</label>
                  <button
                    type="button"
                    onClick={handleSendOtp}
                    disabled={sendingOtp || cooldown > 0}
                    className="text-xs font-bold text-emerald-300 transition hover:text-emerald-200 disabled:text-slate-500"
                  >
                    {sendingOtp
                      ? 'Sending...'
                      : cooldown > 0
                        ? `Resend in ${cooldown}s`
                        : otpSent
                          ? 'Resend OTP'
                          : 'Send OTP'}
                  </button>
                </div>
                <OtpInput value={otp} onChange={setOtp} disabled={loading} />
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2.5 text-xs font-medium text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{info}</span>
              </div>
            )}

            {mode === 'otp' && devOtp && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Dev Mode OTP
                  </div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tracking-widest text-white">
                    {devOtp}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOtp(devOtp)}
                  className="rounded-lg border border-amber-300/40 bg-amber-400/20 px-3 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-400 hover:text-[#0B0E14]"
                >
                  Fill
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3.5 text-sm font-extrabold text-[#06120D] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              {mode === 'password' ? 'Sign In' : 'Verify & Sign In'}
            </button>
          </form>

          <div className="mt-5 border-t border-white/[0.07] pt-4 text-center text-xs text-slate-400">
            New to PlayZone?{' '}
            <button
              type="button"
              onClick={onSwitchToRegister}
              className="font-bold text-emerald-300 hover:text-emerald-200"
            >
              Create account
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
