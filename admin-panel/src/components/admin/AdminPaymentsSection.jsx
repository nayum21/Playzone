import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  QrCode,
  Upload,
  Save,
  Eye,
  X,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { adminApi, formatMoney } from '../../api/client';

function statusBadge(status) {
  if (status === 'approved' || status === 'paid') {
    return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35';
  }
  if (status === 'rejected') {
    return 'bg-rose-500/20 text-rose-300 border-rose-400/35';
  }
  return 'bg-amber-500/20 text-amber-300 border-amber-400/35';
}

export default function AdminPaymentsSection({ mode, onNotify }) {
  // mode: 'deposits' | 'withdrawals' | 'payment_settings'
  const [statusFilter, setStatusFilter] = useState('pending');
  const [deposits, setDeposits] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [previewImg, setPreviewImg] = useState('');

  // Settings form
  const [settings, setSettings] = useState({
    upi_id: '',
    upi_name: 'PlayZone Official',
    qr_image_url: '',
    min_deposit: 100,
    max_deposit: 50000,
    min_withdrawal: 100,
    max_withdrawal: 50000,
    instructions: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsErr, setSettingsErr] = useState('');

  const loadDeposits = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getDepositRequests({ status: statusFilter });
      setDeposits(res.deposits || []);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onNotify]);

  const loadWithdrawals = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getWithdrawalRequests({ status: statusFilter });
      setWithdrawals(res.withdrawals || []);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onNotify]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getPaymentSettings();
      if (res.settings) setSettings(res.settings);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (mode === 'deposits') loadDeposits();
    if (mode === 'withdrawals') loadWithdrawals();
    if (mode === 'payment_settings') loadSettings();
  }, [mode, loadDeposits, loadWithdrawals, loadSettings]);

  async function handleReviewDeposit(id, decision) {
    setReviewingId(id);
    try {
      await adminApi.reviewDepositRequest(id, { decision });
      onNotify(
        decision === 'approve'
          ? 'Deposit approved and wallet credited atomically.'
          : 'Deposit request rejected.',
        'success'
      );
      loadDeposits();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setReviewingId(null);
    }
  }

  async function handleReviewWithdrawal(id, decision) {
    setReviewingId(id);
    try {
      await adminApi.reviewWithdrawalRequest(id, { decision });
      onNotify(
        decision === 'paid'
          ? 'Withdrawal marked as PAID.'
          : 'Withdrawal rejected and held amount refunded atomically.',
        'success'
      );
      loadWithdrawals();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setReviewingId(null);
    }
  }

  function handleQrUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSettingsErr('Upload a PNG, JPG, or WEBP QR image.');
      return;
    }
    if (file.size > 1_200_000) {
      setSettingsErr('QR image must be under 1.2 MB.');
      return;
    }
    setSettingsErr('');
    const reader = new FileReader();
    reader.onload = () =>
      setSettings((prev) => ({ ...prev, qr_image_url: String(reader.result || '') }));
    reader.readAsDataURL(file);
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    setSettingsErr('');
    setSavingSettings(true);
    try {
      const res = await adminApi.updatePaymentSettings({
        ...settings,
        min_deposit: Number(settings.min_deposit),
        max_deposit: Number(settings.max_deposit),
        min_withdrawal: Number(settings.min_withdrawal),
        max_withdrawal: Number(settings.max_withdrawal),
      });
      if (res.settings) setSettings(res.settings);
      onNotify('Payment settings updated!', 'success');
    } catch (err) {
      setSettingsErr(err.message);
    } finally {
      setSavingSettings(false);
    }
  }

  if (mode === 'payment_settings') {
    return (
      <section className="glass-card animate-fade-in-up rounded-3xl border-emerald-500/25 p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <QrCode className="h-5 w-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-extrabold text-white">UPI &amp; QR Payment Settings</h2>
            <p className="text-xs text-slate-400">
              Shown directly to players inside Wallet → Deposit
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Platform UPI ID
              </label>
              <input
                type="text"
                value={settings.upi_id}
                onChange={(e) => setSettings((s) => ({ ...s, upi_id: e.target.value }))}
                className="w-full rounded-xl border border-white/15 bg-[#0B0E14] px-3.5 py-2.5 font-mono text-sm font-bold text-emerald-300 outline-none focus:border-emerald-400"
                placeholder="playzone@upi"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Display / Payee Name
              </label>
              <input
                type="text"
                value={settings.upi_name}
                onChange={(e) => setSettings((s) => ({ ...s, upi_name: e.target.value }))}
                className="w-full rounded-xl border border-white/15 bg-[#0B0E14] px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400"
                placeholder="PlayZone Official"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-300">
                QR Code Image URL (or upload image)
              </label>
              <input
                type="text"
                value={settings.qr_image_url}
                onChange={(e) => setSettings((s) => ({ ...s, qr_image_url: e.target.value }))}
                className="w-full rounded-xl border border-white/15 bg-[#0B0E14] px-3.5 py-2.5 font-mono text-xs text-white outline-none focus:border-emerald-400"
                placeholder="https://example.com/qr.png"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25">
                <Upload className="h-3.5 w-3.5" />
                Upload QR Image File
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleQrUpload}
                />
              </label>
            </div>

            <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-white p-2">
              {settings.qr_image_url ? (
                <img
                  src={settings.qr_image_url}
                  alt="QR Preview"
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="text-center text-[10px] font-semibold text-slate-500">
                  No QR Preview
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { key: 'min_deposit', label: 'Min Deposit' },
              { key: 'max_deposit', label: 'Max Deposit' },
              { key: 'min_withdrawal', label: 'Min Withdraw' },
              { key: 'max_withdrawal', label: 'Max Withdraw' },
            ].map((field) => (
              <div key={field.key}>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                  {field.label}
                </label>
                <input
                  type="number"
                  min="1"
                  value={settings[field.key]}
                  onChange={(e) => setSettings((s) => ({ ...s, [field.key]: e.target.value }))}
                  className="w-full rounded-xl border border-white/15 bg-[#0B0E14] px-3 py-2 font-mono text-xs text-white outline-none focus:border-emerald-400"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Deposit Instructions
            </label>
            <textarea
              rows={2}
              value={settings.instructions}
              onChange={(e) => setSettings((s) => ({ ...s, instructions: e.target.value }))}
              className="w-full rounded-xl border border-white/15 bg-[#0B0E14] px-3.5 py-2.5 text-xs text-white outline-none focus:border-emerald-400"
            />
          </div>

          {settingsErr && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{settingsErr}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-5 py-2.5 text-xs font-extrabold text-[#06120D] shadow-emerald-sm disabled:opacity-60"
          >
            {savingSettings ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Payment Settings
          </button>
        </form>
      </section>
    );
  }

  const isDeposits = mode === 'deposits';
  const rows = isDeposits ? deposits : withdrawals;
  const statusOptions = isDeposits
    ? ['pending', 'approved', 'rejected', 'all']
    : ['pending', 'paid', 'rejected', 'all'];

  return (
    <div className="animate-fade-in-up space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {statusOptions.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold capitalize transition ${
                statusFilter === st
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                  : 'border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={isDeposits ? loadDeposits : loadWithdrawals}
          className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-emerald-400/40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <section className="glass-card overflow-hidden rounded-3xl p-4 sm:p-5">
        <h3 className="mb-3 text-sm font-bold text-white">
          {isDeposits ? 'Manual Deposit Requests' : 'Manual Withdrawal Requests'} ({rows.length})
        </h3>

        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No {statusFilter === 'all' ? '' : statusFilter} requests found.
          </p>
        ) : isDeposits ? (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">User</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">UTR</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {deposits.map((d) => (
                  <tr key={d.id} className="hover:bg-white/[0.025]">
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-white">{d.username}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {d.phone || d.email}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-300">
                      {formatMoney(d.amount)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono text-[11px] font-semibold text-white">{d.utr}</div>
                      {d.note && <div className="text-[10px] text-slate-400">{d.note}</div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-400">
                      {new Date(d.created_at).toLocaleString([], {
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadge(
                          d.status
                        )}`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {d.screenshot_url && (
                          <button
                            type="button"
                            onClick={() => setPreviewImg(d.screenshot_url)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-[11px] font-semibold text-slate-200"
                          >
                            <Eye className="h-3 w-3" />
                            Proof
                          </button>
                        )}
                        {d.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={reviewingId === d.id}
                              onClick={() => handleReviewDeposit(d.id, 'approve')}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500 hover:text-[#06120D]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={reviewingId === d.id}
                              onClick={() => handleReviewDeposit(d.id, 'reject')}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500 hover:text-white"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">User</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">UPI / Bank Details</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {withdrawals.map((w) => (
                  <tr key={w.id} className="hover:bg-white/[0.025]">
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-white">{w.username}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {w.phone || w.email}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-300">
                      {formatMoney(w.amount)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="text-[10px] font-bold uppercase text-emerald-300">
                        {w.payout_method}
                      </div>
                      {w.payout_method === 'upi' ? (
                        <div className="font-mono text-[11px] text-white">{w.upi_id}</div>
                      ) : (
                        <div className="font-mono text-[11px] text-slate-200">
                          {w.account_holder} • {w.account_number} • {w.ifsc_code}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadge(
                          w.status
                        )}`}
                      >
                        {w.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {w.status === 'pending' && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={reviewingId === w.id}
                            onClick={() => handleReviewWithdrawal(w.id, 'paid')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500 hover:text-[#06120D]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Paid
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === w.id}
                            onClick={() => handleReviewWithdrawal(w.id, 'reject')}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500 hover:text-white"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject &amp; Refund
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {previewImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreviewImg('')}
        >
          <div className="relative max-h-[85vh] max-w-lg overflow-hidden rounded-2xl border border-white/20 bg-[#0B0E14] p-2">
            <button
              type="button"
              onClick={() => setPreviewImg('')}
              className="absolute right-3 top-3 rounded-lg bg-black/70 p-1.5 text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <img src={previewImg} alt="Payment proof" className="max-h-[80vh] rounded-xl object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
