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
  Clock,
  Copy,
} from 'lucide-react';
import { adminApi, formatMoney } from '../../api/client';
import ConfirmDialog from '../ConfirmDialog';
import { CardGridSkeleton } from '../Skeletons';

function statusBadge(status) {
  if (status === 'approved' || status === 'paid') {
    return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  }
  if (status === 'rejected') {
    return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
  }
  return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
}

export default function AdminPaymentsSection({ mode, onNotify }) {
  // mode: 'deposits' | 'withdrawals' | 'payment_settings'
  const [statusFilter, setStatusFilter] = useState('pending');
  const [deposits, setDeposits] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [previewImg, setPreviewImg] = useState('');
  const [confirmState, setConfirmState] = useState(null);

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

  async function executeReviewDeposit(id, decision) {
    setConfirmState(null);
    setReviewingId(id);
    try {
      await adminApi.reviewDepositRequest(id, { decision });
      onNotify(decision === 'approve' ? 'Approved' : 'Rejected', decision === 'approve' ? 'success' : 'warning');
      loadDeposits();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setReviewingId(null);
    }
  }

  async function executeReviewWithdrawal(id, decision) {
    setConfirmState(null);
    setReviewingId(id);
    try {
      await adminApi.reviewWithdrawalRequest(id, { decision });
      onNotify(
        decision === 'paid' ? 'Marked Paid' : 'Rejected & Refunded',
        decision === 'paid' ? 'success' : 'warning'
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
      onNotify('Saved payment settings', 'success');
    } catch (err) {
      setSettingsErr(err.message);
    } finally {
      setSavingSettings(false);
    }
  }

  function copyText(value, label) {
    if (!value) return;
    navigator.clipboard?.writeText(String(value)).then(() => {
      onNotify(`Copied ${label}`, 'info');
    });
  }

  if (mode === 'payment_settings') {
    return (
      <section className="cmd-card animate-fade-in-up rounded-2xl p-4 sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">UPI &amp; QR Payment Settings</h2>
            <p className="text-xs text-slate-400">Shown directly to players inside Wallet → Deposit.</p>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Platform UPI ID
              </label>
              <input
                type="text"
                value={settings.upi_id}
                onChange={(e) => setSettings((s) => ({ ...s, upi_id: e.target.value }))}
                className="w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3.5 py-2.5 font-mono text-sm font-semibold text-emerald-400 outline-none focus:border-emerald-500/60"
                placeholder="playzone@upi"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Display / Payee Name
              </label>
              <input
                type="text"
                value={settings.upi_name}
                onChange={(e) => setSettings((s) => ({ ...s, upi_name: e.target.value }))}
                className="w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500/60"
                placeholder="PlayZone Official"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-300">
                QR Code Image URL (or upload)
              </label>
              <input
                type="text"
                value={settings.qr_image_url}
                onChange={(e) => setSettings((s) => ({ ...s, qr_image_url: e.target.value }))}
                className="w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3.5 py-2.5 font-mono text-xs text-white outline-none focus:border-emerald-500/60"
                placeholder="https://example.com/qr.png"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20">
                <Upload className="h-3.5 w-3.5" />
                Upload QR Image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleQrUpload}
                />
              </label>
            </div>

            <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white p-2">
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
              { key: 'min_deposit', label: 'Min Deposit (₹)' },
              { key: 'max_deposit', label: 'Max Deposit (₹)' },
              { key: 'min_withdrawal', label: 'Min Withdraw (₹)' },
              { key: 'max_withdrawal', label: 'Max Withdraw (₹)' },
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
                  className="tabular-nums w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-emerald-500/60"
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
              className="w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3.5 py-2.5 text-xs text-white outline-none focus:border-emerald-500/60"
            />
          </div>

          {settingsErr && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{settingsErr}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-[#05150E] transition hover:bg-emerald-400 disabled:opacity-60"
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
    ? [
        { id: 'pending', label: 'Pending' },
        { id: 'approved', label: 'Approved' },
        { id: 'rejected', label: 'Rejected' },
        { id: 'all', label: 'All' },
      ]
    : [
        { id: 'pending', label: 'Pending' },
        { id: 'paid', label: 'Approved / Paid' },
        { id: 'rejected', label: 'Rejected' },
        { id: 'all', label: 'All' },
      ];

  return (
    <div className="animate-fade-in-up space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          {statusOptions.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                statusFilter === st.id
                  ? 'bg-[#E11D48] text-white'
                  : 'border border-white/[0.06] bg-[#121721] text-slate-400 hover:text-white'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={isDeposits ? loadDeposits : loadWithdrawals}
          className="btn-subtle inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Card-Style Rows */}
      {loading && rows.length === 0 ? (
        <CardGridSkeleton cards={6} />
      ) : rows.length === 0 ? (
        <div className="cmd-card rounded-2xl p-10 text-center text-xs text-slate-400">
          No {statusFilter === 'all' ? '' : statusFilter}{' '}
          {isDeposits ? 'deposit' : 'withdrawal'} requests found.
        </div>
      ) : isDeposits ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {deposits.map((d) => (
            <article key={d.id} className="cmd-card flex flex-col justify-between gap-3 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="truncate text-sm font-bold text-white">{d.username}</h4>
                  <p className="truncate font-mono text-[11px] text-slate-400">
                    {d.phone || d.email}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadge(
                    d.status
                  )}`}
                >
                  {d.status}
                </span>
              </div>

              <div className="rounded-xl border border-white/[0.05] bg-[#0B0E14] p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase text-slate-500">Amount</span>
                  <span className="tabular-nums text-lg font-extrabold text-emerald-400">
                    ₹{formatMoney(d.amount)}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.05] pt-2">
                  <span className="text-[10px] font-semibold uppercase text-slate-500">UTR</span>
                  <button
                    type="button"
                    onClick={() => copyText(d.utr, 'UTR')}
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-white hover:text-emerald-300"
                  >
                    <span className="max-w-[160px] truncate">{d.utr}</span>
                    <Copy className="h-3 w-3 text-slate-400" />
                  </button>
                </div>
                <div className="mt-1.5 flex items-center gap-1 font-mono text-[10px] text-slate-500">
                  <Clock className="h-3 w-3" />
                  {new Date(d.created_at).toLocaleString([], {
                    month: 'short',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
                {d.note && <p className="mt-1.5 text-[11px] text-slate-400">{d.note}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {d.screenshot_url && (
                  <button
                    type="button"
                    onClick={() => setPreviewImg(d.screenshot_url)}
                    className="btn-subtle inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-[11px] font-semibold"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Proof
                  </button>
                )}
                {d.status === 'pending' && (
                  <>
                    <button
                      type="button"
                      disabled={reviewingId === d.id}
                      onClick={() =>
                        setConfirmState({
                          title: `Approve Deposit ₹${formatMoney(d.amount)}?`,
                          message: `Credits ₹${formatMoney(d.amount)} to ${d.username}'s wallet atomically.`,
                          confirmLabel: 'Approve',
                          variant: 'success',
                          onConfirm: () => executeReviewDeposit(d.id, 'approve'),
                        })
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-[11px] font-bold text-[#05150E] transition hover:bg-emerald-400 active:scale-95 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={reviewingId === d.id}
                      onClick={() =>
                        setConfirmState({
                          title: `Reject Deposit ₹${formatMoney(d.amount)}?`,
                          message: `Marks ${d.username}'s deposit request as rejected.`,
                          confirmLabel: 'Reject',
                          variant: 'danger',
                          onConfirm: () => executeReviewDeposit(d.id, 'reject'),
                        })
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-[11px] font-bold text-rose-300 transition hover:bg-rose-500 hover:text-white active:scale-95 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {withdrawals.map((w) => (
            <article key={w.id} className="cmd-card flex flex-col justify-between gap-3 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="truncate text-sm font-bold text-white">{w.username}</h4>
                  <p className="truncate font-mono text-[11px] text-slate-400">
                    {w.phone || w.email}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadge(
                    w.status
                  )}`}
                >
                  {w.status}
                </span>
              </div>

              <div className="rounded-xl border border-white/[0.05] bg-[#0B0E14] p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase text-slate-500">
                    Payout ({w.payout_method})
                  </span>
                  <span className="tabular-nums text-lg font-extrabold text-amber-400">
                    ₹{formatMoney(w.amount)}
                  </span>
                </div>
                <div className="mt-2 border-t border-white/[0.05] pt-2">
                  {w.payout_method === 'upi' ? (
                    <button
                      type="button"
                      onClick={() => copyText(w.upi_id, 'UPI ID')}
                      className="flex w-full items-center justify-between font-mono text-[11px] font-semibold text-white hover:text-emerald-300"
                    >
                      <span className="truncate">{w.upi_id}</span>
                      <Copy className="h-3 w-3 shrink-0 text-slate-400" />
                    </button>
                  ) : (
                    <div className="space-y-0.5 font-mono text-[11px] text-slate-200">
                      <div>{w.account_holder}</div>
                      <div className="text-slate-400">
                        {w.account_number} • {w.ifsc_code}
                      </div>
                    </div>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-1 font-mono text-[10px] text-slate-500">
                  <Clock className="h-3 w-3" />
                  {new Date(w.created_at).toLocaleString([], {
                    month: 'short',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>

              {w.status === 'pending' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={reviewingId === w.id}
                    onClick={() =>
                      setConfirmState({
                        title: `Mark Paid ₹${formatMoney(w.amount)}?`,
                        message: `Confirm you have transferred ₹${formatMoney(w.amount)} to ${w.username}.`,
                        confirmLabel: 'Approve / Paid',
                        variant: 'success',
                        onConfirm: () => executeReviewWithdrawal(w.id, 'paid'),
                      })
                    }
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-[11px] font-bold text-[#05150E] transition hover:bg-emerald-400 active:scale-95 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={reviewingId === w.id}
                    onClick={() =>
                      setConfirmState({
                        title: `Reject & Refund ₹${formatMoney(w.amount)}?`,
                        message: `Rejects the withdrawal and refunds ₹${formatMoney(w.amount)} back to ${w.username}'s wallet.`,
                        confirmLabel: 'Reject & Refund',
                        variant: 'danger',
                        onConfirm: () => executeReviewWithdrawal(w.id, 'reject'),
                      })
                    }
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-[11px] font-bold text-rose-300 transition hover:bg-rose-500 hover:text-white active:scale-95 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {previewImg && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreviewImg('')}
        >
          <div
            className="modal-bounce-in relative max-h-[85vh] max-w-lg overflow-hidden rounded-2xl border border-white/15 bg-[#121721] p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewImg('')}
              className="absolute right-3 top-3 rounded-lg bg-black/70 p-1.5 text-white hover:bg-black"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewImg}
              alt="Payment proof"
              className="max-h-[80vh] rounded-xl object-contain"
            />
          </div>
        </div>
      )}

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
