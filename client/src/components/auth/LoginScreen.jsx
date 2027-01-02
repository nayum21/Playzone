import React, { useEffect, useState } from 'react';
import {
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
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { authApi } from '../../api/client';
import AuthBackdrop from './AuthBackdrop';
import OtpInput from './OtpInput';
import TurnstileWidget, { getTurnstileSiteKey } from './TurnstileWidget';

export default function LoginScreen({ onSuccess, onSwitchToRegister }) {
  const [mode, setMode] = useState('password'); // 'password' | 'otp' | 'forgot'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [info, setInfo] = useState('');
  const [turnstileEnabled, setTurnstileEnabled] = useState(true);
  const [turnstileRequired, setTurnstileRequired] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  useEffect(() => {
    let active = true;
    authApi
      .getConfig()
      .then((cfg) => {
        if (!active) return;
        const hasSiteKey = Boolean(getTurnstileSiteKey());
        const serverOn = Boolean(cfg?.turnstileEnabled);
        setTurnstileEnabled(serverOn || hasSiteKey || true);
        setTurnstileRequired(serverOn && hasSiteKey);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const resetCaptcha = () => {
    setTurnstileToken('');
    setTurnstileReset((n) => n + 1);
  };

  const showError = (msg) => {
    setError(msg);
    setErrorKey((k) => k + 1);
  };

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
    resetCaptcha();
  }

  async function handleSendOtp() {
    setError('');
    setInfo('');
    setDevOtp('');
    if (!identifier.trim()) {
      showError('Enter your registered email or phone number first.');
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      showError('Please wait a moment for the security check to complete.');
      return;
    }
    setSendingOtp(true);
    try {
      const res = await authApi.sendOtp({
        identifier: identifier.trim(),
        purpose: mode === 'forgot' ? 'reset_password' : 'login',
        turnstileToken,
      });
      setOtpSent(true);
      setCooldown(30);
      if (res.devOtp) {
        setDevOtp(String(res.devOtp));
      }
      setInfo(res.message || 'OTP sent. Check your email or SMS.');
    } catch (err) {
      showError(err.message);
    } finally {
      setSendingOtp(false);
      resetCaptcha();
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!identifier.trim()) {
      showError(
        mode === 'password'
          ? 'Enter your email, phone, or username.'
          : 'Enter your email or phone number.'
      );
      return;
    }

    if (mode === 'password' && !password) {
      showError('Enter your password.');
      return;
    }

    if (mode === 'forgot') {
      if (!otpSent) {
        handleSendOtp();
        return;
      }
      if (otp.replace(/\D/g, '').length !== 6) {
        showError('Enter the 6-digit reset OTP.');
        return;
      }
      if (newPassword.length < 6) {
        showError('New password must be at least 6 characters.');
        return;
      }
      if (turnstileRequired && !turnstileToken) {
        showError('Please wait a moment for the security check to complete.');
        return;
      }
      setLoading(true);
      try {
        const res = await authApi.resetPassword({
          identifier: identifier.trim(),
          otp: otp.trim(),
          newPassword,
          turnstileToken,
        });
        setMode('password');
        setPassword('');
        setNewPassword('');
        setOtp('');
        setOtpSent(false);
        setDevOtp('');
        setInfo(res.message || 'Password updated! Sign in with your new password.');
      } catch (err) {
        showError(err.message);
      } finally {
        setLoading(false);
        resetCaptcha();
      }
      return;
    }

    if (mode === 'otp' && otp.replace(/\D/g, '').length !== 6) {
      showError('Enter the 6-digit OTP code.');
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      showError('Please wait a moment for the security check to complete.');
      return;
    }

    setLoading(true);
    try {
      const payload =
        mode === 'password'
          ? { mode: 'password', identifier: identifier.trim(), password, turnstileToken }
          : { mode: 'otp', identifier: identifier.trim(), otp: otp.trim(), turnstileToken };

      const data = await authApi.login(payload);
      onSuccess(data);
    } catch (err) {
      showError(err.message);
      resetCaptcha();
    } finally {
      setLoading(false);
    }
  }

  const isOtpTab = mode === 'otp';
  const showTabs = mode === 'password' || mode === 'otp';

  return (
    <AuthBackdrop
      title={
        <>
          Play<span className="text-[#10B981]">Zone</span>
        </>
      }
      subtitle={
        mode === 'forgot'
          ? 'Reset your password securely with a 6-digit OTP'
          : 'Sign in securely to access your wallet and live games'
      }
    >
      {/* Animated sliding segmented switcher */}
      {showTabs ? (
        <div className="relative mb-5 grid grid-cols-2 rounded-2xl border border-white/[0.08] bg-[#0B0E14] p-1">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-xl transition-transform duration-200 ease-out"
            style={{
              transform: isOtpTab ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)',
              background: isOtpTab
                ? 'rgba(16,185,129,0.16)'
                : 'rgba(225,29,72,0.18)',
              border: isOtpTab
                ? '1px solid rgba(16,185,129,0.4)'
                : '1px solid rgba(225,29,72,0.42)',
            }}
          />
          <button
            type="button"
            onClick={() => switchMode('password')}
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-colors ${
              !isOtpTab ? 'text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            Password
          </button>
          <button
            type="button"
            onClick={() => switchMode('otp')}
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-colors ${
              isOtpTab ? 'text-[#34D399]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            OTP Login
          </button>
        </div>
      ) : (
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-[#10B981]/25 bg-[#10B981]/[0.07] px-3.5 py-2.5 text-xs font-semibold text-[#34D399]">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Password Recovery via OTP</span>
        </div>
      )}

      <form key={mode} onSubmit={handleSubmit} className="pz-auth-enter space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
            {mode === 'password' ? 'Email, Phone, or Username' : 'Email or Phone Number'}
          </label>
          <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0B0E14] px-3.5 py-3 transition-colors duration-150 focus-within:border-[#10B981]/70">
            {identifier.includes('@') ? (
              <Mail className="h-4 w-4 shrink-0 text-[#10B981]" />
            ) : (
              <Smartphone className="h-4 w-4 shrink-0 text-[#10B981]" />
            )}
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={
                mode === 'password'
                  ? 'you@example.com or +91...'
                  : 'you@example.com or +91...'
              }
              className="w-full bg-transparent text-sm text-[#F8FAFC] outline-none placeholder:text-[#64748B]"
              autoComplete="username"
            />
          </div>
        </div>

        {mode === 'password' ? (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-[#CBD5E1]">Password</label>
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-[11px] font-semibold text-[#34D399] transition hover:text-emerald-200"
              >
                Forgot password?
              </button>
            </div>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0B0E14] px-3.5 py-3 transition-colors duration-150 focus-within:border-[#10B981]/70">
              <Lock className="h-4 w-4 shrink-0 text-[#10B981]" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full bg-transparent text-sm text-[#F8FAFC] outline-none placeholder:text-[#64748B]"
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="text-[#64748B] transition hover:text-[#F8FAFC]"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#CBD5E1]">
                {mode === 'forgot' ? 'Reset OTP (6 Digits)' : 'Enter 6-Digit OTP'}
              </label>
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={sendingOtp || cooldown > 0}
                className="tabular-nums rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-1 text-[11px] font-bold text-[#34D399] transition hover:bg-[#10B981]/20 disabled:border-white/[0.08] disabled:bg-white/[0.03] disabled:text-[#64748B]"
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

            <OtpInput
              key={`otp-${errorKey}`}
              value={otp}
              onChange={setOtp}
              disabled={loading}
              hasError={Boolean(error)}
            />

            {mode === 'forgot' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                  New Password
                </label>
                <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0B0E14] px-3.5 py-3 transition-colors duration-150 focus-within:border-[#10B981]/70">
                  <Lock className="h-4 w-4 shrink-0 text-[#10B981]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full bg-transparent text-sm text-[#F8FAFC] outline-none placeholder:text-[#64748B]"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-[#64748B] transition hover:text-[#F8FAFC]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <div
            key={`err-${errorKey}`}
            className="pz-otp-shake flex items-start gap-2 rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 px-3 py-2.5 text-xs font-medium text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F43F5E]" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="pz-auth-enter flex items-start gap-2 rounded-xl border border-[#10B981]/35 bg-[#10B981]/10 px-3 py-2.5 text-xs font-medium text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
            <span>{info}</span>
          </div>
        )}

        {(mode === 'otp' || mode === 'forgot') && devOtp && (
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

        <TurnstileWidget
          enabled={turnstileEnabled}
          onToken={setTurnstileToken}
          resetSignal={turnstileReset}
        />

        <button
          type="submit"
          disabled={loading}
          className="btn-crimson inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ArrowRight className="h-4 w-4" />
          )}
          {mode === 'password'
            ? 'Sign In'
            : mode === 'forgot'
              ? otpSent
                ? 'Reset Password'
                : 'Send Reset OTP'
              : 'Verify & Sign In'}
        </button>
      </form>

      {mode === 'forgot' && (
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={() => switchMode('password')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#94A3B8] transition hover:text-[#F8FAFC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </button>
        </div>
      )}

      <div className="mt-5 border-t border-white/[0.07] pt-4 text-center text-xs text-[#94A3B8]">
        New to PlayZone?{' '}
        <button
          type="button"
          onClick={onSwitchToRegister}
          className="font-bold text-[#34D399] transition hover:text-emerald-200"
        >
          Create account
        </button>
      </div>
    </AuthBackdrop>
  );
}
