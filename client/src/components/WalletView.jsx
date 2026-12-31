import React, { useCallback, useEffect, useState } from 'react';
import {
  Wallet,
  Plus,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  Gift,
  Coins,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { formatMoney, walletApi } from '../api/client';
import AnimatedBalance from './AnimatedBalance';
import DepositWithdrawPanel from './wallet/DepositWithdrawPanel';

const TYPE_FILTERS = [
  { id: '', label: 'All' },
  { id: 'bet', label: 'Bets' },
  { id: 'win', label: 'Wins' },
  { id: 'bonus', label: 'Bonus' },
  { id: 'deposit', label: 'Deposits' },
  { id: 'withdrawal', label: 'Withdrawals' },
];

const TOPUP_PRESETS = [500, 1000, 5000];

export default function WalletView({
  balance,
  showDemoTopup,
  addingFunds,
  onDemoTopup,
  onBalanceSync,
  onNotify,
}) {
  const [walletTab, setWalletTab] = useState('deposit'); // 'deposit' | 'withdraw' | 'transactions'
  const [filterType, setFilterType] = useState('');
  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, hasMore: false, offset: 0 });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const loadLedger = useCallback(
    async ({ reset = true, nextType = filterType } = {}) => {
      const offset = reset ? 0 : pagination.offset + 20;
      if (reset) setLoading(true);
      else setLoadingMore(true);
      setError('');

      try {
        const params = { limit: 20, offset };
        if (nextType) params.type = nextType;
        const [balRes, txRes] = await Promise.all([
          reset ? walletApi.getBalance() : Promise.resolve(null),
          walletApi.getTransactions(params),
        ]);
        if (balRes && typeof balRes.balance === 'number') {
          onBalanceSync(balRes.balance);
        }
        setTransactions((prev) =>
          reset ? txRes.transactions : [...prev, ...txRes.transactions]
        );
        setPagination({
          total: txRes.pagination.total,
          hasMore: txRes.pagination.hasMore,
          offset,
        });
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [filterType, onBalanceSync, pagination.offset]
  );

  useEffect(() => {
    loadLedger({ reset: true, nextType: filterType });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterType]);

  return (
    <div className="animate-fade-in-up space-y-4">
      {/* Main Balance Glass Card */}
      <section className="glass-card relative overflow-hidden rounded-3xl border-[#FF2E4D]/35 p-5 shadow-crimson-sm sm:p-6">
        <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#FF2E4D]/22 blur-3xl" />

        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300">
            <Wallet className="h-3.5 w-3.5" />
            Wallet Ledger
          </div>
          <button
            type="button"
            onClick={() => loadLedger({ reset: true, nextType: filterType })}
            className="inline-flex items-center gap-1 rounded-xl border border-[#2A161A] bg-[#0A0708]/70 px-2.5 py-1.5 text-[11px] font-semibold text-[#94A3B8] transition hover:border-[#FF2E4D]/50 hover:text-white active:scale-95"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="mt-4">
          <div className="text-xs font-medium text-[#94A3B8]">Available Balance</div>
          <div className="mt-1 font-mono text-3xl font-extrabold tracking-tight text-emerald-400 sm:text-4xl">
            <AnimatedBalance value={balance} prefix="₹" />
          </div>
        </div>

        {showDemoTopup && (
          <div className="mt-5 border-t border-white/[0.07] pt-4">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Dev / Testing Credit (Disabled in Production)
            </div>
            <div className="grid grid-cols-3 gap-2">
              {TOPUP_PRESETS.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  disabled={addingFunds}
                  onClick={async () => {
                    await onDemoTopup(amount);
                    loadLedger({ reset: true, nextType: filterType });
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-400/30 bg-emerald-500/15 py-2 font-mono text-xs font-bold text-emerald-200 transition hover:bg-emerald-500 hover:text-[#06120D] active:scale-95 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5 stroke-[3]" />
                  {amount.toLocaleString()}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Deposit / Withdraw / Transactions Switcher */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#2A161A] bg-[#150F11] p-1">
        {[
          { id: 'deposit', label: 'Deposit' },
          { id: 'withdraw', label: 'Withdraw' },
          { id: 'transactions', label: 'Transactions' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setWalletTab(t.id)}
            className={`rounded-xl py-2.5 text-xs font-bold transition active:scale-95 ${
              walletTab === t.id
                ? 'bg-gradient-to-r from-[#FF2E4D] to-[#F97316] text-white shadow-crimson-sm'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {walletTab === 'deposit' && (
        <DepositWithdrawPanel
          mode="deposit"
          balance={balance}
          onBalanceSync={onBalanceSync}
          onNotify={onNotify}
        />
      )}

      {walletTab === 'withdraw' && (
        <DepositWithdrawPanel
          mode="withdraw"
          balance={balance}
          onBalanceSync={onBalanceSync}
          onNotify={onNotify}
        />
      )}

      {walletTab === 'transactions' && (
        <>
          {/* Filter Pills */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        {TYPE_FILTERS.map((f) => (
          <button
            key={f.id || 'all'}
            type="button"
            onClick={() => setFilterType(f.id)}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              filterType === f.id
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                : 'border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Ledger History */}
      <section className="glass-card rounded-3xl p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Transaction History</h3>
          <span className="font-mono text-[11px] text-slate-400">
            {pagination.total} entries
          </span>
        </div>

        {error && (
          <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-10 text-xs text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
            Loading ledger...
          </div>
        ) : transactions.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/10 p-5 text-xs text-slate-400">
            <Coins className="h-4 w-4 text-slate-500" />
            No ledger transactions found for this filter.
          </div>
        ) : (
          <div className="space-y-2.5">
            {transactions.map((tx) => {
              const isCredit = Number(tx.amount) >= 0;
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        tx.type === 'bonus' || tx.type === 'refund'
                          ? 'bg-sky-500/15 text-sky-300'
                          : isCredit
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {tx.type === 'bonus' ? (
                        <Gift className="h-4 w-4" />
                      ) : isCredit ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-bold capitalize text-white">
                          {tx.type}
                        </span>
                        <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-300">
                          {tx.status}
                        </span>
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-500">
                        Ref: {tx.reference_id || tx.id}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <div
                      className={`font-mono text-xs font-bold ${
                        isCredit ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {isCredit ? '+' : ''}
                      {formatMoney(tx.amount)}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      Bal: {formatMoney(tx.balance_after)}
                    </div>
                  </div>
                </div>
              );
            })}

            {pagination.hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => loadLedger({ reset: false, nextType: filterType })}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-bold text-slate-200 transition hover:border-emerald-400/35 hover:text-white disabled:opacity-50"
              >
                {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Load more entries
              </button>
            )}
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
}
