import React, { useEffect, useState } from 'react';
import {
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
  Gift,
} from 'lucide-react';
import { authApi } from '../../api/client';
import AuthBackdrop from './AuthBackdrop';
import OtpInput from './OtpInput';
import TurnstileWidget, { getTurnstileSiteKey } from './TurnstileWidget';

function getPasswordStrength(pw) {
  if (!pw) return { level: 0, label: '', color: 'bg-white/10' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 11) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { level: 1, label: 'Weak', color: 'bg-[#F43F5E]' };
  if (score <= 3) return { level: 2, label: 'Good', color: 'bg-amber-400' };
  return { level: 3, label: 'Strong', color: 'bg-[#10B981]' };
}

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
  const [errorKey, setErrorKey] = useState(0);
  const [info, setInfo] = useState('');
  const [requireOtp, setRequireOtp] = useState(true);
  const [emailOtpEnabled, setEmailOtpEnabled] = useState(false);
  const [smsOtpEnabled, setSmsOtpEnabled] = useState(false);
  const [turnstileEnabled, setTurnstileEnabled] = useState(true);
  const [turnstileRequired, setTurnstileRequired] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  const strength = getPasswordStrength(password);

  const resetCaptcha = () => {
    setTurnstileToken('');
    setTurnstileReset((n) => n + 1);
  };

  const showError = (msg) => {
    setError(msg);
    setErrorKey((k) => k + 1);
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
      showError('Username must be 3–24 characters (letters, numbers, underscore).');
      return;
    }
    if (!targetIdentifier) {
      showError(
        emailOtpEnabled && !smsOtpEnabled
          ? 'Enter your email address to receive the OTP code.'
          : 'Provide at least a phone number or email address.'
      );
      return;
    }
    if (requireOtp && emailOtpEnabled && !smsOtpEnabled && !targetIdentifier.includes('@')) {
      showError('Enter your email address to receive the 6-digit OTP.');
      return;
    }
    if (password.length < 8) {
      showError('Password must be at least 8 characters long.');
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      showError('Please wait a moment for the security check to complete.');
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
      setInfo(res.message || '6-digit code sent. Check your email or SMS.');
    } catch (err) {
      showError(err.message);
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
      showError('Please wait a moment for the security check to complete.');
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
      showError(err.message);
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
      showError('Enter the full 6-digit verification code.');
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      showError('Please wait a moment for the security check to complete.');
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
      showError(err.message);
      resetCaptcha();
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthBackdrop
      title={
        <>
          Join Play<span className="text-[#10B981]">Zone</span>
        </>
      }
      subtitle={
        !requireOtp
          ? 'Create your PlayZone account in seconds'
          : step === 1
            ? 'Step 1 of 2 — Enter your account details'
            : 'Step 2 of 2 — Verify your 6-digit OTP code'
      }
    >
      {/* Animated 2-step progress stepper */}
      {requireOtp && (
        <div className="mb-5">
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold">
            <span className="inline-flex items-center gap-1.5 text-[#34D399]">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#10B981] text-[10px] text-[#042416]">
                1
              </span>
              Details
            </span>
            <span
              className={`inline-flex items-center gap-1.5 transition-colors ${
                step === 2 ? 'text-[#34D399]' : 'text-[#64748B]'
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] transition-colors ${
                  step === 2
                    ? 'bg-[#10B981] text-[#042416]'
                    : 'border border-white/[0.18] bg-white/[0.04] text-[#94A3B8]'
                }`}
              >
                2
              </span>
              Verify OTP
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-[#10B981] transition-[width] duration-300 ease-out"
              style={{ width: step === 2 ? '100%' : '50%' }}
            />
          </div>
        </div>
      )}

      {step === 1 ? (
        <form key="reg-step-1" onSubmit={handleStepOne} className="pz-auth-enter space-y-3.5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              Username
            </label>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0B0E14] px-3.5 py-2.5 transition-colors duration-150 focus-within:border-[#10B981]/70">
              <User className="h-4 w-4 shrink-0 text-[#10B981]" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="lucky_player"
                className="w-full bg-transparent text-sm text-[#F8FAFC] outline-none placeholder:text-[#64748B]"
                autoComplete="username"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              Phone Number{' '}
              <span className="font-normal text-[#64748B]">
                {emailOtpEnabled ? '(optional)' : '(recommended for OTP)'}
              </span>
            </label>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0B0E14] px-3.5 py-2.5 transition-colors duration-150 focus-within:border-[#10B981]/70">
              <Smartphone className="h-4 w-4 shrink-0 text-[#10B981]" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+919876543210"
                className="w-full bg-transparent text-sm text-[#F8FAFC] outline-none placeholder:text-[#64748B]"
                autoComplete="tel"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              Email Address{' '}
              <span className="font-normal text-[#64748B]">
                {emailOtpEnabled ? '(OTP will be sent here)' : '(optional if phone given)'}
              </span>
            </label>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0B0E14] px-3.5 py-2.5 transition-colors duration-150 focus-within:border-[#10B981]/70">
              <Mail className="h-4 w-4 shrink-0 text-[#10B981]" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-transparent text-sm text-[#F8FAFC] outline-none placeholder:text-[#64748B]"
                autoComplete="email"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-[#CBD5E1]">
                Password <span className="font-normal text-[#64748B]">(min 8 chars)</span>
              </label>
              {strength.label && (
                <span
                  className={`text-[10px] font-bold ${
                    strength.level === 3
                      ? 'text-[#34D399]'
                      : strength.level === 2
                        ? 'text-amber-300'
                        : 'text-[#F43F5E]'
                  }`}
                >
                  {strength.label}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0B0E14] px-3.5 py-2.5 transition-colors duration-150 focus-within:border-[#10B981]/70">
              <Lock className="h-4 w-4 shrink-0 text-[#10B981]" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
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
            {password && (
              <div className="mt-1.5 grid grid-cols-3 gap-1">
                {[1, 2, 3].map((lvl) => (
                  <span
                    key={lvl}
                    className={`h-1 rounded-full transition-colors duration-200 ${
                      strength.level >= lvl ? strength.color : 'bg-white/[0.08]'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              Referral Code <span className="font-normal text-[#64748B]">(optional)</span>
            </label>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0B0E14] px-3.5 py-2.5 transition-colors duration-150 focus-within:border-[#E11D48]/60">
              <Gift className="h-4 w-4 shrink-0 text-[#E11D48]" />
              <input
                type="text"
                value={referralCode}
                onChange={(e) =>
                  setReferralCode(
                    e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20)
                  )
                }
                placeholder="e.g. PZ74X9K2"
                className="w-full bg-transparent font-mono text-sm uppercase tracking-wider text-[#F8FAFC] outline-none placeholder:text-[#64748B]"
              />
            </div>
          </div>

          {error && (
            <div
              key={`err1-${errorKey}`}
              className="pz-otp-shake flex items-start gap-2 rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 px-3 py-2.5 text-xs font-medium text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F43F5E]" />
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
            className="btn-crimson inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold disabled:opacity-60"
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
        <form
          key="reg-step-2"
          onSubmit={handleVerifyAndRegister}
          className="pz-auth-enter space-y-4"
        >
          <div className="rounded-2xl border border-[#10B981]/25 bg-[#10B981]/[0.08] p-3.5 text-xs text-slate-200">
            <div className="flex items-center gap-2 font-bold text-[#34D399]">
              <ShieldCheck className="h-4 w-4" />
              Enter Verification Code
            </div>
            <p className="mt-1 text-[#CBD5E1]">
              We sent a 6-digit OTP to{' '}
              <span className="font-mono font-bold text-white">{otpIdentifier}</span>.
            </p>
          </div>

          <OtpInput
            key={`reg-otp-${errorKey}`}
            value={otp}
            onChange={setOtp}
            disabled={loading}
            hasError={Boolean(error)}
          />

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setError('');
                setInfo('');
              }}
              className="inline-flex items-center gap-1 font-semibold text-[#94A3B8] transition hover:text-[#F8FAFC]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Edit details
            </button>
            <button
              type="button"
              onClick={handleResendOtp}
              disabled={loading || cooldown > 0}
              className="tabular-nums rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-1 text-[11px] font-bold text-[#34D399] transition hover:bg-[#10B981]/20 disabled:border-white/[0.08] disabled:bg-white/[0.03] disabled:text-[#64748B]"
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
            </button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              Referral Code <span className="font-normal text-[#64748B]">(optional)</span>
            </label>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0B0E14] px-3.5 py-2.5 transition-colors duration-150 focus-within:border-[#E11D48]/60">
              <Gift className="h-4 w-4 shrink-0 text-[#E11D48]" />
              <input
                type="text"
                value={referralCode}
                onChange={(e) =>
                  setReferralCode(
                    e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20)
                  )
                }
                placeholder="e.g. PZ74X9K2"
                className="w-full bg-transparent font-mono text-sm uppercase tracking-wider text-[#F8FAFC] outline-none placeholder:text-[#64748B]"
              />
            </div>
          </div>

          {error && (
            <div
              key={`err2-${errorKey}`}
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
            className="btn-crimson inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold disabled:opacity-60"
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

      <div className="mt-5 border-t border-white/[0.07] pt-4 text-center text-xs text-[#94A3B8]">
        Already have an account?{' '}
        <button
          type="button"
          onClick={onSwitchToLogin}
          className="font-bold text-[#34D399] transition hover:text-emerald-200"
        >
          Sign in
        </button>
      </div>
    </AuthBackdrop>
  );
}
