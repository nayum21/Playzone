import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutDashboard,
  SlidersHorizontal,
  Users,
  Receipt,
  History,
  ArrowLeft,
  RefreshCw,
  Pause,
  Play,
  ShieldAlert,
  Search,
  CheckCircle2,
  XCircle,
  Ban,
  Unlock,
  Wallet,
  Loader2,
  TrendingUp,
  TrendingDown,
  X,
  Shuffle,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
  QrCode,
  Gift,
} from 'lucide-react';
import { adminApi, formatMoney } from '../../api/client';
import { GAMES } from '../../data/games';
import AdminPaymentsSection from './AdminPaymentsSection';
import AdminReferralsSection from './AdminReferralsSection';
import AdminTimersSection from './AdminTimersSection';
import AdminGameControlSection from './AdminGameControlSection';
import AdminBonusesSettingsSection from './AdminBonusesSettingsSection';
import AdminAuditLogsSection from './AdminAuditLogsSection';

const ADMIN_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'games', label: 'Game Control (24)', icon: SlidersHorizontal },
  { id: 'users', label: 'Users & Wallets', icon: Users },
  { id: 'deposits', label: 'Deposits & Withdrawals', icon: ArrowDownLeft },
  { id: 'bonuses', label: 'Bonuses & Settings', icon: Gift },
  { id: 'audit', label: 'Audit Logs', icon: History },
  { id: 'timers', label: 'Live Timers', icon: Clock },
  { id: 'withdrawals', label: 'Withdrawals', icon: ArrowUpRight },
  { id: 'payment_settings', label: 'UPI / QR Settings', icon: QrCode },
  { id: 'transactions', label: 'Transactions', icon: Receipt },
  { id: 'bets', label: 'Bet Logs', icon: History },
];

const PRIMARY_SIDEBAR_TABS = ADMIN_TABS.slice(0, 6);
const EXTRA_SIDEBAR_TABS = ADMIN_TABS.slice(6);

