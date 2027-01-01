import React, { useCallback, useEffect, useState } from 'react';
import { Gift, Loader2, RefreshCw, Save, CheckCircle2, Clock, Users } from 'lucide-react';
import { adminApi, formatMoney } from '../../api/client';
import { ListSkeleton } from '../Skeletons';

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
      onNotify('Saved referral rules', 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="cmd-card rounded-2xl p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-500/25 bg-blue-500/10 text-blue-400">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Referral Bonus Rules</h3>
              <p className="text-xs text-slate-400">
                Referrer-only reward after friend&apos;s 1st approved deposit and 1st bet.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadReferrals}
            className="btn-subtle inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Compact Stats */}
        <div className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-xl border border-white/[0.06] bg-[#0B0E14] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-slate-400">
              <Users className="h-3 w-3 text-blue-400" />
              Total
            </div>
            <div className="tabular-nums mt-1 text-lg font-extrabold text-white">
              {stats.totalReferrals}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#0B0E14] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-slate-400">
              <Clock className="h-3 w-3 text-amber-400" />
              Pending
            </div>
            <div className="tabular-nums mt-1 text-lg font-extrabold text-amber-400">
              {stats.pendingReferrals}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#0B0E14] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-slate-400">
              <CheckCircle2 className="h-3 w-3 text-emerald-400" />
              Completed
            </div>
            <div className="tabular-nums mt-1 text-lg font-extrabold text-emerald-400">
              {stats.completedReferrals}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#0B0E14] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-slate-400">
              <Gift className="h-3 w-3 text-[#FB7185]" />
              Paid
            </div>
            <div className="tabular-nums mt-1 text-lg font-extrabold text-emerald-400">
              ₹{formatMoney(stats.totalBonusPaid)}
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2.5 text-xs font-semibold text-white">
            <span>Program</span>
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

          <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2 text-[10px] font-semibold uppercase text-slate-400">
            Referrer Bonus (₹)
            <input
              type="number"
              min="0"
              step="1"
              value={bonusAmount}
              onChange={(e) => setBonusAmount(e.target.value)}
              className="tabular-nums mt-0.5 w-full bg-transparent text-sm font-bold text-emerald-400 outline-none"
            />
          </label>

          <label className="rounded-xl border border-white/[0.07] bg-[#0B0E14] px-3.5 py-2 text-[10px] font-semibold uppercase text-slate-400">
            Min 1st Deposit (₹)
            <input
              type="number"
              min="0"
              step="1"
              value={minDepositAmount}
              onChange={(e) => setMinDepositAmount(e.target.value)}
              className="tabular-nums mt-0.5 w-full bg-transparent text-sm font-bold text-white outline-none"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="btn-crimson inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Rules
          </button>
        </form>
      </section>

      {/* Referrals List */}
      <section className="cmd-card overflow-hidden rounded-2xl p-4 sm:p-5">
        <h3 className="mb-3 text-sm font-bold text-white">
          All Referrals <span className="tabular-nums text-slate-400">({referrals.length})</span>
        </h3>
        {loading && referrals.length === 0 ? (
          <ListSkeleton rows={3} />
        ) : referrals.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">No referrals recorded yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="bg-[#0B0E14]/70 text-[10px] font-bold uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">Referrer</th>
                  <th className="px-3 py-2.5">Referred User</th>
                  <th className="px-3 py-2.5 text-center">1st Deposit</th>
                  <th className="px-3 py-2.5 text-center">1st Bet</th>
                  <th className="px-3 py-2.5 text-right">Bonus</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {referrals.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-white">{r.referrer_username}</div>
                      <div className="font-mono text-[10px] text-[#FB7185]">{r.referrer_code}</div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-200">{r.referred_username}</td>
                    <td className="px-3 py-2.5 text-center">
                      {r.first_deposit_at ? (
                        <span className="font-bold text-emerald-400">✓</span>
                      ) : (
                        <span className="text-slate-500">Pending</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {r.first_bet_at ? (
                        <span className="font-bold text-emerald-400">✓</span>
                      ) : (
                        <span className="text-slate-500">Pending</span>
                      )}
                    </td>
                    <td className="tabular-nums px-3 py-2.5 text-right font-mono font-bold text-emerald-400">
                      ₹{formatMoney(r.bonus_amount)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          r.status === 'completed'
                            ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                            : 'border-amber-500/30 bg-amber-500/15 text-amber-400'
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
