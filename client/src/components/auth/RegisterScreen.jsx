import React, { useEffect, useState } from 'react';
import {
  Zap,
  User,
  Mail,
  Smartphone,
  Lock,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { authApi } from '../../api/client';
import OtpInput from './OtpInput';
import TurnstileWidget, { getTurnstileSiteKey } from './TurnstileWidget';

export default function RegisterScreen({ onSuccess, onSwitchToLogin }) {
  const [step, setStep] = useState(1); // 1: Account Details, 2: 6-digit OTP verification
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (
        (params.get('ref') || localStorage.getItem('playzone_ref_code') || '')
          .trim()
          .toUpperCase()
      );
    } catch {
      return '';
    }
  });
  const [showPassword, setShowPassword] = useState(false);

  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [otpIdentifier, setOtpIdentifier] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [requireOtp, setRequireOtp] = useState(true);
  const [emailOtpEnabled, setEmailOtpEnabled] = useState(false);
  const [smsOtpEnabled, setSmsOtpEnabled] = useState(false);
  const [turnstileEnabled, setTurnstileEnabled] = useState(true);
  const [turnstileRequired, setTurnstileRequired] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  const resetCaptcha = () => {
    setTurnstileToken('');
    setTurnstileReset((n) => n + 1);
  };

  useEffect(() => {
    let active = true;
    authApi
      .getConfig()
      .then((cfg) => {
        if (!active) return;
        if (typeof cfg?.requireOtpForRegister === 'boolean') {
          setRequireOtp(cfg.requireOtpForRegister);
        }
        if (typeof cfg?.emailOtpEnabled === 'boolean') {
          setEmailOtpEnabled(cfg.emailOtpEnabled);
        }
        if (typeof cfg?.smsOtpEnabled === 'boolean') {
          setSmsOtpEnabled(cfg.smsOtpEnabled);
        }
        const hasSiteKey = Boolean(getTurnstileSiteKey());
        const serverOn = Boolean(cfg?.turnstileEnabled);
        setTurnstileEnabled(serverOn || hasSiteKey || true);
        setTurnstileRequired(serverOn && hasSiteKey);
      })
      .catch(() => {
        // Keep default behavior if config endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  function resolveContactIdentifier() {
    const cleanPhone = phone.trim().replace(/[\s\-()]/g, '');
    const cleanEmail = email.trim().toLowerCase();
    if (emailOtpEnabled) {
      return cleanEmail || cleanPhone;
    }
    return cleanPhone || cleanEmail;
  }

  async function handleStepOne(e) {
    e.preventDefault();
    setError('');
    setInfo('');

    const cleanUsername = username.trim();
    const targetIdentifier = resolveContactIdentifier();

    if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanUsername)) {
      setError('Username must be 3–24 characters (letters, numbers, underscore).');
      return;
    }
    if (!targetIdentifier) {
      setError(
        emailOtpEnabled && !smsOtpEnabled
          ? 'Enter your email address to receive the OTP code.'
          : 'Provide at least a phone number or email address.'
      );
      return;
    }
    if (requireOtp && emailOtpEnabled && !smsOtpEnabled && !targetIdentifier.includes('@')) {
      setError('Enter your email address to receive the 6-digit OTP.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      setError('Please wait a moment for the security check to complete.');
      return;
    }

    setLoading(true);
    try {
      if (!requireOtp) {
        const regRes = await authApi.register({
          username: cleanUsername,
          phone: phone.trim() || null,
          email: email.trim().toLowerCase() || null,
          password,
          referralCode: referralCode.trim().toUpperCase() || undefined,
          turnstileToken,
        });
        try {
          localStorage.removeItem('playzone_ref_code');
        } catch {
          // ignore
        }
        onSuccess(regRes);
        return;
      }

      const res = await authApi.sendOtp({
        identifier: targetIdentifier,
        purpose: 'register',
        turnstileToken,
      });
      setOtpIdentifier(res.identifier || targetIdentifier);
      setOtp('');
      setDevOtp(res.devOtp ? String(res.devOtp) : '');
      setStep(2);
      setCooldown(30);
      setInfo(res.message || '6-digit code sent. Check the server console in dev mode.');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      resetCaptcha();
    }
  }

  async function handleResendOtp() {
    if (cooldown > 0 || !otpIdentifier) return;
    setError('');
    setInfo('');
    if (turnstileRequired && !turnstileToken) {
      setError('Please wait a moment for the security check to complete.');
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.sendOtp({
        identifier: otpIdentifier,
        purpose: 'register',
        turnstileToken,
      });
      setCooldown(30);
      if (res.devOtp) {
        setDevOtp(String(res.devOtp));
      }
      setInfo(res.message || 'A new 6-digit OTP has been sent.');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      resetCaptcha();
    }
  }

  async function handleVerifyAndRegister(e) {
    e.preventDefault();
    setError('');
    setInfo('');

    if (otp.replace(/\D/g, '').length !== 6) {
      setError('Enter the full 6-digit verification code.');
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      setError('Please wait a moment for the security check to complete.');
      return;
    }

    setLoading(true);
    try {
      // Step 2a: Verify OTP & receive short-lived signed verificationToken
      const verifyRes = await authApi.verifyOtp({
        identifier: otpIdentifier,
        otp: otp.trim(),
        purpose: 'register',
      });

      // Step 2b: Create verified user account with atomic DB transaction
      const regRes = await authApi.register({
        username: username.trim(),
        phone: phone.trim() || null,
        email: email.trim().toLowerCase() || null,
        password,
        verificationToken: verifyRes.verificationToken,
        referralCode: referralCode.trim().toUpperCase() || undefined,
        turnstileToken,
      });
      try {
        localStorage.removeItem('playzone_ref_code');
      } catch {
        // ignore
      }

      onSuccess(regRes);
    } catch (err) {
      setError(err.message);
      resetCaptcha();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center bg-[#0A0708] px-4 py-8 text-[#F8FAFC]">
      <div
        className="pointer-events-none fixed inset-0 bg-grid-pattern opacity-45"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 580px 320px at 50% 0%, rgba(255,46,77,0.16), transparent 70%)',
        }}
      />

      <div className="relative z-10 w-full max-w-md modal-bounce-in">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF2E4D] to-[#F97316] shadow-crimson">
            <Zap className="h-6 w-6 fill-white text-white" strokeWidth={2.4} />
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight">
            Join Play<span className="text-[#FF2E4D]">Zone</span>
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {!requireOtp
              ? 'Create your PlayZone account with username and password'
              : step === 1
                ? 'Step 1 of 2 — Create your account credentials'
                : 'Step 2 of 2 — Verify your 6-digit OTP code'}
          </p>
        </div>

        <div className="glass-card rounded-3xl border-white/10 p-5 sm:p-6">
          {/* Progress indicator */}
          {requireOtp && (
            <div className="mb-5 grid grid-cols-2 gap-2">
              <div className="h-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.6)]" />
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  step === 2 ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.6)]' : 'bg-white/10'
                }`}
              />
            </div>
          )}

          {step === 1 ? (
            <form onSubmit={handleStepOne} className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Username
                </label>
                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0B0E14]/85 px-3.5 py-2.5 focus-within:border-emerald-400/60">
                  <User className="h-4 w-4 shrink-0 text-emerald-400" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="lucky_player"
                    className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                    autoComplete="username"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Phone Number{' '}
                  <span className="text-slate-500">
                    {emailOtpEnabled ? '(optional)' : '(recommended for OTP)'}
                  </span>
                </label>
                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0B0E14]/85 px-3.5 py-2.5 focus-within:border-emerald-400/60">
                  <Smartphone className="h-4 w-4 shrink-0 text-emerald-400" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                    autoComplete="tel"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Email Address{' '}
                  <span className="text-slate-500">
                    {emailOtpEnabled ? '(OTP will be sent here)' : '(optional if phone given)'}
                  </span>
                </label>
                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0B0E14]/85 px-3.5 py-2.5 focus-within:border-emerald-400/60">
                  <Mail className="h-4 w-4 shrink-0 text-emerald-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                    autoComplete="email"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Password <span className="text-slate-500">(min 8 characters)</span>
                </label>
                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0B0E14]/85 px-3.5 py-2.5 focus-within:border-emerald-400/60">
                  <Lock className="h-4 w-4 shrink-0 text-emerald-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Referral Code <span className="text-slate-500">(optional)</span>
                </label>
                <div className="flex items-center gap-2 rounded-2xl border border-[#2A161A] bg-[#0A0708]/85 px-3.5 py-2.5 focus-within:border-[#FF2E4D]/60">
                  <span className="font-mono text-xs font-bold text-[#FF2E4D]">REF</span>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20))}
                    placeholder="e.g. PZ74X9K2"
                    className="w-full bg-transparent font-mono text-sm uppercase tracking-wider text-white outline-none placeholder:text-slate-500"
                  />
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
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
                className="btn-crimson inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-extrabold disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                {requireOtp ? 'Send 6-Digit OTP' : 'Create Account'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyAndRegister} className="space-y-4">
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] p-3.5 text-xs text-slate-200">
                <div className="flex items-center gap-2 font-bold text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                  OTP Verification Required
                </div>
                <p className="mt-1 text-slate-300">
                  Enter the 6-digit code sent to{' '}
                  <span className="font-mono font-bold text-white">{otpIdentifier}</span>.
                </p>
              </div>

              <OtpInput value={otp} onChange={setOtp} disabled={loading} />

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setError('');
                    setInfo('');
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-slate-400 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Edit details
                </button>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={loading || cooldown > 0}
                  className="font-bold text-emerald-300 hover:text-emerald-200 disabled:text-slate-500"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Referral Code <span className="text-slate-500">(optional)</span>
                </label>
                <div className="flex items-center gap-2 rounded-2xl border border-[#2A161A] bg-[#0A0708]/85 px-3.5 py-2.5 focus-within:border-[#FF2E4D]/60">
                  <span className="font-mono text-xs font-bold text-[#FF2E4D]">REF</span>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20))}
                    placeholder="e.g. PZ74X9K2"
                    className="w-full bg-transparent font-mono text-sm uppercase tracking-wider text-white outline-none placeholder:text-slate-500"
                  />
                </div>
              </div>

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

              {devOtp && (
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
                disabled={loading || otp.replace(/\D/g, '').length !== 6}
                className="btn-crimson inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-extrabold disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Verify &amp; Create Account
              </button>
            </form>
          )}

          <div className="mt-5 border-t border-white/[0.07] pt-4 text-center text-xs text-slate-400">
            Already have an account?{' '}
            <button
              type="button"
              onClick={onSwitchToLogin}
              className="font-bold text-emerald-300 hover:text-emerald-200"
            >
              Sign in
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
