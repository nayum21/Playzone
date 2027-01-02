import React, { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Download,
  Headphones,
  Loader2,
  RotateCcw,
  Save,
  Shield,
  Smartphone,
  Undo2,
} from 'lucide-react';
import { adminApi } from '../../api/client';
import ConfirmDialog from '../ConfirmDialog';
import PlayZoneLogo from '../PlayZoneLogo';
import AdminReferralsSection from './AdminReferralsSection';

const RESET_ITEMS = [
  {
    scope: 'profit',
    key: 'profitResetAt',
    label: 'Profit / P&L',
    desc: 'Resets Net P&L, Bet Volume & Payouts counters to ₹0.00.',
  },
  {
    scope: 'withdrawals',
    key: 'withdrawalsResetAt',
    label: 'Withdrawals',
    desc: 'Resets Pending Withdrawals & Paid Withdrawal counters to 0.',
  },
  {
    scope: 'deposits',
    key: 'depositsResetAt',
    label: 'Deposits',
    desc: 'Resets Pending Deposits & Total Deposits counters to ₹0.00.',
  },
  {
    scope: 'bets',
    key: 'betsResetAt',
    label: 'Bets Count',
    desc: 'Resets Total Bets & Bets Today counters to 0.',
  },
];

export default function AdminBonusesSettingsSection({ pwa, onNotify }) {
  const [enabled, setEnabled] = useState(false);
  const [apkUrl, setApkUrl] = useState('');
  const [appVersion, setAppVersion] = useState('v1.0.0');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [resets, setResets] = useState({
    profitResetAt: null,
    betsResetAt: null,
    depositsResetAt: null,
    withdrawalsResetAt: null,
  });
  const [resetBusy, setResetBusy] = useState(false);
  const [confirmState, setConfirmState] = useState(null);

  const [supportEmail, setSupportEmail] = useState('king0921y@gmail.com');
  const [supportPhone, setSupportPhone] = useState('7372980921');
  const [supportTimings, setSupportTimings] = useState('10:00 AM – 10:00 PM IST');
  const [savingSupport, setSavingSupport] = useState(false);

  const [alertEnabled, setAlertEnabled] = useState(true);
  const [alertEmailEnabled, setAlertEmailEnabled] = useState(true);
  const [alertSoundEnabled, setAlertSoundEnabled] = useState(true);
  const [alertEmail, setAlertEmail] = useState('king0921y@gmail.com');
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [notifPerm, setNotifPerm] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [apkData, resetData, supportData, alertData] = await Promise.allSettled([
        adminApi.getAppDownload(),
        adminApi.getStatsResets(),
        adminApi.getSupportSettings(),
        adminApi.getAlertSettings(),
      ]);
      if (apkData.status === 'fulfilled') {
        const c = apkData.value.config || {};
        setEnabled(Boolean(c.apk_download_enabled));
        setApkUrl(String(c.apk_download_url || ''));
        setAppVersion(String(c.app_version || 'v1.0.0'));
      } else {
        onNotify(apkData.reason?.message || 'Failed to load APK settings', 'error');
      }
      if (resetData.status === 'fulfilled' && resetData.value?.resets) {
        setResets(resetData.value.resets);
      }
      if (supportData.status === 'fulfilled' && supportData.value?.config) {
        const s = supportData.value.config;
        setSupportEmail(String(s.email || 'king0921y@gmail.com'));
        setSupportPhone(String(s.phone || '7372980921'));
        setSupportTimings(String(s.timings || '10:00 AM – 10:00 PM IST'));
      }
      if (alertData.status === 'fulfilled' && alertData.value?.config) {
        const a = alertData.value.config;
        setAlertEnabled(Boolean(a.enabled));
        setAlertEmailEnabled(Boolean(a.email_enabled));
        setAlertSoundEnabled(Boolean(a.sound_enabled));
        setAlertEmail(String(a.admin_email || 'king0921y@gmail.com'));
      }
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleSaveApk(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await adminApi.updateAppDownload({
        apk_download_enabled: enabled,
        apk_download_url: apkUrl.trim(),
        app_version: appVersion.trim() || 'v1.0.0',
      });
      setEnabled(Boolean(res.config.apk_download_enabled));
      setApkUrl(String(res.config.apk_download_url || ''));
      setAppVersion(String(res.config.app_version || 'v1.0.0'));
      onNotify('Saved APK settings', 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAlerts(e) {
    e.preventDefault();
    setSavingAlerts(true);
    try {
      const res = await adminApi.updateAlertSettings({
        enabled: alertEnabled,
        email_enabled: alertEmailEnabled,
        sound_enabled: alertSoundEnabled,
        admin_email: alertEmail.trim(),
      });
      if (res.config) {
        setAlertEnabled(Boolean(res.config.enabled));
        setAlertEmailEnabled(Boolean(res.config.email_enabled));
        setAlertSoundEnabled(Boolean(res.config.sound_enabled));
        setAlertEmail(String(res.config.admin_email || 'king0921y@gmail.com'));
      }
      onNotify('Saved instant alert settings', 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSavingAlerts(false);
    }
  }

  async function handleEnableBrowserNotif() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onNotify('Browser notifications not supported on this device.', 'warning');
      return;
    }
    try {
      const p = await Notification.requestPermission();
      setNotifPerm(p);
      onNotify(
        p === 'granted' ? 'Browser popup alerts enabled!' : 'Notification permission denied.',
        p === 'granted' ? 'success' : 'warning'
      );
    } catch {
      onNotify('Could not request notification permission.', 'error');
    }
  }

  async function handleSaveSupport(e) {
    e.preventDefault();
    setSavingSupport(true);
    try {
      const res = await adminApi.updateSupportSettings({
        email: supportEmail.trim(),
        phone: supportPhone.trim(),
        timings: supportTimings.trim(),
      });
      if (res.config) {
        setSupportEmail(res.config.email);
        setSupportPhone(res.config.phone);
        setSupportTimings(res.config.timings);
      }
      onNotify('Saved support settings', 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSavingSupport(false);
    }
  }

  async function executeReset(scope, label) {
    setConfirmState(null);
    setResetBusy(true);
    try {
      const res = await adminApi.resetStats(scope);
      if (res.resets) setResets(res.resets);
      onNotify(
        scope === 'restore_all' ? 'Restored all-time stats' : `Reset ${label}`,
        scope === 'restore_all' ? 'info' : 'success'
      );
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setResetBusy(false);
    }
  }

  const hasActiveReset = Object.values(resets).some(Boolean);

  return (
    <div className="animate-fade-in-up space-y-4">
      {/* Standalone PZ Admin PWA / APK Card */}
      <section className="cmd-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <PlayZoneLogo iconOnly size={44} />
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                PZ Admin App
                {pwa?.isInstalled ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" />
                    Installed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/15 px-2 py-0.5 text-[10px] font-bold text-blue-300">
                    <Shield className="h-3 w-3" />
                    Standalone
                  </span>
                )}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Real Android APK (<code className="font-mono text-slate-300">PlayZone-Admin.apk</code>) builds via GitHub Actions → <strong>Build Android APKs</strong>.
              </p>
            </div>
          </div>

          {!pwa?.isInstalled && (
            <button
              type="button"
              onClick={() => pwa?.triggerInstall()}
              className="btn-crimson inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold"
            >
              <Download className="h-4 w-4" />
              Install Web App
            </button>
          )}
        </div>
      </section>

      {/* Dashboard Stats Reset Control */}
      <section className="cmd-card rounded-2xl p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-400">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Reset Dashboard Stats (Profit, Withdrawals, Deposits, Bets)
              </h2>
              <p className="text-xs text-slate-400">
                Safely resets counters to 0 in PostgreSQL <code className="font-mono text-emerald-400">app_settings</code> — user wallets stay 100% safe and you can restore all-time anytime.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveReset && (
              <button
                type="button"
                disabled={resetBusy}
                onClick={() =>
                  setConfirmState({
                    title: 'Restore All-Time Stats?',
                    message: 'Clears all reset timestamps so full lifetime Profit, Deposits, Withdrawals, and Bets appear again.',
                    confirmLabel: 'Restore All-Time',
                    variant: 'success',
                    onConfirm: () => executeReset('restore_all', 'All-Time Stats'),
                  })
                }
                className="btn-subtle inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-300"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Restore All-Time
              </button>
            )}
            <button
              type="button"
              disabled={resetBusy}
              onClick={() =>
                setConfirmState({
                  title: 'Reset ALL Dashboard Stats?',
                  message:
                    'Resets Profit / P&L, Bets, Deposits, and Withdrawals counters to 0 from now onward. Real user wallet balances are NOT deleted.',
                  confirmLabel: 'Reset All',
                  variant: 'danger',
                  onConfirm: () => executeReset('all', 'All Stats'),
                })
              }
              className="btn-crimson inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50"
            >
              {resetBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              Reset All
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {RESET_ITEMS.map((item) => {
            const since = resets[item.key];
            return (
              <div
                key={item.scope}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#0B0E14] p-3.5"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">{item.label}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{item.desc}</div>
                  {since && (
                    <div className="tabular-nums mt-1 font-mono text-[10px] text-amber-400">
                      Reset since:{' '}
                      {new Date(since).toLocaleString([], {
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() =>
                    setConfirmState({
                      title: `Reset ${item.label}?`,
                      message: `${item.desc} Real user balances remain intact and logged in Audit Logs.`,
                      confirmLabel: `Reset ${item.label}`,
                      variant: 'warning',
                      onConfirm: () => executeReset(item.scope, item.label),
                    })
                  }
                  className="btn-subtle shrink-0 rounded-xl px-3 py-2 text-[11px] font-bold text-amber-300 hover:border-amber-500/40"
                >
                  Reset
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Player App Download / Direct APK Control */}
      <section className="cmd-card rounded-2xl p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E11D48]/25 bg-[#E11D48]/10 text-[#FB7185]">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Player App Download Control</h2>
              <p className="text-xs text-slate-400">
                Paste your <code className="font-mono text-slate-300">PlayZone-Player.apk</code> direct URL below to enable real APK downloads for players.
              </p>
            </div>
          </div>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
              enabled
                ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                : 'border-white/10 bg-white/[0.04] text-slate-400'
            }`}
          >
            {enabled ? 'APK Live' : 'APK Hidden'}
          </span>
        </div>

        {loading ? (
          <div className="space-y-2.5">
            <div className="skeleton h-14 w-full rounded-xl" />
            <div className="skeleton h-12 w-full rounded-xl" />
          </div>
        ) : (
          <form onSubmit={handleSaveApk} className="space-y-3.5">
            <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0B0E14] px-4 py-3">
              <div>
                <div className="text-xs font-semibold text-white">
                  Enable Direct APK Download (<code className="font-mono text-[11px] text-slate-300">apk_download_enabled</code>)
                </div>
                <div className="text-[11px] text-slate-400">
                  Shows &ldquo;Download APK&rdquo; button in Player Lobby &amp; Profile.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                onClick={() => setEnabled((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                  enabled
                    ? 'border-emerald-400/50 bg-emerald-500/85'
                    : 'border-white/10 bg-[#1E2534]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_160px]">
              <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5 text-[10px] font-semibold uppercase text-slate-400">
                Direct APK URL (apk_download_url)
                <input
                  type="url"
                  value={apkUrl}
                  onChange={(e) => setApkUrl(e.target.value)}
                  placeholder="https://github.com/nayum21/Playzone/releases/download/v1.0.1/PlayZone-Player.apk"
                  className="mt-1 w-full bg-transparent font-mono text-xs font-medium text-white outline-none placeholder:text-slate-600"
                />
              </label>

              <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5 text-[10px] font-semibold uppercase text-slate-400">
                Version (app_version)
                <input
                  type="text"
                  value={appVersion}
                  onChange={(e) => setAppVersion(e.target.value)}
                  placeholder="v1.0.0"
                  className="tabular-nums mt-1 w-full bg-transparent font-mono text-xs font-bold text-emerald-400 outline-none placeholder:text-slate-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-[#05150E] transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save APK Settings
              </button>
              {apkUrl && /^https?:\/\//i.test(apkUrl.trim()) && (
                <a
                  href={apkUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-subtle inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Test Link
                </a>
              )}
            </div>
          </form>
        )}
      </section>

      {/* Instant Admin Alerts (Deposit & Withdrawal) */}
      <section className="cmd-card rounded-2xl p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-400">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Instant Admin Alerts (Deposits &amp; Withdrawals)
              </h2>
              <p className="text-xs text-slate-400">
                Get live chime, browser popup &amp; Brevo email the instant a player submits a payment request.
              </p>
            </div>
          </div>

          {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
            <button
              type="button"
              onClick={handleEnableBrowserNotif}
              className="btn-subtle rounded-xl px-3 py-2 text-xs font-semibold text-amber-300 hover:border-amber-500/40"
            >
              Enable Browser Popups
            </button>
          )}
          {notifPerm === 'granted' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
              <CheckCircle2 className="h-3 w-3" /> Popups ON
            </span>
          )}
        </div>

        <form onSubmit={handleSaveAlerts} className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {[
              {
                label: 'Live Alerts',
                checked: alertEnabled,
                onChange: () => setAlertEnabled((v) => !v),
              },
              {
                label: 'Sound Chime',
                checked: alertSoundEnabled,
                onChange: () => setAlertSoundEnabled((v) => !v),
              },
              {
                label: 'Email Alert (Brevo)',
                checked: alertEmailEnabled,
                onChange: () => setAlertEmailEnabled((v) => !v),
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0B0E14] px-3.5 py-2.5 text-xs font-semibold text-white"
              >
                <span>{item.label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.checked}
                  onClick={item.onChange}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                    item.checked
                      ? 'border-emerald-400/50 bg-emerald-500/85'
                      : 'border-white/10 bg-[#1E2534]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      item.checked ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="flex-1 rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5 text-[10px] font-semibold uppercase text-slate-400">
              Admin Alert Email
              <input
                type="email"
                value={alertEmail}
                onChange={(e) => setAlertEmail(e.target.value)}
                placeholder="king0921y@gmail.com"
                className="mt-1 w-full bg-transparent font-mono text-xs font-medium text-white outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={savingAlerts}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-[#05150E] transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {savingAlerts ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Alert Settings
            </button>
          </div>
        </form>
      </section>

      {/* Customer Support Contact Settings */}
      <section className="cmd-card rounded-2xl p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
            <Headphones className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">Customer Support Contact Settings</h2>
            <p className="text-xs text-slate-400">
              Updates Email, Phone / WhatsApp &amp; Timings live in PlayZone Player App (PostgreSQL <code className="font-mono text-emerald-400">support_config</code>).
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveSupport} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5 text-[10px] font-semibold uppercase text-slate-400">
              Support Email
              <input
                type="email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                placeholder="king0921y@gmail.com"
                className="mt-1 w-full bg-transparent font-mono text-xs font-medium text-white outline-none"
              />
            </label>
            <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5 text-[10px] font-semibold uppercase text-slate-400">
              Phone / WhatsApp (10 digits)
              <input
                type="tel"
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
                placeholder="7372980921"
                className="tabular-nums mt-1 w-full bg-transparent font-mono text-xs font-medium text-emerald-400 outline-none"
              />
            </label>
            <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5 text-[10px] font-semibold uppercase text-slate-400">
              Support Timings
              <input
                type="text"
                value={supportTimings}
                onChange={(e) => setSupportTimings(e.target.value)}
                placeholder="10:00 AM – 10:00 PM IST"
                className="mt-1 w-full bg-transparent text-xs font-medium text-white outline-none"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={savingSupport}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-[#05150E] transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {savingSupport ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Support Settings
          </button>
        </form>
      </section>

      {/* Referral Bonus Program Settings */}
      <AdminReferralsSection onNotify={onNotify} />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        onCancel={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
      />
    </div>
  );
}
