import React, { useCallback, useEffect, useState } from 'react';
import { Download, Loader2, Save, Smartphone } from 'lucide-react';
import { adminApi } from '../../api/client';
import AdminReferralsSection from './AdminReferralsSection';

export default function AdminBonusesSettingsSection({ onNotify }) {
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
      onNotify('App Download / APK settings saved to PostgreSQL!', 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-fade-in-up space-y-5">
      {/* App Download / APK Settings Card */}
      <section className="glass-card rounded-3xl border-[#2A161A] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
              <Smartphone className="h-4 w-4 text-[#FF2E4D]" />
              App Download / Direct APK Settings
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              PWA &ldquo;Install App&rdquo; works automatically on Chrome &amp; iOS. Enable an optional direct Android APK download button below (saved in PostgreSQL <code className="font-mono text-emerald-300">app_settings</code>).
            </p>
          </div>
          <span
            className={`rounded-lg px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase ${
              enabled
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                : 'bg-slate-700/60 text-slate-300'
            }`}
          >
            {enabled ? 'APK Live' : 'APK Hidden'}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center py-6 text-xs text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
            Loading APK settings...
          </div>
        ) : (
          <form onSubmit={handleSaveApk} className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0B0E14] px-4 py-3">
              <div>
                <div className="text-xs font-bold text-white">Enable Direct APK Download Button</div>
                <div className="text-[11px] text-slate-400">
                  Shows &ldquo;Download APK&rdquo; beside &ldquo;Install App&rdquo; in Lobby &amp; Profile.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEnabled((v) => !v)}
                className={`rounded-xl px-4 py-2 font-mono text-[11px] font-extrabold uppercase transition ${
                  enabled
                    ? 'bg-emerald-500 text-[#06120D]'
                    : 'border border-white/15 bg-white/[0.06] text-slate-300'
                }`}
              >
                {enabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_160px]">
              <label className="rounded-2xl border border-white/10 bg-[#0B0E14] px-3.5 py-2.5 text-[10px] font-bold uppercase text-slate-400">
                Direct APK Download URL (https://...)
                <input
                  type="url"
                  value={apkUrl}
                  onChange={(e) => setApkUrl(e.target.value)}
                  placeholder="https://example.com/playzone-v1.0.0.apk"
                  className="mt-1 w-full bg-transparent font-mono text-xs font-semibold text-white outline-none placeholder:text-slate-600"
                />
              </label>

              <label className="rounded-2xl border border-white/10 bg-[#0B0E14] px-3.5 py-2.5 text-[10px] font-bold uppercase text-slate-400">
                App Version
                <input
                  type="text"
                  value={appVersion}
                  onChange={(e) => setAppVersion(e.target.value)}
                  placeholder="v1.0.0"
                  className="mt-1 w-full bg-transparent font-mono text-xs font-extrabold text-emerald-300 outline-none placeholder:text-slate-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-5 py-2.5 text-xs font-extrabold text-[#06120D] disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save APK Settings
              </button>
              {apkUrl && /^https?:\/\//i.test(apkUrl.trim()) && (
                <a
                  href={apkUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-bold text-slate-200 hover:border-white/30"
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