export default function AdminPanelView({
  socketRef,
  currentUserId,
  onBalanceSync,
  onExitAdmin,
  onNotify,
}) {
  const [tab, setTab] = useState('overview');

  // Overview
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  // Game Control
  const [colourAdmin, setColourAdmin] = useState(null);
  const [gameSettings, setGameSettings] = useState([]);
  const [scaleDrafts, setScaleDrafts] = useState({});
  const [bulkScalePct, setBulkScalePct] = useState('100');
  const [roundDurationInput, setRoundDurationInput] = useState('60');
  const [auditRounds, setAuditRounds] = useState([]);
  const [gameBusy, setGameBusy] = useState(false);

  // Users
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [usersList, setUsersList] = useState([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersLoading, setUsersLoading] = useState(false);
  const [walletModalUser, setWalletModalUser] = useState(null);
  const [walletAction, setWalletAction] = useState('credit');
  const [walletAmount, setWalletAmount] = useState('500');
  const [walletBusy, setWalletBusy] = useState(false);

  // Transactions
  const [txTypeFilter, setTxTypeFilter] = useState('all');
  const [txStatusFilter, setTxStatusFilter] = useState('all');
  const [txList, setTxList] = useState([]);
  const [txTotal, setTxTotal] = useState(0);
  const [txLoading, setTxLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);

  // Bets
  const [betGameFilter, setBetGameFilter] = useState('all');
  const [betStatusFilter, setBetStatusFilter] = useState('all');
  const [betSearch, setBetSearch] = useState('');
  const [betsList, setBetsList] = useState([]);
  const [betsTotal, setBetsTotal] = useState(0);
  const [betsLoading, setBetsLoading] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const data = await adminApi.getOverview();
      setOverview(data);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setLoadingOverview(false);
    }
  }, [onNotify]);

  const loadGameControl = useCallback(async () => {
    try {
      const [colRes, setRes, rndRes] = await Promise.all([
        adminApi.getColourState(),
        adminApi.getGameSettings(),
        adminApi.getRounds({ limit: 20 }),
      ]);
      setColourAdmin(colRes);
      setRoundDurationInput(String(colRes.roundDuration || 60));
      const loadedGames = setRes.games || [];
      setGameSettings(loadedGames);
      const drafts = {};
      for (const g of loadedGames) {
        drafts[g.id] = String(Math.round(Number(g.payoutScale ?? 1) * 100));
      }
      setScaleDrafts(drafts);
      setAuditRounds(rndRes.rounds || []);
    } catch (err) {
      onNotify(err.message, 'error');
    }
  }, [onNotify]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const data = await adminApi.getUsers({
        search: userSearch.trim(),
        status: userStatusFilter,
        limit: 40,
      });
      setUsersList(data.users || []);
      setUsersTotal(data.total || 0);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setUsersLoading(false);
    }
  }, [userSearch, userStatusFilter, onNotify]);

  const loadTransactions = useCallback(async () => {
    setTxLoading(true);
    try {
      const data = await adminApi.getTransactions({
        type: txTypeFilter,
        status: txStatusFilter,
        limit: 50,
      });
      setTxList(data.transactions || []);
      setTxTotal(data.total || 0);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setTxLoading(false);
    }
  }, [txTypeFilter, txStatusFilter, onNotify]);

  const loadBets = useCallback(async () => {
    setBetsLoading(true);
    try {
      const data = await adminApi.getBets({
        gameType: betGameFilter,
        status: betStatusFilter,
        search: betSearch.trim(),
        limit: 50,
      });
      setBetsList(data.bets || []);
      setBetsTotal(data.total || 0);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setBetsLoading(false);
    }
  }, [betGameFilter, betStatusFilter, betSearch, onNotify]);

  useEffect(() => {
    if (tab === 'overview') loadOverview();
    if (tab === 'games') loadGameControl();
    if (tab === 'users') loadUsers();
    if (tab === 'transactions') loadTransactions();
    if (tab === 'bets') loadBets();
  }, [tab, loadOverview, loadGameControl, loadUsers, loadTransactions, loadBets]);

  // Live Socket.io updates for Game Control distribution & countdown
  useEffect(() => {
    const socket = socketRef?.current;
    if (!socket) return undefined;

    const handleAdminColour = (snap) => {
      setColourAdmin(snap);
    };
    const handleTimer = (tick) => {
      setColourAdmin((prev) =>
        prev
          ? {
              ...prev,
              roundId: tick.roundId ?? prev.roundId,
              roundCode: tick.roundCode ?? prev.roundCode,
              secondsLeft: tick.secondsLeft,
              status: tick.status ?? prev.status,
              locked: Boolean(tick.locked),
              paused: Boolean(tick.paused),
            }
          : prev
      );
    };

    socket.on('admin:colour_update', handleAdminColour);
    socket.on('timer', handleTimer);
    return () => {
      socket.off('admin:colour_update', handleAdminColour);
      socket.off('timer', handleTimer);
    };
  }, [socketRef]);

  async function handleOverride(payload) {
    setGameBusy(true);
    try {
      const res = await adminApi.setColourOverride(payload);
      setColourAdmin((prev) =>
        prev ? { ...prev, mode: res.mode, manualOverride: res.manualOverride } : prev
      );
      onNotify(
        res.mode === 'auto'
          ? 'Switched back to Auto / Random mode.'
          : `Manual override set: ${res.manualOverride?.selectionLabel}`,
        'success'
      );
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setGameBusy(false);
    }
  }

  async function handleColourSettings(payload) {
    setGameBusy(true);
    try {
      const res = await adminApi.updateColourSettings(payload);
      setColourAdmin((prev) => (prev ? { ...prev, ...res } : prev));
      if (res.roundDuration !== undefined) {
        setRoundDurationInput(String(res.roundDuration));
      }
      setGameSettings((prev) =>
        prev.map((g) => (g.id === 'colour_prediction' ? { ...g, paused: res.paused } : g))
      );
      onNotify('Colour Prediction settings updated.', 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setGameBusy(false);
    }
  }

  async function handleToggleGamePause(game) {
    setGameBusy(true);
    try {
      const res = await adminApi.setGameStatus(game.id, { paused: !game.paused });
      setGameSettings((prev) =>
        prev.map((g) => (g.id === game.id ? { ...g, paused: res.game.paused } : g))
      );
      if (game.id === 'colour_prediction') {
        setColourAdmin((prev) => (prev ? { ...prev, paused: res.game.paused } : prev));
      }
      onNotify(`${game.title} ${res.game.paused ? 'paused' : 'resumed'}.`, 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setGameBusy(false);
    }
  }

  async function handleSaveGameScale(game, explicitPct) {
    const rawPct = explicitPct !== undefined ? Number(explicitPct) : Number(scaleDrafts[game.id]);
    if (!Number.isFinite(rawPct) || rawPct < 50 || rawPct > 120) {
      onNotify('Payout scale must be between 50% and 120%.', 'error');
      return;
    }
    const payoutScale = Math.round(rawPct) / 100;
    setGameBusy(true);
    try {
      const res = await adminApi.setGameStatus(game.id, { payoutScale });
      setGameSettings((prev) =>
        prev.map((g) =>
          g.id === game.id ? { ...g, payoutScale: res.game.payoutScale } : g
        )
      );
      setScaleDrafts((prev) => ({
        ...prev,
        [game.id]: String(Math.round(res.game.payoutScale * 100)),
      }));
      onNotify(
        `${game.title} payout scale set to ${Math.round(res.game.payoutScale * 100)}%.`,
        'success'
      );
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setGameBusy(false);
    }
  }

  async function handleBulkGameUpdate(payload, label) {
    setGameBusy(true);
    try {
      const res = await adminApi.bulkUpdateGameSettings(payload);
      const updatedMap = new Map((res.games || []).map((g) => [g.id, g]));
      setGameSettings((prev) =>
        prev.map((g) => {
          const u = updatedMap.get(g.id);
          return u ? { ...g, paused: u.paused, payoutScale: u.payoutScale } : g;
        })
      );
      if (payload.payoutScale !== undefined) {
        const nextPct = String(Math.round(payload.payoutScale * 100));
        setScaleDrafts((prev) => {
          const next = { ...prev };
          for (const g of res.games || []) next[g.id] = nextPct;
          return next;
        });
      }
      if (payload.paused !== undefined) {
        setColourAdmin((prev) => (prev ? { ...prev, paused: Boolean(payload.paused) } : prev));
      }
      onNotify(label, 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setGameBusy(false);
    }
  }

  async function handleWalletAdjustSubmit(e) {
    e.preventDefault();
    if (!walletModalUser) return;
    const amt = Number(String(walletAmount || '').trim());
    if (!Number.isFinite(amt) || amt <= 0 || amt > 1000000) {
      onNotify('Enter a valid amount between 0.01 and 1,000,000.', 'error');
      return;
    }
    setWalletBusy(true);
    try {
      const targetId = walletModalUser.id;
      const targetName = walletModalUser.username;
      const res = await adminApi.adjustUserWallet(targetId, {
        action: walletAction,
        amount: amt,
      });
      const nextBalance = Number(res.balance);
      setUsersList((prev) =>
        prev.map((u) => {
          if (u.id !== targetId) return u;
          if (res.user) return res.user;
          return { ...u, wallet_balance: Number.isFinite(nextBalance) ? nextBalance : u.wallet_balance };
        })
      );
      if (currentUserId && targetId === currentUserId && Number.isFinite(nextBalance)) {
        onBalanceSync?.(nextBalance);
      }
      onNotify(
        `${walletAction === 'credit' ? 'Credited' : 'Debited'} ₹${formatMoney(amt)} for ${targetName}. New balance: ₹${formatMoney(nextBalance)}`,
        'success'
      );
      setWalletModalUser(null);
      setWalletAmount('500');
      // Refresh authoritative DB state on Admin Panel
      loadUsers();
      loadOverview();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setWalletBusy(false);
    }
  }

  async function handleToggleBan(u) {
    try {
      const res = await adminApi.setUserStatus(u.id, !u.is_banned);
      setUsersList((prev) => prev.map((row) => (row.id === u.id ? res.user : row)));
      onNotify(`${u.username} ${res.user.is_banned ? 'blocked' : 'unblocked'}.`, 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    }
  }

  async function handleReviewTx(txId, decision) {
    setReviewingId(txId);
    try {
      await adminApi.reviewTransaction(txId, decision);
      onNotify(`Transaction ${decision}d.`, 'success');
      loadTransactions();
      loadOverview();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setReviewingId(null);
    }
  }

  const dist = colourAdmin?.distribution || {
    totalBets: 0,
    totalAmount: 0,
    colors: { green: { count: 0, amount: 0 }, red: { count: 0, amount: 0 }, violet: { count: 0, amount: 0 } },
    numbers: {},
  };
  const liveGames = GAMES.filter((g) => g.status === 'live');
  const netPnL = Number(overview?.netProfitLoss || 0);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0D1017] text-[#F1F5F9] lg:flex">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-white/[0.07] lg:bg-[#0A0D13]">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-extrabold tracking-tight text-white">
              Play<span className="text-[#E11D48]">Zone</span>
            </h1>
            <span className="rounded-md border border-[#E11D48]/40 bg-[#E11D48]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#FDA4AF]">
              Admin
            </span>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Command Center
          </div>
          {PRIMARY_SIDEBAR_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-bold transition ${
                  active
                    ? 'bg-[#E11D48]/20 text-white ring-1 ring-[#E11D48]/45'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-[#FB7185]' : ''}`} />
                {t.label}
              </button>
            );
          })}

          <div className="px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Detailed Views
          </div>
          {EXTRA_SIDEBAR_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-semibold transition ${
                  active
                    ? 'bg-white/[0.08] text-white'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.07] p-3">
          <button
            type="button"
            onClick={onExitAdmin}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#161B24] py-2.5 text-xs font-bold text-slate-200 transition hover:border-white/25 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Player App
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="min-w-0 flex-1">
        {/* Top Bar (Mobile primary / Desktop actions) */}
        <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#0D1017]/95">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5 sm:py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onExitAdmin}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-[#161B24] px-2.5 py-2 text-xs font-semibold text-white transition hover:border-white/25 lg:hidden"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
                    {ADMIN_TABS.find((t) => t.id === tab)?.label || 'Admin Panel'}
                  </h1>
                  <span className="hidden rounded-md border border-[#E11D48]/40 bg-[#E11D48]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#FDA4AF] sm:inline">
                    Standalone /admin
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (tab === 'overview') loadOverview();
                if (tab === 'games') loadGameControl();
                if (tab === 'users') loadUsers();
                if (tab === 'transactions') loadTransactions();
                if (tab === 'bets') loadBets();
              }}
              className="btn-crimson inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        <main className="relative z-10 mx-auto max-w-7xl space-y-5 px-3 pb-16 pt-4 sm:px-5 sm:pt-5">
          {/* Mobile Horizontal Pill Tabs (Desktop uses fixed left sidebar) */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden">
            {ADMIN_TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-95 ${
                    active
                      ? 'bg-[#E11D48] text-white'
                      : 'border border-white/[0.08] bg-[#161B24] text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* ── 1b. BONUSES & SETTINGS TAB (Referrals + APK Download) ───────── */}
          {tab === 'bonuses' && <AdminBonusesSettingsSection onNotify={onNotify} />}

          {/* ── 1c. DEDICATED AUDIT LOGS TAB ────────────────────────────────── */}
          {tab === 'audit' && <AdminAuditLogsSection onNotify={onNotify} />}

        {/* ── 1. OVERVIEW TAB ─────────────────────────────────────────────── */}
        {tab === 'overview' && (
          <div className="animate-fade-in-up space-y-4">
            {loadingOverview && !overview ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
                Loading dashboard metrics...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                  <div className="glass-card rounded-2xl p-4">
                    <div className="text-[11px] font-medium text-slate-400">Total Users</div>
                    <div className="mt-1.5 font-mono text-2xl font-extrabold text-white">
                      {overview?.totalUsers ?? 0}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      {overview?.bannedUsers ?? 0} blocked
                    </div>
                  </div>
                  <div className="glass-card rounded-2xl p-4">
                    <div className="text-[11px] font-medium text-slate-400">Total Bets Today</div>
                    <div className="mt-1.5 font-mono text-2xl font-extrabold text-white">
                      {overview?.totalBetsToday ?? 0}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      All-time: {overview?.totalBets ?? 0}
                    </div>
                  </div>
                  <div className="glass-card rounded-2xl p-4">
                    <div className="text-[11px] font-medium text-slate-400">Total Bet Volume</div>
                    <div className="mt-1.5 font-mono text-xl font-extrabold text-white">
                      {formatMoney(overview?.totalBetVolume)}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      Today: {formatMoney(overview?.volumeToday)}
                    </div>
                  </div>
                  <div className="glass-card rounded-2xl p-4">
                    <div className="text-[11px] font-medium text-slate-400">Total Payouts</div>
                    <div className="mt-1.5 font-mono text-xl font-extrabold text-amber-300">
                      {formatMoney(overview?.totalPayouts)}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      Today: {formatMoney(overview?.payoutsToday)}
                    </div>
                  </div>
                  <div className="glass-card col-span-2 rounded-2xl border-emerald-500/25 p-4 lg:col-span-1">
                    <div className="text-[11px] font-medium text-slate-400">Net Profit / Loss</div>
                    <div
                      className={`mt-1.5 flex items-center gap-1 font-mono text-xl font-extrabold ${
                        netPnL >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {netPnL >= 0 ? (
                        <TrendingUp className="h-4 w-4" />
                      ) : (
                        <TrendingDown className="h-4 w-4" />
                      )}
                      {netPnL >= 0 ? '+' : ''}
                      {formatMoney(netPnL)}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      Today: {formatMoney(overview?.netToday)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="glass-card rounded-2xl p-4">
                    <div className="text-xs text-slate-400">Total User Wallet Liability</div>
                    <div className="mt-1 font-mono text-lg font-extrabold text-white">
                      {formatMoney(overview?.totalUserBalances)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTxTypeFilter('deposit');
                      setTxStatusFilter('pending');
                      setTab('transactions');
                    }}
                    className="glass-card rounded-2xl p-4 text-left transition hover:border-emerald-400/40"
                  >
                    <div className="text-xs text-slate-400">Pending Deposits</div>
                    <div className="mt-1 font-mono text-lg font-extrabold text-emerald-300">
                      {overview?.pendingDeposits ?? 0}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxTypeFilter('withdrawal');
                      setTxStatusFilter('pending');
                      setTab('transactions');
                    }}
                    className="glass-card rounded-2xl p-4 text-left transition hover:border-amber-400/40"
                  >
                    <div className="text-xs text-slate-400">Pending Withdrawals</div>
                    <div className="mt-1 font-mono text-lg font-extrabold text-amber-300">
                      {overview?.pendingWithdrawals ?? 0}
                    </div>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── 1b. LIVE GAME TIMERS & CONTROLS TAB ─────────────────────────── */}
        {tab === 'timers' && (
          <AdminTimersSection socketRef={socketRef} onNotify={onNotify} />
        )}

        {/* ── 2. GAME CONTROL TAB (All 24 Games Central Registry) ─────────── */}
        {tab === 'games' && (
          <div className="animate-fade-in-up space-y-5">
            <AdminGameControlSection socketRef={socketRef} onNotify={onNotify} />
            {/* Live Period + Override Panel */}
            <section className="glass-card space-y-5 rounded-3xl border-emerald-500/25 p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                    <span>Colour Prediction • Live Round</span>
                    {colourAdmin?.paused && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                        PAUSED
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-extrabold text-white">
                    #{colourAdmin?.roundCode || '—'}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {dist.totalBets} bet(s) placed • Total Stake:{' '}
                    <span className="font-mono font-bold text-white">
                      {formatMoney(dist.totalAmount)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-2 text-center">
                    <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-emerald-300">
                      <Clock className="h-3 w-3" />
                      Timer
                    </div>
                    <div className="font-mono text-2xl font-extrabold text-white">
                      00:{String(Math.max(0, colourAdmin?.secondsLeft ?? 0)).padStart(2, '0')}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={gameBusy}
                    onClick={() => handleColourSettings({ paused: !colourAdmin?.paused })}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-3 text-xs font-extrabold transition ${
                      colourAdmin?.paused
                        ? 'bg-emerald-500 text-[#06120D]'
                        : 'border border-amber-400/40 bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {colourAdmin?.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    {colourAdmin?.paused ? 'Resume' : 'Pause'}
                  </button>
                </div>
              </div>

              {/* Real-Time Bet Distribution */}
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                  Real-Time Bet Distribution
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { key: 'green', label: 'Green', color: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300' },
                    { key: 'violet', label: 'Violet', color: 'border-violet-400/35 bg-violet-500/10 text-violet-300' },
                    { key: 'red', label: 'Red', color: 'border-rose-400/35 bg-rose-500/10 text-rose-300' },
                  ].map((c) => {
                    const stat = dist.colors?.[c.key] || { count: 0, amount: 0 };
                    return (
                      <div key={c.key} className={`rounded-2xl border p-3.5 ${c.color}`}>
                        <div className="text-xs font-bold uppercase">{c.label}</div>
                        <div className="mt-1 font-mono text-lg font-extrabold text-white">
                          {formatMoney(stat.amount)}
                        </div>
                        <div className="text-[10px] opacity-80">{stat.count} bet(s)</div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-10">
                  {Array.from({ length: 10 }, (_, n) => {
                    const stat = dist.numbers?.[String(n)] || { count: 0, amount: 0 };
                    return (
                      <div
                        key={n}
                        className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2 text-center"
                      >
                        <div className="font-mono text-xs font-extrabold text-white">{n}</div>
                        <div className="mt-0.5 font-mono text-[10px] font-bold text-emerald-300">
                          {stat.amount > 0 ? formatMoney(stat.amount) : '0'}
                        </div>
                        <div className="text-[9px] text-slate-500">{stat.count}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Manual Result Override */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#0B0E14]/75 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-white">
                      Result Mode &amp; Manual Override
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      Current Mode:{' '}
                      <span
                        className={`font-bold ${
                          colourAdmin?.mode === 'manual' ? 'text-amber-300' : 'text-emerald-300'
                        }`}
                      >
                        {colourAdmin?.mode === 'manual'
                          ? `MANUAL → ${colourAdmin.manualOverride?.selectionLabel}`
                          : 'AUTO / RANDOM'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={gameBusy || colourAdmin?.mode !== 'manual'}
                    onClick={() => handleOverride({ mode: 'auto' })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 disabled:opacity-40"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Auto / Random
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {['green', 'violet', 'red'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      disabled={gameBusy}
                      onClick={() => handleOverride({ mode: 'manual', color: c })}
                      className={`rounded-xl px-4 py-2 text-xs font-extrabold uppercase transition ${
                        c === 'green'
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40 hover:bg-emerald-500 hover:text-[#06120D]'
                          : c === 'violet'
                            ? 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-400/40 hover:bg-violet-500 hover:text-white'
                            : 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/40 hover:bg-rose-500 hover:text-white'
                      }`}
                    >
                      Force {c}
                    </button>
                  ))}
                </div>

                <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-10">
                  {Array.from({ length: 10 }, (_, n) => {
                    const selected =
                      colourAdmin?.mode === 'manual' && colourAdmin?.manualOverride?.number === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        disabled={gameBusy}
                        onClick={() => handleOverride({ mode: 'manual', number: n })}
                        className={`rounded-xl py-2 font-mono text-xs font-extrabold transition ${
                          selected
                            ? 'bg-amber-400 text-[#1D1303] ring-2 ring-amber-200'
                            : 'border border-white/15 bg-white/[0.05] text-white hover:border-amber-400/50'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Round Duration Setting */}
              <div className="flex flex-wrap items-end gap-3 border-t border-white/[0.07] pt-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Round Duration (seconds, 15–300)
                  </label>
                  <input
                    type="number"
                    min="15"
                    max="300"
                    value={roundDurationInput}
                    onChange={(e) => setRoundDurationInput(e.target.value)}
                    className="w-36 rounded-xl border border-white/15 bg-[#0B0E14] px-3 py-2 font-mono text-sm text-white outline-none focus:border-emerald-400/60"
                  />
                </div>
                <button
                  type="button"
                  disabled={gameBusy}
                  onClick={() =>
                    handleColourSettings({ roundDuration: Number(roundDurationInput) })
                  }
                  className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2 text-xs font-extrabold text-[#06120D]"
                >
                  Save Duration
                </button>
              </div>
            </section>

            {/* All Games Control: Pause / Resume + Payout/RTP Scale + Live Stats */}
            <section className="glass-card rounded-3xl p-4 sm:p-5">
              <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    All Games Control ({gameSettings.length} Live Games)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Pause/Resume aur Payout / Win-Rate Scale (50%–120%) database me save hota hai aur sab games par turant apply hota hai.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={gameBusy}
                    onClick={() => handleBulkGameUpdate({ paused: false }, 'All games resumed.')}
                    className="rounded-xl bg-emerald-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/30 transition hover:bg-emerald-500/30 disabled:opacity-50"
                  >
                    Resume All
                  </button>
                  <button
                    type="button"
                    disabled={gameBusy}
                    onClick={() => handleBulkGameUpdate({ paused: true }, 'All games paused.')}
                    className="rounded-xl bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-400/30 transition hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    Pause All
                  </button>
                  <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0E14]/80 px-2 py-1">
                    <input
                      type="number"
                      min="50"
                      max="120"
                      value={bulkScalePct}
                      onChange={(e) => setBulkScalePct(e.target.value)}
                      className="w-12 bg-transparent text-center font-mono text-xs font-bold text-white outline-none"
                    />
                    <span className="text-[10px] font-bold text-slate-400">%</span>
                    <button
                      type="button"
                      disabled={gameBusy}
                      onClick={() => {
                        const pct = Number(bulkScalePct);
                        if (!Number.isFinite(pct) || pct < 50 || pct > 120) {
                          onNotify('Bulk scale must be 50%–120%.', 'error');
                          return;
                        }
                        handleBulkGameUpdate(
                          { payoutScale: Math.round(pct) / 100 },
                          `All games payout scale set to ${Math.round(pct)}%.`
                        );
                      }}
                      className="rounded-lg bg-sky-500/20 px-2 py-1 text-[10px] font-bold text-sky-200 transition hover:bg-sky-500/30 disabled:opacity-50"
                    >
                      Apply All
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {gameSettings.map((g) => {
                  const draftPct =
                    scaleDrafts[g.id] ?? String(Math.round(Number(g.payoutScale ?? 1) * 100));
                  const stats = g.stats || {};
                  const net = Number(stats.netProfitLoss || 0);
                  return (
                    <div
                      key={g.id}
                      className="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-white">{g.title}</div>
                          <div
                            className={`text-[10px] font-semibold ${
                              g.paused ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            {g.paused ? 'Paused' : 'Running'} • Scale:{' '}
                            {Math.round(Number(g.payoutScale ?? 1) * 100)}%
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={gameBusy}
                          onClick={() => handleToggleGamePause(g)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                            g.paused
                              ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                          }`}
                        >
                          {g.paused ? 'Resume' : 'Pause'}
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0B0E14]/65 px-2.5 py-2 text-[10px]">
                        <div>
                          <div className="text-slate-500">Bets / Win%</div>
                          <div className="font-mono font-bold text-slate-200">
                            {stats.totalBets || 0} / {stats.actualWinRate ?? 0}%
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Actual RTP</div>
                          <div className="font-mono font-bold text-sky-300">
                            {stats.actualRtp ?? 0}%
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-slate-500">House P/L</div>
                          <div
                            className={`font-mono font-bold ${
                              net >= 0 ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {net >= 0 ? '+' : ''}
                            {formatMoney(net)}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min="50"
                            max="120"
                            step="1"
                            value={draftPct}
                            onChange={(e) =>
                              setScaleDrafts((prev) => ({ ...prev, [g.id]: e.target.value }))
                            }
                            className="flex-1 accent-emerald-400"
                          />
                          <span className="w-10 text-right font-mono text-[11px] font-bold text-white">
                            {draftPct}%
                          </span>
                          <button
                            type="button"
                            disabled={gameBusy}
                            onClick={() => handleSaveGameScale(g)}
                            className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[10px] font-extrabold text-emerald-300 transition hover:bg-emerald-500/30 disabled:opacity-50"
                          >
                            Save
                          </button>
                        </div>
                        <div className="flex gap-1">
                          {[60, 75, 85, 100].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              disabled={gameBusy}
                              onClick={() => handleSaveGameScale(g, pct)}
                              className={`flex-1 rounded-md py-1 font-mono text-[10px] font-bold transition ${
                                Math.round(Number(g.payoutScale ?? 1) * 100) === pct
                                  ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40'
                                  : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.08] hover:text-white'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Audit Past Rounds Table */}
            <section className="glass-card overflow-hidden rounded-3xl p-5">
              <h3 className="mb-3 text-sm font-bold text-white">Recent Rounds Audit</h3>
              <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Game</th>
                      <th className="px-3 py-2.5">Round</th>
                      <th className="px-3 py-2.5">Result</th>
                      <th className="px-3 py-2.5 text-center">Source</th>
                      <th className="px-3 py-2.5 text-right">Bets</th>
                      <th className="px-3 py-2.5 text-right">Stake / Payout</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {auditRounds.map((r) => (
                      <tr key={r.id} className="hover:bg-white/[0.025]">
                        <td className="px-3 py-2.5 font-bold text-white">{r.game_name}</td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">
                          #{r.result_data?.roundCode || String(r.id).slice(0, 8)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-200">
                          {r.result_data?.number !== undefined
                            ? `${r.result_data.number} (${(r.result_data.colors || []).join('+')})`
                            : r.result_data?.winner || r.result_data?.flip || r.status}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              r.result_data?.resultSource === 'manual'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {r.result_data?.resultSource || 'auto'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                          {r.bet_count}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[11px]">
                          <span className="text-white">{formatMoney(r.total_stake)}</span> /{' '}
                          <span className="text-emerald-300">{formatMoney(r.total_payout)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ── 3. USERS & WALLETS TAB ──────────────────────────────────────── */}
        {tab === 'users' && (
          <div className="animate-fade-in-up space-y-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadUsers();
                }}
                className="flex flex-1 items-center gap-2 rounded-2xl border border-white/10 bg-[#0F141F] px-3.5 py-2.5"
              >
                <Search className="h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, phone, email, or user ID..."
                  className="w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300"
                >
                  Search
                </button>
              </form>

              <select
                value={userStatusFilter}
                onChange={(e) => setUserStatusFilter(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#0F141F] px-3 py-2.5 text-xs font-semibold text-white outline-none"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="banned">Blocked Only</option>
              </select>
            </div>

            <section className="glass-card overflow-hidden rounded-3xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Registered Users</h3>
                <span className="font-mono text-[11px] text-slate-400">{usersTotal} total</span>
              </div>

              {usersLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2.5">Name</th>
                        <th className="px-3 py-2.5">Phone / Email</th>
                        <th className="px-3 py-2.5 text-right">Wallet Balance</th>
                        <th className="px-3 py-2.5 text-center">Status</th>
                        <th className="px-3 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {usersList.map((u) => (
                        <tr key={u.id} className="hover:bg-white/[0.025]">
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-white">
                              {u.username}{' '}
                              {u.role === 'admin' && (
                                <span className="ml-1 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] uppercase text-amber-300">
                                  admin
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono text-[11px] text-slate-200">{u.phone || '—'}</div>
                            <div className="text-[10px] text-slate-500">{u.email || '—'}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-300">
                            {formatMoney(u.wallet_balance)}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                u.is_banned
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-emerald-500/15 text-emerald-300'
                              }`}
                            >
                              {u.is_banned ? 'Blocked' : 'Active'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setWalletModalUser(u);
                                  setWalletAction('credit');
                                  setWalletAmount('500');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500 hover:text-[#06120D]"
                              >
                                <Wallet className="h-3 w-3" />
                                Wallet
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleBan(u)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                                  u.is_banned
                                    ? 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                                    : 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                                }`}
                              >
                                {u.is_banned ? <Unlock className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                                {u.is_banned ? 'Unblock' : 'Block'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ── 4. TRANSACTIONS TAB ─────────────────────────────────────────── */}
        {tab === 'transactions' && (
          <div className="animate-fade-in-up space-y-4">
            <div className="flex flex-wrap gap-2">
              <select
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#0F141F] px-3 py-2 text-xs font-semibold text-white outline-none"
              >
                <option value="all">All Types</option>
                <option value="deposit">Deposits</option>
                <option value="withdrawal">Withdrawals</option>
                <option value="adjustment">Adjustments</option>
                <option value="bonus">Bonus</option>
                <option value="bet">Bets</option>
                <option value="win">Wins</option>
              </select>
              <select
                value={txStatusFilter}
                onChange={(e) => setTxStatusFilter(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#0F141F] px-3 py-2 text-xs font-semibold text-white outline-none"
              >
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
                <option value="reversed">Reversed</option>
              </select>
            </div>

            <section className="glass-card overflow-hidden rounded-3xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Platform Transactions</h3>
                <span className="font-mono text-[11px] text-slate-400">{txTotal} total</span>
              </div>

              {txLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2.5">User</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5 text-right">Amount</th>
                        <th className="px-3 py-2.5 text-center">Status</th>
                        <th className="px-3 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {txList.map((tx) => {
                        const isCredit = Number(tx.amount) >= 0;
                        const canReview =
                          tx.status === 'pending' &&
                          (tx.type === 'deposit' || tx.type === 'withdrawal');
                        return (
                          <tr key={tx.id} className="hover:bg-white/[0.025]">
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-white">{tx.username}</div>
                              <div className="font-mono text-[10px] text-slate-500">
                                {tx.phone || tx.email}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 capitalize text-slate-200">{tx.type}</td>
                            <td
                              className={`px-3 py-2.5 text-right font-mono font-bold ${
                                isCredit ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {isCredit ? '+' : ''}
                              {formatMoney(tx.amount)}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  tx.status === 'pending'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : tx.status === 'completed'
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : 'bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {tx.status}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              {canReview ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={reviewingId === tx.id}
                                    onClick={() => handleReviewTx(tx.id, 'approve')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500 hover:text-[#06120D]"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={reviewingId === tx.id}
                                    onClick={() => handleReviewTx(tx.id, 'reject')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500 hover:text-white"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    Reject
                                  </button>
                                </div>
                              ) : (
                                <span className="font-mono text-[10px] text-slate-500">
                                  {new Date(tx.created_at).toLocaleDateString()}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ── 5. BET LOGS TAB ─────────────────────────────────────────────── */}
        {tab === 'bets' && (
          <div className="animate-fade-in-up space-y-4">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={betSearch}
                onChange={(e) => setBetSearch(e.target.value)}
                placeholder="Filter by user or pick..."
                className="rounded-xl border border-white/10 bg-[#0F141F] px-3 py-2 text-xs text-white outline-none"
              />
              <select
                value={betGameFilter}
                onChange={(e) => setBetGameFilter(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#0F141F] px-3 py-2 text-xs font-semibold text-white outline-none"
              >
                <option value="all">All Games</option>
                {liveGames.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
              <select
                value={betStatusFilter}
                onChange={(e) => setBetStatusFilter(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#0F141F] px-3 py-2 text-xs font-semibold text-white outline-none"
              >
                <option value="all">All Status</option>
                <option value="placed">Placed</option>
                <option value="won">Won</option>
                <option value="lost">Lost</option>
                <option value="refunded">Refunded</option>
              </select>
              <button
                type="button"
                onClick={loadBets}
                className="rounded-xl bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-300"
              >
                Apply
              </button>
            </div>

            <section className="glass-card overflow-hidden rounded-3xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">All Platform Bets</h3>
                <span className="font-mono text-[11px] text-slate-400">{betsTotal} total</span>
              </div>

              {betsLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2.5">User</th>
                        <th className="px-3 py-2.5">Game</th>
                        <th className="px-3 py-2.5">Round</th>
                        <th className="px-3 py-2.5">Choice</th>
                        <th className="px-3 py-2.5 text-right">Stake</th>
                        <th className="px-3 py-2.5 text-center">Status</th>
                        <th className="px-3 py-2.5 text-right">Payout</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {betsList.map((b) => (
                        <tr key={b.id} className="hover:bg-white/[0.025]">
                          <td className="px-3 py-2.5 font-bold text-white">{b.username}</td>
                          <td className="px-3 py-2.5 text-slate-200">{b.game_name}</td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">
                            #{b.round_code}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] uppercase text-slate-200">
                            {b.selection}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-white">
                            {formatMoney(b.stake)}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                b.status === 'won'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : b.status === 'lost'
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {b.status}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-300">
                            {formatMoney(b.payout)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {(tab === 'deposits' || tab === 'withdrawals' || tab === 'payment_settings') && (
          <AdminPaymentsSection mode={tab} onNotify={onNotify} />
        )}

        {tab === 'referrals' && <AdminReferralsSection onNotify={onNotify} />}
      </main>

      {/* Manual Credit / Debit Wallet Modal (Portal above all stacking contexts) */}
      {walletModalUser &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-md sm:items-center sm:p-4"
            onClick={() => !walletBusy && setWalletModalUser(null)}
          >
            <form
              onSubmit={handleWalletAdjustSubmit}
              onClick={(e) => e.stopPropagation()}
              className="glass-card modal-bounce-in max-h-[88dvh] w-full max-w-sm space-y-4 overflow-y-auto rounded-3xl border-[#FF2E4D]/45 bg-[#150F11]/98 p-5 shadow-crimson-lg"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-[#F8FAFC]">Adjust User Wallet</h3>
                  <p className="text-xs text-[#94A3B8]">
                    {walletModalUser.username} • Bal:{' '}
                    <span className="font-mono font-bold text-emerald-400">
                      ₹{formatMoney(walletModalUser.wallet_balance)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWalletModalUser(null)}
                  className="rounded-lg border border-[#2A161A] p-1.5 text-[#94A3B8] hover:border-[#FF2E4D]/50 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {['credit', 'debit'].map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setWalletAction(act)}
                    className={`rounded-xl py-2.5 text-xs font-extrabold uppercase transition active:scale-95 ${
                      walletAction === act
                        ? act === 'credit'
                          ? 'bg-emerald-500 text-[#06120D] shadow-emerald-sm'
                          : 'bg-[#FF2E4D] text-white shadow-crimson-sm'
                        : 'border border-[#2A161A] bg-[#0A0708]/70 text-[#94A3B8]'
                    }`}
                  >
                    {act}
                  </button>
                ))}
              </div>

              <input
                type="number"
                min="0.01"
                step="any"
                value={walletAmount}
                onChange={(e) => setWalletAmount(e.target.value)}
                className="w-full rounded-xl border border-[#2A161A] bg-[#0A0708] px-3.5 py-2.5 font-mono text-sm font-bold text-[#F8FAFC] outline-none focus:border-[#FF2E4D]/65"
                placeholder="Amount"
              />

              <div className="grid grid-cols-4 gap-1.5">
                {[100, 500, 1000, 5000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setWalletAmount(String(preset))}
                    className="rounded-lg border border-[#2A161A] bg-[#0A0708]/70 py-1.5 font-mono text-[11px] font-bold text-[#94A3B8] hover:border-[#FF2E4D]/45 hover:text-white"
                  >
                    ₹{preset}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={walletBusy}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-extrabold transition active:scale-95 disabled:opacity-60 ${
                  walletAction === 'credit'
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-400 text-[#06120D] shadow-emerald-sm'
                    : 'btn-crimson'
                }`}
              >
                {walletBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldAlert className="h-4 w-4" />
                )}
                Confirm {walletAction.toUpperCase()} ₹{formatMoney(Number(walletAmount) || 0)}
              </button>
            </form>
          </div>,
          document.body
        )}
      </div>
    </div>
  );
}
