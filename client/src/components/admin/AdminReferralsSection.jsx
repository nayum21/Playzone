import React, { useCallback, useEffect, useState } from 'react';
import { Gift, Loader2, RefreshCw, Save, CheckCircle2, Clock, Users } from 'lucide-react';
import { adminApi, formatMoney } from '../../api/client';

export default function AdminReferralsSection({ onNotify }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [bonusAmount, setBonusAmount] = useState('20');
  const [minDepositAmount, setMinDepositAmount] = useState('100');
  const [stats, setStats] = useState({
    totalReferrals: 0,
    completedReferrals: 0,
    pendingReferrals: 0,
    totalBonusPaid: 0,
  });
  const [referrals, setReferrals] = useState([]);

  const loadReferrals = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getReferrals();
      if (res.settings) {
        setEnabled(Boolean(res.settings.enabled));
        setBonusAmount(String(res.settings.bonusAmount ?? 20));
        setMinDepositAmount(String(res.settings.minDepositAmount ?? 100));
      }
      if (res.stats) setStats(res.stats);
      setReferrals(res.referrals || []);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadReferrals();
  }, [loadReferrals]);

  async function handleSaveSettings(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await adminApi.updateReferralSettings({
        enabled,
        bonusAmount: Number(bonusAmount),
        minDepositAmount: Number(minDepositAmount),
      });
      if (res.settings) {
        setEnabled(Boolean(res.settings.enabled));
        setBonusAmount(String(res.settings.bonusAmount));
        setMinDepositAmount(String(res.settings.minDepositAmount));
      }
      onNotify('Referral reward settings saved.', 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-fade-in-up space-y-5">
      {/* Stats Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#94A3B8]">
            <Users className="h-3.5 w-3.5 text-[#FF2E4D]" />
            Total Referrals
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-white">
            {stats.totalReferrals}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#94A3B8]">
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            Pending
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-amber-300">
            {stats.pendingReferrals}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#94A3B8]">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            Completed
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-300">
            {stats.completedReferrals}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#94A3B8]">
            <Gift className="h-3.5 w-3.5 text-[#F97316]" />
            Total Bonus Paid
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-400">
            ₹{formatMoney(stats.totalBonusPaid)}
          </div>
        </div>
      </div>

      {/* Admin Settings */}
      <section className="glass-card rounded-3xl border-[#FF2E4D]/30 p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white">Referral Bonus Settings</h3>
            <p className="text-[11px] text-[#94A3B8]">
              Strict Rule: ONLY the referrer is credited, after friend completes 1st approved deposit AND 1st bet.
            </p>
          </div>
          <button
            type="button"
            onClick={loadReferrals}
            className="inline-flex items-center gap-1 rounded-xl border border-[#2A161A] bg-[#0A0708]/70 px-3 py-1.5 text-xs font-bold text-[#94A3B8] hover:border-[#FF2E4D]/45 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#2A161A] bg-[#0A0708]/80 px-3.5 py-2.5 text-xs font-bold text-white">
            <span>Program Enabled</span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#FF2E4D]"
            />
          </label>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#94A3B8]">
              Referrer Bonus (₹)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={bonusAmount}
              onChange={(e) => setBonusAmount(e.target.value)}
              className="w-full rounded-xl border border-[#2A161A] bg-[#0A0708] px-3 py-2 font-mono text-sm font-bold text-emerald-300 outline-none focus:border-[#FF2E4D]/60"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#94A3B8]">
              Min First Deposit (₹)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={minDepositAmount}
              onChange={(e) => setMinDepositAmount(e.target.value)}
              className="w-full rounded-xl border border-[#2A161A] bg-[#0A0708] px-3 py-2 font-mono text-sm font-bold text-white outline-none focus:border-[#FF2E4D]/60"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="btn-crimson inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Settings
            </button>
          </div>
        </form>
      </section>

      {/* Referral Audit Table */}
      <section className="glass-card overflow-hidden rounded-3xl p-5">
        <h3 className="mb-3 text-sm font-bold text-white">All Referrals ({referrals.length})</h3>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-[#FF2E4D]" />
          </div>
        ) : referrals.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#94A3B8]">No referrals yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#2A161A]">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-[#94A3B8]">
                <tr>
                  <th className="px-3 py-2.5">Referrer</th>
                  <th className="px-3 py-2.5">Referred User</th>
                  <th className="px-3 py-2.5 text-center">1st Deposit</th>
                  <th className="px-3 py-2.5 text-center">1st Bet</th>
                  <th className="px-3 py-2.5 text-right">Bonus</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A161A]">
                {referrals.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.025]">
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-white">{r.referrer_username}</div>
                      <div className="font-mono text-[10px] text-[#FF2E4D]">{r.referrer_code}</div>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-200">
                      {r.referred_username}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {r.first_deposit_at ? (
                        <span className="text-emerald-400">✓</span>
                      ) : (
                        <span className="text-[#94A3B8]">Pending</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {r.first_bet_at ? (
                        <span className="text-emerald-400">✓</span>
                      ) : (
                        <span className="text-[#94A3B8]">Pending</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-300">
                      ₹{formatMoney(r.bonus_amount)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          r.status === 'completed'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
