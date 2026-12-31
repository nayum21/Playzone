import React, { useCallback, useEffect, useState } from 'react';
import {
  QrCode,
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Check,
  Upload,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Landmark,
  Smartphone,
  X,
} from 'lucide-react';
import { formatMoney, paymentsApi } from '../../api/client';

function statusBadge(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'approved' || s === 'paid' || s === 'completed') {
    return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35';
  }
  if (s === 'rejected' || s === 'failed' || s === 'reversed') {
    return 'bg-rose-500/20 text-rose-300 border-rose-400/35';
  }
  return 'bg-amber-500/20 text-amber-300 border-amber-400/35';
}

export default function DepositWithdrawPanel({
  mode, // 'deposit' | 'withdraw'
  balance,
  onBalanceSync,
  onNotify,
}) {
  const [settings, setSettings] = useState(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Deposit state
  const [depAmount, setDepAmount] = useState('500');
  const [utr, setUtr] = useState('');
  const [depNote, setDepNote] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [depSubmitting, setDepSubmitting] = useState(false);
  const [depError, setDepError] = useState('');
  const [deposits, setDeposits] = useState([]);
  const [loadingDep, setLoadingDep] = useState(false);

  // Withdraw state
  const [wdAmount, setWdAmount] = useState('500');
  const [payoutMethod, setPayoutMethod] = useState('upi');
  const [userUpiId, setUserUpiId] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [wdSubmitting, setWdSubmitting] = useState(false);
  const [wdError, setWdError] = useState('');
  const [withdrawals, setWithdrawals] = useState([]);
  const [loadingWd, setLoadingWd] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const res = await paymentsApi.getSettings();
      setSettings(res.settings);
    } catch {
      // ignore if tables not yet migrated
    }
  }, []);

  const loadDeposits = useCallback(async () => {
    setLoadingDep(true);
    try {
      const res = await paymentsApi.getDeposits();
      setDeposits(res.deposits || []);
    } catch {
      // ignore
    } finally {
      setLoadingDep(false);
    }
  }, []);

  const loadWithdrawals = useCallback(async () => {
    setLoadingWd(true);
    try {
      const res = await paymentsApi.getWithdrawals();
      setWithdrawals(res.withdrawals || []);
    } catch {
      // ignore
    } finally {
      setLoadingWd(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
    if (mode === 'deposit') loadDeposits();
    if (mode === 'withdraw') loadWithdrawals();
  }, [mode, loadSettings, loadDeposits, loadWithdrawals]);

  async function handleCopyUpi() {
    if (!settings?.upi_id) return;
    try {
      await navigator.clipboard.writeText(settings.upi_id);
      setCopiedUpi(true);
      onNotify?.('UPI ID copied!', 'success');
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      onNotify?.('Could not copy UPI ID.', 'error');
    }
  }

  function handleScreenshotFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setDepError('Please select a PNG, JPG, or WEBP image.');
      return;
    }
    if (file.size > 1_200_000) {
      setDepError('Screenshot must be under 1.2 MB.');
      return;
    }
    setDepError('');
    const reader = new FileReader();
    reader.onload = () => setScreenshotUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  async function handleDepositSubmit(e) {
    e.preventDefault();
    setDepError('');
    const cleanUtr = utr.replace(/\s+/g, '');
    if (!/^[0-9]{12}$/.test(cleanUtr)) {
      setDepError('Enter a valid 12-digit numeric UTR / Reference number.');
      return;
    }

    setDepSubmitting(true);
    try {
      const res = await paymentsApi.submitDeposit({
        amount: Number(depAmount),
        utr: cleanUtr,
        note: depNote.trim() || null,
        screenshotUrl: screenshotUrl || null,
      });
      setUtr('');
      setDepNote('');
      setScreenshotUrl('');
      onNotify?.(res.message || 'Deposit request submitted!', 'success');
      loadDeposits();
    } catch (err) {
      setDepError(err.message);
    } finally {
      setDepSubmitting(false);
    }
  }

  async function handleWithdrawSubmit(e) {
    e.preventDefault();
    setWdError('');
    const amount = Number(wdAmount);
    if (!amount || amount <= 0) {
      setWdError('Enter a valid withdrawal amount.');
      return;
    }
    if (amount > balance) {
      setWdError('Insufficient wallet balance.');
      return;
    }

    setWdSubmitting(true);
    try {
      const payload =
        payoutMethod === 'upi'
          ? { amount, payoutMethod: 'upi', upiId: userUpiId.trim() }
          : {
              amount,
              payoutMethod: 'bank',
              accountHolder: accountHolder.trim(),
              accountNumber: accountNumber.trim(),
              ifscCode: ifscCode.trim().toUpperCase(),
            };
      const res = await paymentsApi.submitWithdrawal(payload);
      if (typeof res.balance === 'number') onBalanceSync?.(res.balance);
      setWdAmount('500');
      onNotify?.(res.message || 'Withdrawal request submitted!', 'success');
      loadWithdrawals();
    } catch (err) {
      setWdError(err.message);
    } finally {
      setWdSubmitting(false);
    }
  }

  if (mode === 'deposit') {
    return (
      <div className="space-y-4">
        {/* Platform UPI & QR Box */}
        <section className="glass-card stagger-card rounded-3xl border-[#FF2E4D]/35 p-5 shadow-crimson-sm">
          <div className="mb-3 flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[#FF2E4D]" />
            <h3 className="text-sm font-bold text-[#F8FAFC]">Pay via UPI / QR Code</h3>
          </div>

          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <div className="modal-bounce-in flex h-40 w-40 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#FF2E4D]/55 bg-white p-2 shadow-crimson">
              {settings?.qr_image_url ? (
                <img
                  src={settings.qr_image_url}
                  alt="PlayZone UPI QR"
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-center text-[10px] font-semibold text-slate-600">
                  <QrCode className="mb-1 h-10 w-10 text-slate-400" />
                  Admin can set QR image in /admin
                </div>
              )}
            </div>

            <div className="w-full space-y-2.5">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  UPI ID ({settings?.upi_name || 'PlayZone'})
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-[#0B0E14]/90 px-3 py-2.5">
                  <span className="truncate font-mono text-sm font-bold text-emerald-300">
                    {settings?.upi_id || 'playzone@upi'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500 hover:text-[#06120D]"
                  >
                    {copiedUpi ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedUpi ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-400">
                {settings?.instructions ||
                  'Pay using any UPI app (GPay, PhonePe, Paytm), then enter your 12-digit UTR number below.'}
              </p>

              <div className="text-[11px] font-mono text-slate-400">
                Limits: <span className="text-white">{formatMoney(settings?.min_deposit ?? 100)}</span>{' '}
                – <span className="text-white">{formatMoney(settings?.max_deposit ?? 50000)}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Deposit Form */}
        <section className="glass-card rounded-3xl p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <ArrowDownLeft className="h-4 w-4 text-emerald-400" />
            Submit Deposit Request
          </h3>

          <form onSubmit={handleDepositSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Deposit Amount
                </label>
                <input
                  type="number"
                  min={settings?.min_deposit ?? 100}
                  step="any"
                  value={depAmount}
                  onChange={(e) => setDepAmount(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 font-mono text-sm font-bold text-white outline-none focus:border-emerald-400/60"
                  placeholder="500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  12-Digit UTR / Reference Number
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  value={utr}
                  onChange={(e) => setUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 font-mono text-sm font-bold tracking-wider text-white outline-none focus:border-emerald-400/60"
                  placeholder="412345678901"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Note <span className="text-slate-500">(optional)</span>
              </label>
              <input
                type="text"
                value={depNote}
                onChange={(e) => setDepNote(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2 text-xs text-white outline-none focus:border-emerald-400/60"
                placeholder="e.g. Paid via PhonePe"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Payment Screenshot <span className="text-slate-500">(optional, max 1.2 MB)</span>
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-400/40">
                  <Upload className="h-3.5 w-3.5 text-emerald-400" />
                  Upload Screenshot
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleScreenshotFile}
                  />
                </label>
                {screenshotUrl && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-200">
                    <span>Image attached</span>
                    <button
                      type="button"
                      onClick={() => setScreenshotUrl('')}
                      className="text-slate-300 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {depError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{depError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={depSubmitting}
              className="btn-crimson cta-pulse-ring inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-extrabold disabled:opacity-60"
            >
              {depSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Submit Deposit Request
            </button>
          </form>
        </section>

        {/* Deposit History */}
        <section className="glass-card rounded-3xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Deposit History</h3>
            <span className="font-mono text-[11px] text-slate-400">{deposits.length} requests</span>
          </div>

          {loadingDep ? (
            <div className="flex justify-center py-6">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            </div>
          ) : deposits.length === 0 ? (
            <p className="py-5 text-center text-xs text-slate-500">No deposit requests yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
              <table className="w-full min-w-[460px] text-left text-xs">
                <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">UTR</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                    <th className="px-3 py-2.5 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {deposits.map((d) => (
                    <tr key={d.id} className="hover:bg-white/[0.025]">
                      <td className="px-3 py-2.5 font-mono text-[11px] text-white">{d.utr}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-300">
                        {formatMoney(d.amount)}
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
                      <td className="px-3 py-2.5 text-right font-mono text-[11px] text-slate-400">
                        {new Date(d.created_at).toLocaleString([], {
                          month: 'short',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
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

  // Withdraw mode
  return (
    <div className="space-y-4">
      <section className="glass-card rounded-3xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <ArrowUpRight className="h-4 w-4 text-amber-400" />
            Request Withdrawal
          </h3>
          <span className="font-mono text-xs text-slate-400">
            Avail: <span className="font-bold text-emerald-300">{formatMoney(balance)}</span>
          </span>
        </div>

        <form onSubmit={handleWithdrawSubmit} className="space-y-3.5">
          {/* Method Toggle */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPayoutMethod('upi')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                payoutMethod === 'upi'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                  : 'border border-white/10 bg-white/[0.04] text-slate-400'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              UPI ID
            </button>
            <button
              type="button"
              onClick={() => setPayoutMethod('bank')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                payoutMethod === 'bank'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                  : 'border border-white/10 bg-white/[0.04] text-slate-400'
              }`}
            >
              <Landmark className="h-3.5 w-3.5" />
              Bank Account
            </button>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label className="font-semibold text-slate-300">Withdrawal Amount</label>
              <button
                type="button"
                onClick={() => setWdAmount(String(balance))}
                className="font-bold text-emerald-300 hover:underline"
              >
                Use Max
              </button>
            </div>
            <input
              type="number"
              min={settings?.min_withdrawal ?? 100}
              step="any"
              value={wdAmount}
              onChange={(e) => setWdAmount(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 font-mono text-sm font-bold text-white outline-none focus:border-emerald-400/60"
              placeholder="500"
            />
          </div>

          {payoutMethod === 'upi' ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">Your UPI ID</label>
              <input
                type="text"
                value={userUpiId}
                onChange={(e) => setUserUpiId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-emerald-400/60"
                placeholder="yourname@okaxis"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Account Holder Name
                </label>
                <input
                  type="text"
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400/60"
                  placeholder="Full Name"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Account Number
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))}
                    className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-emerald-400/60"
                    placeholder="123456789012"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    maxLength={11}
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                    className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 font-mono text-sm uppercase text-white outline-none focus:border-emerald-400/60"
                    placeholder="HDFC0001234"
                  />
                </div>
              </div>
            </div>
          )}

          {wdError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{wdError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={wdSubmitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-emerald-400 py-3 text-sm font-extrabold text-[#06120D] disabled:opacity-60"
          >
            {wdSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUpRight className="h-4 w-4" />
            )}
            Request Withdrawal (Amount Held Atomically)
          </button>
        </form>
      </section>

      {/* Withdrawal History */}
      <section className="glass-card rounded-3xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Withdrawal History</h3>
          <span className="font-mono text-[11px] text-slate-400">{withdrawals.length} requests</span>
        </div>

        {loadingWd ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          </div>
        ) : withdrawals.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">No withdrawal requests yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">Method / Details</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {withdrawals.map((w) => (
                  <tr key={w.id} className="hover:bg-white/[0.025]">
                    <td className="px-3 py-2.5">
                      <div className="font-bold uppercase text-white">{w.payout_method}</div>
                      <div className="font-mono text-[10px] text-slate-400">
                        {w.payout_method === 'upi'
                          ? w.upi_id
                          : `${w.account_number} (${w.ifsc_code})`}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-300">
                      {formatMoney(w.amount)}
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
                    <td className="px-3 py-2.5 text-right font-mono text-[11px] text-slate-400">
                      {new Date(w.created_at).toLocaleString([], {
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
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
