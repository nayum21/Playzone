import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2, Save, Shield, Smartphone } from 'lucide-react';
import { adminApi } from '../../api/client';
import AdminReferralsSection from './AdminReferralsSection';

export default function AdminBonusesSettingsSection({ pwa, onNotify }) {
  const [enabled, setEnabled] = useState(false);
  const [apkUrl, setApkUrl] = useState('');
  const [appVersion, setAppVersion] = useState('v1.0.0');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadApk = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.getAppDownload();
      const c = data.config || {};
      setEnabled(Boolean(c.apk_download_enabled));
      setApkUrl(String(c.apk_download_url || ''));
      setAppVersion(String(c.app_version || 'v1.0.0'));
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadApk();
  }, [loadApk]);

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

  return (
    <div className="animate-fade-in-up space-y-4">
      {/* Standalone PZ Admin PWA Install Card */}
      <section className="cmd-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icons/icon-192.png"
              alt="PZ Admin"
              className="h-11 w-11 rounded-xl border border-white/10"
            />
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                PZ Admin App (PWA)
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
                {pwa?.isInstalled
                  ? 'Running in standalone app mode on this device.'
                  : 'Install PZ Admin on your phone or desktop for instant fullscreen access.'}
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
              Install Admin App
            </button>
          )}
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
                Stored permanently in PostgreSQL <code className="font-mono text-emerald-400">app_settings</code>.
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
                  Shows &ldquo;Download APK&rdquo; beside &ldquo;Install App&rdquo; in Player Lobby &amp; Profile.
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
                  placeholder="https://example.com/playzone-v1.0.0.apk"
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

      {/* Referral Bonus Program Settings */}
      <AdminReferralsSection onNotify={onNotify} />
    </div>
  );
}
