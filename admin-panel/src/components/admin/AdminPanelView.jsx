import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutDashboard,
  SlidersHorizontal,
  Users,
  Wallet,
  Settings,
  History,
  LogOut,
  RefreshCw,
  Pause,
  Play,
  ShieldAlert,
  Search,
  CheckCircle2,
  XCircle,
  Ban,
  Unlock,
  Loader2,
  TrendingUp,
  TrendingDown,
  X,
  Shuffle,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
  Plus,
  Minus,
  AlertCircle,
  Activity,
  RotateCcw,
  Undo2,
  Bell,
} from 'lucide-react';
import { adminApi, authApi, formatMoney } from '../../api/client';
import { GAMES } from '../../data/games';
import ConfirmDialog from '../ConfirmDialog';
import { CardGridSkeleton, ListSkeleton, OverviewSkeleton } from '../Skeletons';
import AdminPaymentsSection from './AdminPaymentsSection';
import AdminTimersSection from './AdminTimersSection';
import AdminGameControlSection from './AdminGameControlSection';
import AdminBonusesSettingsSection from './AdminBonusesSettingsSection';
import AdminAuditLogsSection from './AdminAuditLogsSection';
import AdminRemindersSection from './AdminRemindersSection';
import AdminSupportInboxSection from './AdminSupportInboxSection';
import PlayZoneLogo from '../PlayZoneLogo';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'games', label: 'Game Control', shortLabel: 'Games', icon: SlidersHorizontal },
  { id: 'users', label: 'Users & Wallets', shortLabel: 'Users', icon: Users },
  { id: 'wallet', label: 'Wallet & Payouts', shortLabel: 'Wallet', icon: Wallet },
  { id: 'reminders', label: 'Reminders', shortLabel: 'Alerts', icon: Bell },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
  { id: 'logs', label: 'Audit & Logs', shortLabel: 'Logs', icon: History },
];

export default function AdminPanelView({
  socketRef,
  currentUserId,
  adminUser,
  pwa,
  onBalanceSync,
  onExitAdmin,
  onNotify,
}) {
  const [tab, setTab] = useState('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Sub-views
  const [gamesSubTab, setGamesSubTab] = useState('registry'); // 'registry' | 'colour' | 'timers'
  const [walletSubTab, setWalletSubTab] = useState('deposits'); // 'deposits' | 'withdrawals' | 'payment_settings' | 'transactions'
  const [alertsSubTab, setAlertsSubTab] = useState('inbox'); // 'inbox' | 'reminders'
  const [openTicketCount, setOpenTicketCount] = useState(0);
  const [logsSubTab, setLogsSubTab] = useState('audit'); // 'audit' | 'bets'

  // Live server health indicator
  const [serverHealth, setServerHealth] = useState({ status: 'checking', latencyMs: null });
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Overview
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [resetBusy, setResetBusy] = useState(false);

  // Colour Prediction Live Panel (inside Games → Colour Live)
  const [colourAdmin, setColourAdmin] = useState(null);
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
  const [historyUser, setHistoryUser] = useState(null);
  const [historyBets, setHistoryBets] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Transactions (inside Wallet → Transactions)
  const [txTypeFilter, setTxTypeFilter] = useState('all');
  const [txStatusFilter, setTxStatusFilter] = useState('all');
  const [txList, setTxList] = useState([]);
  const [txTotal, setTxTotal] = useState(0);
  const [txLoading, setTxLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);

  // Bets (inside Logs → Bet Logs)
  const [betGameFilter, setBetGameFilter] = useState('all');
  const [betStatusFilter, setBetStatusFilter] = useState('all');
  const [betSearch, setBetSearch] = useState('');
  const [betsList, setBetsList] = useState([]);
  const [betsTotal, setBetsTotal] = useState(0);
  const [betsLoading, setBetsLoading] = useState(false);

  // Global Confirm Dialog
  const [confirmState, setConfirmState] = useState(null);

  const checkHealth = useCallback(async () => {
    try {
      const h = await authApi.health();
      setServerHealth({
        status: h.ok !== false && h.database !== 'disconnected' ? 'online' : 'degraded',
        latencyMs: h.latencyMs ?? null,
      });
    } catch {
      setServerHealth({ status: 'offline', latencyMs: null });
    }
  }, []);

  useEffect(() => {
    checkHealth();
    const id = setInterval(checkHealth, 45000);
    return () => clearInterval(id);
  }, [checkHealth]);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const data = await adminApi.getOverview();
      setOverview(data);
    } catch (err) {
      onNotify(err.message || 'Failed to load overview', 'error');
    } finally {
      setLoadingOverview(false);
    }
  }, [onNotify]);

  async function executeQuickReset(scope, label) {
    setConfirmState(null);
    setResetBusy(true);
    try {
      await adminApi.resetStats(scope);
      onNotify(
        scope === 'restore_all' ? 'Restored all-time stats' : `Reset ${label}`,
        scope === 'restore_all' ? 'info' : 'success'
      );
      await loadOverview();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setResetBusy(false);
    }
  }

  const loadColourPanel = useCallback(async () => {
    try {
      const [colRes, rndRes] = await Promise.all([
        adminApi.getColourState(),
        adminApi.getRounds({ limit: 20 }),
      ]);
      setColourAdmin(colRes);
      setRoundDurationInput(String(colRes.roundDuration || 60));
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
    if (tab === 'games' && gamesSubTab === 'colour') loadColourPanel();
    if (tab === 'users') loadUsers();
    if (tab === 'wallet' && walletSubTab === 'transactions') loadTransactions();
    if (tab === 'logs' && logsSubTab === 'bets') loadBets();
  }, [
    tab,
    gamesSubTab,
    walletSubTab,
    logsSubTab,
    loadOverview,
    loadColourPanel,
    loadUsers,
    loadTransactions,
    loadBets,
  ]);

  // Live Socket.io updates for Colour Prediction
  useEffect(() => {
    const socket = socketRef?.current;
    if (!socket) return undefined;
    const handleAdminColour = (snap) => setColourAdmin(snap);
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
    const handlePaymentAlert = (alert) => {
      if (!alert) return;
      const kindLabel = alert.kind === 'withdrawal' ? 'Withdrawal' : 'Deposit';
      const amtStr = `₹${formatMoney(alert.amount)}`;
      const msg = `New ${kindLabel} ${amtStr} from ${alert.username || 'Player'}${alert.detail ? ` (${alert.detail})` : ''}`;
      onNotify(msg, alert.kind === 'withdrawal' ? 'warning' : 'success');

      // Subtle two-tone notification chime (zero external file dependency)
      if (alert.soundEnabled !== false && typeof window !== 'undefined') {
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const now = ctx.currentTime;
            [660, 880].forEach((freq, idx) => {
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = 'sine';
              osc.frequency.setValueAtTime(freq, now + idx * 0.11);
              gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
              gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.11 + 0.02);
              gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.22);
              osc.connect(gain).connect(ctx.destination);
              osc.start(now + idx * 0.11);
              osc.stop(now + idx * 0.11 + 0.24);
            });
          }
        } catch {
          // ignore audio autoplay restrictions
        }
      }

      // Optional native browser popup if permission granted
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`PZ Admin — New ${kindLabel}`, {
            body: msg,
            icon: '/pwa-192x192.png',
          });
        } catch {
          // ignore notification error
        }
      }

      // Refresh live badge counts
      loadOverview();
    };

    socket.on('admin:colour_update', handleAdminColour);
    socket.on('timer', handleTimer);
    socket.on('admin:payment_alert', handlePaymentAlert);
    const handleSupportAlert = (evt) => {
      onNotify(`New Ticket: ${evt?.subject || 'Help needed'} (${evt?.username || 'Player'})`, 'info');
      setOpenTicketCount((c) => c + 1);
    };
    socket.on('admin:support_alert', handleSupportAlert);
    return () => {
      socket.off('admin:colour_update', handleAdminColour);
      socket.off('timer', handleTimer);
      socket.off('admin:payment_alert', handlePaymentAlert);
      socket.off('admin:support_alert', handleSupportAlert);
    };
  }, [socketRef, loadOverview, onNotify]);

  async function handleTopRefresh() {
    setIsRefreshing(true);
    try {
      await checkHealth();
      if (tab === 'overview') await loadOverview();
      else if (tab === 'games' && gamesSubTab === 'colour') await loadColourPanel();
      else if (tab === 'users') await loadUsers();
      else if (tab === 'wallet' && walletSubTab === 'transactions') await loadTransactions();
      else if (tab === 'logs' && logsSubTab === 'bets') await loadBets();
      onNotify('Synced', 'info');
    } finally {
      setIsRefreshing(false);
    }
  }

  async function handleOverride(payload) {
    setConfirmState(null);
    setGameBusy(true);
    try {
      const res = await adminApi.setColourOverride(payload);
      setColourAdmin((prev) =>
        prev ? { ...prev, mode: res.mode, manualOverride: res.manualOverride } : prev
      );
      onNotify(
        res.mode === 'auto'
          ? 'Switched to Auto RNG'
          : `Forced ${res.manualOverride?.selectionLabel}`,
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
      if (res.roundDuration !== undefined) setRoundDurationInput(String(res.roundDuration));
      onNotify('Saved', 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setGameBusy(false);
    }
  }

  async function executeWalletAdjust() {
    if (!walletModalUser) return;
    const amt = Number(String(walletAmount || '').trim());
    if (!Number.isFinite(amt) || amt <= 0 || amt > 1000000) {
      onNotify('Enter a valid amount between 0.01 and 1,000,000.', 'error');
      return;
    }
    setConfirmState(null);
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
          return {
            ...u,
            wallet_balance: Number.isFinite(nextBalance) ? nextBalance : u.wallet_balance,
          };
        })
      );
      if (currentUserId && targetId === currentUserId && Number.isFinite(nextBalance)) {
        onBalanceSync?.(nextBalance);
      }
      onNotify(
        `${walletAction === 'credit' ? '+' : '-'}₹${formatMoney(amt)} for ${targetName}`,
        'success'
      );
      setWalletModalUser(null);
      setWalletAmount('500');
      loadUsers();
      loadOverview();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setWalletBusy(false);
    }
  }

  async function executeToggleBan(u) {
    setConfirmState(null);
    try {
      const res = await adminApi.setUserStatus(u.id, !u.is_banned);
      setUsersList((prev) => prev.map((row) => (row.id === u.id ? res.user : row)));
      onNotify(
        `${u.username} ${res.user.is_banned ? 'blocked' : 'unblocked'}`,
        res.user.is_banned ? 'warning' : 'success'
      );
    } catch (err) {
      onNotify(err.message, 'error');
    }
  }

  async function openUserHistory(u) {
    setHistoryUser(u);
    setHistoryBets([]);
    setHistoryLoading(true);
    try {
      const res = await adminApi.getBets({ search: u.username, limit: 15 });
      setHistoryBets(res.bets || []);
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setHistoryLoading(false);
    }
  }

  async function executeReviewTx(txId, decision) {
    setConfirmState(null);
    setReviewingId(txId);
    try {
      await adminApi.reviewTransaction(txId, decision);
      onNotify(decision === 'approve' ? 'Approved' : 'Rejected', decision === 'approve' ? 'success' : 'warning');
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
    colors: {
      green: { count: 0, amount: 0 },
      red: { count: 0, amount: 0 },
      violet: { count: 0, amount: 0 },
    },
    numbers: {},
  };

  const liveGames = useMemo(() => GAMES.filter((g) => g.status === 'live'), []);
  const netToday = Number(overview?.netToday || 0);
  const netAllTime = Number(overview?.netProfitLoss || 0);
  const activePlayers = Math.max(
    0,
    Number(overview?.totalUsers || 0) - Number(overview?.bannedUsers || 0)
  );
  const totalPendingDeposits = Number(overview?.pendingDeposits || 0);
  const totalPendingWithdrawals = Number(overview?.pendingWithdrawals || 0);
  const activeResets = overview?.resets || {};
  const hasAnyReset = Object.values(activeResets).some(Boolean);
  const activeNavLabel = NAV_ITEMS.find((n) => n.id === tab)?.label || 'Overview';

  const healthDotColor =
    serverHealth.status === 'online'
      ? 'bg-emerald-400'
      : serverHealth.status === 'degraded'
        ? 'bg-amber-400'
        : serverHealth.status === 'offline'
          ? 'bg-rose-500'
          : 'bg-amber-400 animate-pulse';

  const healthLabel =
    serverHealth.status === 'online'
      ? serverHealth.latencyMs
        ? `Online • ${serverHealth.latencyMs}ms`
        : 'Online'
      : serverHealth.status === 'degraded'
        ? 'Degraded'
        : serverHealth.status === 'offline'
          ? 'Offline'
          : 'Checking';

  return (
    <div className="min-h-[100dvh] overflow-x-hidden bg-[#0B0E14] text-[#F1F5F9] lg:flex">
      {/* Desktop Slim Collapsible Left Sidebar */}
      <aside
        className={`hidden transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:shrink-0 lg:flex-col lg:border-r lg:border-white/[0.06] lg:bg-[#0D1119] ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[240px]'
        }`}
      >
        <div
          className={`flex h-[61px] items-center border-b border-white/[0.06] ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-2.5 overflow-hidden">
            <PlayZoneLogo
              size={32}
              iconOnly={sidebarCollapsed}
              showSubtitle={!sidebarCollapsed}
              subtitle="Command Center"
            />
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="mb-2 flex w-full items-center justify-center rounded-xl p-2.5 text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const showBadge =
              (item.id === 'wallet' && totalPendingDeposits + totalPendingWithdrawals > 0) ||
              false;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`relative flex w-full items-center rounded-xl py-2.5 text-xs font-semibold transition ${
                  sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
                } ${
                  active
                    ? 'bg-[#E11D48]/15 text-white ring-1 ring-[#E11D48]/35'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#FB7185]' : ''}`} />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                {showBadge && !sidebarCollapsed && (
                  <span className="tabular-nums ml-auto rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">
                    {totalPendingDeposits + totalPendingWithdrawals}
                  </span>
                )}
                {showBadge && sidebarCollapsed && (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-400" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-white/[0.06] p-2.5">
          {!sidebarCollapsed && adminUser && (
            <div className="rounded-xl border border-white/[0.05] bg-[#121721] px-3 py-2">
              <div className="truncate text-xs font-bold text-white">{adminUser.username}</div>
              <div className="truncate text-[10px] text-slate-400">
                {adminUser.email || adminUser.phone || 'Administrator'}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() =>
              setConfirmState({
                title: 'Sign Out of PZ Admin?',
                message: 'You will need your admin credentials to sign back in.',
                confirmLabel: 'Sign Out',
                variant: 'danger',
                onConfirm: () => {
                  setConfirmState(null);
                  onExitAdmin();
                },
              })
            }
            className={`btn-subtle flex w-full items-center justify-center rounded-xl py-2 text-xs font-semibold text-slate-300 ${
              sidebarCollapsed ? 'px-2' : 'gap-2 px-3'
            }`}
            title="Sign Out"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="min-w-0 flex-1">
        {/* Sticky Top Bar (Desktop + Mobile) */}
        <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#0B0E14]/95 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
          <div className="mx-auto flex h-[53px] max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-6 lg:h-[61px] lg:px-8">
            {/* Left: Brand icon (mobile) + Active title + Admin badge */}
            <div className="flex min-w-0 items-center gap-2.5">
              <PlayZoneLogo iconOnly size={28} className="lg:hidden" />
              <h1 className="truncate text-sm font-bold tracking-tight text-white sm:text-base">
                {activeNavLabel}
              </h1>
              <span className="hidden rounded-md border border-[#E11D48]/30 bg-[#E11D48]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#FB7185] sm:inline-flex">
                Admin
              </span>
            </div>

            {/* Right: Live Health Dot + Install App Button + Refresh */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <div
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#121721] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300"
                title={`API Server: ${healthLabel}`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${healthDotColor}`} />
                <span className="tabular-nums hidden md:inline">{healthLabel}</span>
              </div>

              {pwa && !pwa.isInstalled && (
                <button
                  type="button"
                  onClick={() => pwa.triggerInstall()}
                  className="btn-crimson inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold sm:px-3"
                  title="Install Admin App"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Install App</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleTopRefresh}
                disabled={isRefreshing}
                className="btn-subtle inline-flex items-center justify-center gap-1.5 rounded-xl p-1.5 text-xs font-semibold sm:px-3 sm:py-1.5"
                title="Refresh data"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    title: 'Sign Out of PZ Admin?',
                    message: 'You will need your admin credentials to sign back in.',
                    confirmLabel: 'Sign Out',
                    variant: 'danger',
                    onConfirm: () => {
                      setConfirmState(null);
                      onExitAdmin();
                    },
                  })
                }
                className="btn-subtle inline-flex items-center justify-center rounded-xl p-1.5 text-slate-300 lg:hidden"
                title="Sign Out"
                aria-label="Sign Out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="pb-mobile-nav mx-auto max-w-[1440px] space-y-4 px-3 pt-4 sm:px-6 sm:pt-5 lg:space-y-5 lg:px-8 lg:pb-10">
          {/* ── 1. OVERVIEW (KPI BENTO GRID) ──────────────────────────────── */}
          {tab === 'overview' && (
            <div className="animate-fade-in-up space-y-4">
              {loadingOverview && !overview ? (
                <OverviewSkeleton />
              ) : (
                <>
                  {/* Primary 4 KPI Bento Cards */}
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div className="cmd-card rounded-2xl p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-400">
                          Today&apos;s Profit / P&amp;L
                        </span>
                        {netToday >= 0 ? (
                          <TrendingUp className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <TrendingDown className="h-4 w-4 text-rose-400" />
                        )}
                      </div>
                      <div
                        className={`tabular-nums mt-2 text-xl font-extrabold tracking-tight sm:text-2xl ${
                          netToday >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {netToday >= 0 ? '+' : ''}₹{formatMoney(netToday)}
                      </div>
                      <div className="tabular-nums mt-1 text-[11px] text-slate-500">
                        All-time: {netAllTime >= 0 ? '+' : ''}₹{formatMoney(netAllTime)}
                      </div>
                    </div>

                    <div className="cmd-card rounded-2xl p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-400">Total Deposits</span>
                        <ArrowDownLeft className="h-4 w-4 text-emerald-400" />
                      </div>
                      <div className="tabular-nums mt-2 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                        ₹{formatMoney(overview?.totalApprovedDeposits)}
                      </div>
                      <div className="tabular-nums mt-1 text-[11px] text-emerald-400/90">
                        Today: ₹{formatMoney(overview?.approvedDepositsToday)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setWalletSubTab('withdrawals');
                        setTab('wallet');
                      }}
                      className="cmd-card-interactive rounded-2xl p-4 text-left sm:p-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-400">
                          Pending Withdrawals
                        </span>
                        <ArrowUpRight className="h-4 w-4 text-amber-400" />
                      </div>
                      <div
                        className={`tabular-nums mt-2 text-xl font-extrabold tracking-tight sm:text-2xl ${
                          totalPendingWithdrawals > 0 ? 'text-amber-400' : 'text-white'
                        }`}
                      >
                        {totalPendingWithdrawals}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">Tap to review payouts</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTab('users')}
                      className="cmd-card-interactive rounded-2xl p-4 text-left sm:p-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-400">Active Players</span>
                        <Users className="h-4 w-4 text-blue-400" />
                      </div>
                      <div className="tabular-nums mt-2 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                        {activePlayers}
                      </div>
                      <div className="tabular-nums mt-1 text-[11px] text-slate-500">
                        {overview?.totalUsers ?? 0} total • {overview?.bannedUsers ?? 0} blocked
                      </div>
                    </button>
                  </div>

                  {/* Secondary Metrics + Live Action Alerts */}
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                    <section className="cmd-card rounded-2xl p-4 sm:p-5 lg:col-span-2">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Activity className="h-4 w-4 text-blue-400" />
                          <h2 className="text-sm font-bold text-white">Platform Snapshot</h2>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {hasAnyReset && (
                            <button
                              type="button"
                              disabled={resetBusy}
                              onClick={() =>
                                setConfirmState({
                                  title: 'Restore All-Time Stats?',
                                  message:
                                    'Removes all reset baselines so full lifetime Profit, Deposits, Withdrawals, and Bets show again.',
                                  confirmLabel: 'Restore',
                                  variant: 'success',
                                  onConfirm: () =>
                                    executeQuickReset('restore_all', 'All-Time Stats'),
                                })
                              }
                              className="btn-subtle inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-emerald-300"
                            >
                              <Undo2 className="h-3 w-3" /> Restore
                            </button>
                          )}
                          {[
                            { scope: 'profit', label: 'Profit' },
                            { scope: 'withdrawals', label: 'Withdraw' },
                            { scope: 'deposits', label: 'Deposit' },
                            { scope: 'bets', label: 'Bets' },
                          ].map((r) => (
                            <button
                              key={r.scope}
                              type="button"
                              disabled={resetBusy}
                              onClick={() =>
                                setConfirmState({
                                  title: `Reset ${r.label} Counter?`,
                                  message: `Resets the ${r.label} counter to 0 from now onward. Real user wallet balances remain completely safe.`,
                                  confirmLabel: `Reset ${r.label}`,
                                  variant: 'warning',
                                  onConfirm: () => executeQuickReset(r.scope, r.label),
                                })
                              }
                              className="rounded-lg border border-white/[0.08] bg-[#0B0E14] px-2 py-1 text-[10px] font-semibold text-slate-300 transition hover:border-amber-500/40 hover:text-amber-300 disabled:opacity-50"
                            >
                              Reset {r.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={resetBusy}
                            onClick={() =>
                              setConfirmState({
                                title: 'Reset ALL Counters?',
                                message:
                                  'Resets Profit/P&L, Withdrawals, Deposits, and Bets counters to 0 from now onward. User wallets stay 100% safe.',
                                confirmLabel: 'Reset All',
                                variant: 'danger',
                                onConfirm: () => executeQuickReset('all', 'All Stats'),
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-[10px] font-bold text-rose-300 transition hover:bg-rose-500 hover:text-white disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3" /> Reset All
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div className="rounded-xl border border-white/[0.05] bg-[#0B0E14] p-3">
                          <div className="text-[10px] font-medium text-slate-400">Bets Today</div>
                          <div className="tabular-nums mt-1 text-lg font-extrabold text-white">
                            {overview?.totalBetsToday ?? 0}
                          </div>
                          <div className="tabular-nums text-[10px] text-slate-500">
                            All: {overview?.totalBets ?? 0}
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/[0.05] bg-[#0B0E14] p-3">
                          <div className="text-[10px] font-medium text-slate-400">
                            Volume Today
                          </div>
                          <div className="tabular-nums mt-1 text-base font-extrabold text-white">
                            ₹{formatMoney(overview?.volumeToday)}
                          </div>
                          <div className="tabular-nums text-[10px] text-slate-500">
                            All: ₹{formatMoney(overview?.totalBetVolume)}
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/[0.05] bg-[#0B0E14] p-3">
                          <div className="text-[10px] font-medium text-slate-400">
                            Payouts Today
                          </div>
                          <div className="tabular-nums mt-1 text-base font-extrabold text-amber-400">
                            ₹{formatMoney(overview?.payoutsToday)}
                          </div>
                          <div className="tabular-nums text-[10px] text-slate-500">
                            All: ₹{formatMoney(overview?.totalPayouts)}
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/[0.05] bg-[#0B0E14] p-3">
                          <div className="text-[10px] font-medium text-slate-400">
                            Wallet Liability
                          </div>
                          <div className="tabular-nums mt-1 text-base font-extrabold text-white">
                            ₹{formatMoney(overview?.totalUserBalances)}
                          </div>
                          <div className="text-[10px] text-slate-500">User balances</div>
                        </div>
                      </div>
                    </section>

                    {/* Live Action Alerts */}
                    <section className="cmd-card rounded-2xl p-4 sm:p-5">
                      <div className="mb-3 flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 text-amber-400" />
                        <h2 className="text-sm font-bold text-white">Live Action Alerts</h2>
                      </div>
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            setWalletSubTab('deposits');
                            setTab('wallet');
                          }}
                          className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-[#0B0E14] px-3 py-2.5 text-left transition hover:border-emerald-500/35"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                totalPendingDeposits > 0 ? 'bg-amber-400' : 'bg-emerald-400'
                              }`}
                            />
                            <span className="text-xs font-semibold text-white">
                              Pending Deposits
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`tabular-nums rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                totalPendingDeposits > 0
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : 'bg-emerald-500/10 text-emerald-400'
                              }`}
                            >
                              {totalPendingDeposits}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setWalletSubTab('withdrawals');
                            setTab('wallet');
                          }}
                          className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-[#0B0E14] px-3 py-2.5 text-left transition hover:border-amber-500/35"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                totalPendingWithdrawals > 0 ? 'bg-amber-400' : 'bg-emerald-400'
                              }`}
                            />
                            <span className="text-xs font-semibold text-white">
                              Pending Withdrawals
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`tabular-nums rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                totalPendingWithdrawals > 0
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : 'bg-emerald-500/10 text-emerald-400'
                              }`}
                            >
                              {totalPendingWithdrawals}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setGamesSubTab('registry');
                            setTab('games');
                          }}
                          className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-[#0B0E14] px-3 py-2.5 text-left transition hover:border-[#E11D48]/35"
                        >
                          <div className="flex items-center gap-2.5">
                            <SlidersHorizontal className="h-3.5 w-3.5 text-[#FB7185]" />
                            <span className="text-xs font-semibold text-white">
                              Game Control (24)
                            </span>
                          </div>
                          <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                        </button>
                      </div>
                    </section>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── 2. GAMES TAB ──────────────────────────────────────────────── */}
          {tab === 'games' && (
            <div className="space-y-4">
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                {[
                  { id: 'registry', label: 'All Games (24)' },
                  { id: 'colour', label: 'Colour Live' },
                  { id: 'timers', label: 'Live Timers' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setGamesSubTab(s.id)}
                    className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      gamesSubTab === s.id
                        ? 'bg-white/[0.1] text-white ring-1 ring-white/15'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {gamesSubTab === 'registry' && (
                <AdminGameControlSection socketRef={socketRef} onNotify={onNotify} />
              )}

              {gamesSubTab === 'timers' && (
                <AdminTimersSection socketRef={socketRef} onNotify={onNotify} />
              )}

              {gamesSubTab === 'colour' && (
                <div className="animate-fade-in-up space-y-4">
                  <section className="cmd-card space-y-5 rounded-2xl p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                          <span>Colour Prediction • Live</span>
                          {colourAdmin?.paused && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-400">
                              PAUSED
                            </span>
                          )}
                        </div>
                        <div className="tabular-nums mt-1 font-mono text-2xl font-extrabold text-white">
                          #{colourAdmin?.roundCode || '—'}
                        </div>
                        <div className="tabular-nums mt-1 text-xs text-slate-400">
                          {dist.totalBets} bet(s) • Stake:{' '}
                          <span className="font-bold text-white">
                            ₹{formatMoney(dist.totalAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-center">
                          <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-emerald-400">
                            <Clock className="h-3 w-3" /> Timer
                          </div>
                          <div className="tabular-nums font-mono text-xl font-extrabold text-white">
                            00:{String(Math.max(0, colourAdmin?.secondsLeft ?? 0)).padStart(2, '0')}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={gameBusy}
                          onClick={() => handleColourSettings({ paused: !colourAdmin?.paused })}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-3 text-xs font-bold transition ${
                            colourAdmin?.paused
                              ? 'bg-emerald-500 text-[#05150E]'
                              : 'border border-amber-500/35 bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {colourAdmin?.paused ? (
                            <Play className="h-4 w-4" />
                          ) : (
                            <Pause className="h-4 w-4" />
                          )}
                          {colourAdmin?.paused ? 'Resume' : 'Pause'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        {
                          key: 'green',
                          label: 'Green',
                          cls: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400',
                        },
                        {
                          key: 'violet',
                          label: 'Violet',
                          cls: 'border-violet-500/25 bg-violet-500/10 text-violet-300',
                        },
                        {
                          key: 'red',
                          label: 'Red',
                          cls: 'border-rose-500/25 bg-rose-500/10 text-rose-400',
                        },
                      ].map((c) => {
                        const stat = dist.colors?.[c.key] || { count: 0, amount: 0 };
                        return (
                          <div key={c.key} className={`rounded-xl border p-3 ${c.cls}`}>
                            <div className="text-[11px] font-bold uppercase">{c.label}</div>
                            <div className="tabular-nums mt-1 text-base font-extrabold text-white">
                              ₹{formatMoney(stat.amount)}
                            </div>
                            <div className="tabular-nums text-[10px] opacity-80">
                              {stat.count} bet(s)
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="space-y-3 rounded-xl border border-white/[0.06] bg-[#0B0E14] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-white">
                          Mode:{' '}
                          <span
                            className={
                              colourAdmin?.mode === 'manual'
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                            }
                          >
                            {colourAdmin?.mode === 'manual'
                              ? `MANUAL → ${colourAdmin.manualOverride?.selectionLabel}`
                              : 'AUTO RNG'}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={gameBusy || colourAdmin?.mode !== 'manual'}
                          onClick={() => handleOverride({ mode: 'auto' })}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 disabled:opacity-40"
                        >
                          <Shuffle className="h-3.5 w-3.5" /> Auto RNG
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {['green', 'violet', 'red'].map((c) => (
                          <button
                            key={c}
                            type="button"
                            disabled={gameBusy}
                            onClick={() =>
                              setConfirmState({
                                title: `Force Colour: ${c.toUpperCase()}?`,
                                message: `Round #${colourAdmin?.roundCode} will settle on ${c.toUpperCase()}.`,
                                confirmLabel: `Force ${c.toUpperCase()}`,
                                variant: 'warning',
                                onConfirm: () => handleOverride({ mode: 'manual', color: c }),
                              })
                            }
                            className={`rounded-xl px-4 py-2 text-xs font-bold uppercase transition ${
                              c === 'green'
                                ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500 hover:text-[#05150E]'
                                : c === 'violet'
                                  ? 'border border-violet-500/30 bg-violet-500/15 text-violet-300 hover:bg-violet-500 hover:text-white'
                                  : 'border border-rose-500/30 bg-rose-500/15 text-rose-300 hover:bg-rose-500 hover:text-white'
                            }`}
                          >
                            Force {c}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                        {Array.from({ length: 10 }, (_, n) => {
                          const selected =
                            colourAdmin?.mode === 'manual' &&
                            colourAdmin?.manualOverride?.number === n;
                          return (
                            <button
                              key={n}
                              type="button"
                              disabled={gameBusy}
                              onClick={() =>
                                setConfirmState({
                                  title: `Force Number ${n}?`,
                                  message: `Round #${colourAdmin?.roundCode} will land on ${n}.`,
                                  confirmLabel: `Force ${n}`,
                                  variant: 'warning',
                                  onConfirm: () => handleOverride({ mode: 'manual', number: n }),
                                })
                              }
                              className={`tabular-nums rounded-xl py-2 font-mono text-xs font-bold transition ${
                                selected
                                  ? 'bg-amber-400 text-[#1C1202]'
                                  : 'border border-white/10 bg-[#121721] text-white hover:border-amber-400/50'
                              }`}
                            >
                              {n}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end gap-3 border-t border-white/[0.06] pt-4">
                      <label className="text-xs font-semibold text-slate-300">
                        Round Duration (15–300s)
                        <input
                          type="number"
                          min="15"
                          max="300"
                          value={roundDurationInput}
                          onChange={(e) => setRoundDurationInput(e.target.value)}
                          className="tabular-nums mt-1 block w-36 rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3 py-2 text-sm text-white outline-none focus:border-emerald-500/60"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={gameBusy}
                        onClick={() =>
                          handleColourSettings({ roundDuration: Number(roundDurationInput) })
                        }
                        className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-[#05150E] transition hover:bg-emerald-400"
                      >
                        Save Duration
                      </button>
                    </div>
                  </section>

                  <section className="cmd-card overflow-hidden rounded-2xl p-4 sm:p-5">
                    <h3 className="mb-3 text-sm font-bold text-white">Recent Rounds</h3>
                    <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
                      <table className="w-full min-w-[560px] text-left text-xs">
                        <thead className="bg-[#0B0E14]/70 text-[10px] font-bold uppercase text-slate-400">
                          <tr>
                            <th className="px-3 py-2.5">Game</th>
                            <th className="px-3 py-2.5">Round</th>
                            <th className="px-3 py-2.5">Result</th>
                            <th className="px-3 py-2.5 text-center">Source</th>
                            <th className="px-3 py-2.5 text-right">Stake / Payout</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05]">
                          {auditRounds.map((r) => (
                            <tr key={r.id} className="hover:bg-white/[0.02]">
                              <td className="px-3 py-2.5 font-semibold text-white">{r.game_name}</td>
                              <td className="tabular-nums px-3 py-2.5 font-mono text-[11px] text-slate-400">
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
                                      ? 'bg-amber-500/15 text-amber-400'
                                      : 'bg-emerald-500/15 text-emerald-400'
                                  }`}
                                >
                                  {r.result_data?.resultSource || 'auto'}
                                </span>
                              </td>
                              <td className="tabular-nums px-3 py-2.5 text-right font-mono text-[11px]">
                                <span className="text-white">₹{formatMoney(r.total_stake)}</span> /{' '}
                                <span className="text-emerald-400">
                                  ₹{formatMoney(r.total_payout)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              )}
            </div>
          )}

          {/* ── 3. USERS & WALLETS TAB ────────────────────────────────────── */}
          {tab === 'users' && (
            <div className="animate-fade-in-up space-y-4">
              <div className="cmd-card flex flex-col gap-2.5 rounded-2xl p-3.5 sm:flex-row sm:items-center">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadUsers();
                  }}
                  className="flex flex-1 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3 py-2"
                >
                  <Search className="h-4 w-4 shrink-0 text-slate-500" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, phone, email, or ID..."
                    className="w-full bg-transparent text-xs text-white placeholder-slate-500 outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#E11D48] px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    Find
                  </button>
                </form>

                <div className="flex items-center gap-1.5">
                  {['all', 'active', 'banned'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setUserStatusFilter(st)}
                      className={`rounded-xl px-3 py-2 text-[11px] font-semibold capitalize transition ${
                        userStatusFilter === st
                          ? 'bg-white/[0.1] text-white ring-1 ring-white/15'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                      }`}
                    >
                      {st === 'banned' ? 'Blocked' : st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-slate-400">
                  Showing <span className="tabular-nums text-white">{usersList.length}</span> of{' '}
                  <span className="tabular-nums text-white">{usersTotal}</span> users
                </span>
              </div>

              {usersLoading && usersList.length === 0 ? (
                <CardGridSkeleton cards={6} />
              ) : usersList.length === 0 ? (
                <div className="cmd-card rounded-2xl p-10 text-center text-xs text-slate-400">
                  No users found.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {usersList.map((u) => (
                    <article
                      key={u.id}
                      className="cmd-card flex flex-col justify-between gap-3 rounded-2xl p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="truncate text-sm font-bold text-white">{u.username}</h4>
                            {u.role === 'admin' && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-400">
                                Admin
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono text-[11px] text-slate-400">
                            {u.phone || '—'}
                          </p>
                          <p className="truncate text-[10px] text-slate-500">{u.email || '—'}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                            u.is_banned
                              ? 'border-rose-500/30 bg-rose-500/15 text-rose-400'
                              : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                          }`}
                        >
                          {u.is_banned ? 'Blocked' : 'Active'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-[#0B0E14] px-3 py-2.5">
                        <span className="text-[10px] font-semibold uppercase text-slate-500">
                          Wallet
                        </span>
                        <span className="tabular-nums text-base font-extrabold text-emerald-400">
                          ₹{formatMoney(u.wallet_balance)}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setWalletModalUser(u);
                            setWalletAction('credit');
                            setWalletAmount('500');
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/15 py-2 text-[11px] font-bold text-emerald-300 transition hover:bg-emerald-500 hover:text-[#05150E]"
                        >
                          <Plus className="h-3 w-3" /> ₹
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setWalletModalUser(u);
                            setWalletAction('debit');
                            setWalletAmount('100');
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/15 py-2 text-[11px] font-bold text-rose-300 transition hover:bg-rose-500 hover:text-white"
                        >
                          <Minus className="h-3 w-3" /> ₹
                        </button>
                        <button
                          type="button"
                          onClick={() => openUserHistory(u)}
                          className="btn-subtle inline-flex items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-semibold"
                          title="Bet history preview"
                        >
                          <History className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: u.is_banned
                                ? `Unblock ${u.username}?`
                                : `Block ${u.username}?`,
                              message: u.is_banned
                                ? 'Restores login and betting access for this player.'
                                : 'Immediately prevents this player from logging in or placing bets.',
                              confirmLabel: u.is_banned ? 'Unblock' : 'Block User',
                              variant: u.is_banned ? 'success' : 'danger',
                              onConfirm: () => executeToggleBan(u),
                            })
                          }
                          className={`inline-flex items-center justify-center rounded-xl border py-2 text-[11px] font-bold transition ${
                            u.is_banned
                              ? 'border-blue-500/30 bg-blue-500/15 text-blue-300 hover:bg-blue-500 hover:text-white'
                              : 'border-white/[0.08] bg-white/[0.04] text-slate-300 hover:border-rose-500/40 hover:text-rose-300'
                          }`}
                          title={u.is_banned ? 'Unblock' : 'Block'}
                        >
                          {u.is_banned ? (
                            <Unlock className="h-3.5 w-3.5" />
                          ) : (
                            <Ban className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── 4. WALLET & PAYOUTS TAB ───────────────────────────────────── */}
          {tab === 'wallet' && (
            <div className="space-y-4">
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                {[
                  { id: 'deposits', label: 'Deposits', badge: totalPendingDeposits },
                  { id: 'withdrawals', label: 'Withdrawals', badge: totalPendingWithdrawals },
                  { id: 'payment_settings', label: 'UPI / QR', badge: 0 },
                  { id: 'transactions', label: 'Transactions', badge: 0 },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setWalletSubTab(s.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      walletSubTab === s.id
                        ? 'bg-white/[0.1] text-white ring-1 ring-white/15'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    <span>{s.label}</span>
                    {s.badge > 0 && (
                      <span className="tabular-nums rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">
                        {s.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {(walletSubTab === 'deposits' ||
                walletSubTab === 'withdrawals' ||
                walletSubTab === 'payment_settings') && (
                <AdminPaymentsSection mode={walletSubTab} onNotify={onNotify} />
              )}

              {walletSubTab === 'transactions' && (
                <div className="animate-fade-in-up space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={txTypeFilter}
                      onChange={(e) => setTxTypeFilter(e.target.value)}
                      className="rounded-xl border border-white/[0.08] bg-[#121721] px-3 py-2 text-xs font-semibold text-white outline-none"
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
                      className="rounded-xl border border-white/[0.08] bg-[#121721] px-3 py-2 text-xs font-semibold text-white outline-none"
                    >
                      <option value="all">All Status</option>
                      <option value="pending">Pending</option>
                      <option value="completed">Completed</option>
                      <option value="failed">Failed</option>
                      <option value="reversed">Reversed</option>
                    </select>
                    <span className="tabular-nums ml-auto self-center text-xs text-slate-400">
                      {txTotal} total
                    </span>
                  </div>

                  {txLoading && txList.length === 0 ? (
                    <ListSkeleton rows={6} />
                  ) : (
                    <>
                      {/* Mobile Card List (< 768px) */}
                      <div className="space-y-2 md:hidden">
                        {txList.map((tx) => {
                          const isCredit = Number(tx.amount) >= 0;
                          const canReview =
                            tx.status === 'pending' &&
                            (tx.type === 'deposit' || tx.type === 'withdrawal');
                          return (
                            <div key={tx.id} className="cmd-card space-y-2.5 rounded-2xl p-3.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-bold text-white">
                                    {tx.username}
                                  </div>
                                  <div className="text-[11px] capitalize text-slate-400">
                                    {tx.type} • {tx.phone || tx.email || '—'}
                                  </div>
                                </div>
                                <span
                                  className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    tx.status === 'pending'
                                      ? 'border-amber-500/30 bg-amber-500/15 text-amber-400'
                                      : tx.status === 'completed'
                                        ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                                        : 'border-rose-500/30 bg-rose-500/15 text-rose-400'
                                  }`}
                                >
                                  {tx.status}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span
                                  className={`tabular-nums font-mono text-sm font-bold ${
                                    isCredit ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  {isCredit ? '+' : ''}₹{formatMoney(tx.amount)}
                                </span>
                                <span className="tabular-nums font-mono text-[10px] text-slate-500">
                                  {new Date(tx.created_at).toLocaleDateString()}
                                </span>
                              </div>
                              {canReview && (
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    disabled={reviewingId === tx.id}
                                    onClick={() =>
                                      setConfirmState({
                                        title: `Approve ${tx.type}?`,
                                        message: `Approves ₹${formatMoney(Math.abs(tx.amount))} for ${tx.username}.`,
                                        confirmLabel: 'Approve',
                                        variant: 'success',
                                        onConfirm: () => executeReviewTx(tx.id, 'approve'),
                                      })
                                    }
                                    className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-emerald-500/20 text-xs font-bold text-emerald-300"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={reviewingId === tx.id}
                                    onClick={() =>
                                      setConfirmState({
                                        title: `Reject ${tx.type}?`,
                                        message: `Rejects ₹${formatMoney(Math.abs(tx.amount))} for ${tx.username}.`,
                                        confirmLabel: 'Reject',
                                        variant: 'danger',
                                        onConfirm: () => executeReviewTx(tx.id, 'reject'),
                                      })
                                    }
                                    className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-rose-500/20 text-xs font-bold text-rose-300"
                                  >
                                    <XCircle className="h-3.5 w-3.5" /> Reject
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Table (>= 768px) */}
                      <div className="cmd-card hidden overflow-hidden rounded-2xl md:block">
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[600px] text-left text-xs">
                          <thead className="border-b border-white/[0.06] bg-[#0B0E14]/60 text-[10px] font-bold uppercase text-slate-400">
                            <tr>
                              <th className="px-4 py-3">User</th>
                              <th className="px-4 py-3">Type</th>
                              <th className="px-4 py-3 text-right">Amount</th>
                              <th className="px-4 py-3 text-center">Status</th>
                              <th className="px-4 py-3 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05]">
                            {txList.map((tx) => {
                              const isCredit = Number(tx.amount) >= 0;
                              const canReview =
                                tx.status === 'pending' &&
                                (tx.type === 'deposit' || tx.type === 'withdrawal');
                              return (
                                <tr key={tx.id} className="hover:bg-white/[0.02]">
                                  <td className="px-4 py-3">
                                    <div className="font-semibold text-white">{tx.username}</div>
                                    <div className="font-mono text-[10px] text-slate-500">
                                      {tx.phone || tx.email}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 capitalize text-slate-200">{tx.type}</td>
                                  <td
                                    className={`tabular-nums px-4 py-3 text-right font-mono font-bold ${
                                      isCredit ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {isCredit ? '+' : ''}₹{formatMoney(tx.amount)}
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <span
                                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                        tx.status === 'pending'
                                          ? 'border-amber-500/30 bg-amber-500/15 text-amber-400'
                                          : tx.status === 'completed'
                                            ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                                            : 'border-rose-500/30 bg-rose-500/15 text-rose-400'
                                      }`}
                                    >
                                      {tx.status}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {canReview ? (
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          disabled={reviewingId === tx.id}
                                          onClick={() =>
                                            setConfirmState({
                                              title: `Approve ${tx.type}?`,
                                              message: `Approves ₹${formatMoney(Math.abs(tx.amount))} for ${tx.username}.`,
                                              confirmLabel: 'Approve',
                                              variant: 'success',
                                              onConfirm: () => executeReviewTx(tx.id, 'approve'),
                                            })
                                          }
                                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300"
                                        >
                                          <CheckCircle2 className="h-3 w-3" /> Approve
                                        </button>
                                        <button
                                          type="button"
                                          disabled={reviewingId === tx.id}
                                          onClick={() =>
                                            setConfirmState({
                                              title: `Reject ${tx.type}?`,
                                              message: `Rejects ₹${formatMoney(Math.abs(tx.amount))} for ${tx.username}.`,
                                              confirmLabel: 'Reject',
                                              variant: 'danger',
                                              onConfirm: () => executeReviewTx(tx.id, 'reject'),
                                            })
                                          }
                                          className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-300"
                                        >
                                          <XCircle className="h-3 w-3" /> Reject
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="tabular-nums font-mono text-[10px] text-slate-500">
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
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── 4b. ALERTS TAB (Support Inbox + User Reminders) ─────────────── */}
          {tab === 'reminders' && (
            <div className="space-y-4">
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'inbox', label: 'Support Inbox', badge: openTicketCount },
                  { id: 'reminders', label: 'Send Reminders', badge: 0 },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setAlertsSubTab(s.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      alertsSubTab === s.id
                        ? 'bg-white/[0.1] text-white ring-1 ring-white/15'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    <span>{s.label}</span>
                    {s.badge > 0 && (
                      <span className="tabular-nums rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">
                        {s.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {alertsSubTab === 'inbox' ? (
                <AdminSupportInboxSection
                  socketRef={socketRef}
                  onNotify={onNotify}
                  onOpenCountChange={setOpenTicketCount}
                />
              ) : (
                <AdminRemindersSection onNotify={onNotify} />
              )}
            </div>
          )}

          {/* ── 5. SETTINGS TAB ───────────────────────────────────────────── */}
          {tab === 'settings' && (
            <AdminBonusesSettingsSection pwa={pwa} onNotify={onNotify} />
          )}

          {/* ── 6. LOGS TAB ───────────────────────────────────────────────── */}
          {tab === 'logs' && (
            <div className="space-y-4">
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'audit', label: 'Audit Logs' },
                  { id: 'bets', label: 'Bet Logs' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setLogsSubTab(s.id)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      logsSubTab === s.id
                        ? 'bg-white/[0.1] text-white ring-1 ring-white/15'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {logsSubTab === 'audit' && <AdminAuditLogsSection onNotify={onNotify} />}

              {logsSubTab === 'bets' && (
                <div className="animate-fade-in-up space-y-3">
                  <div className="cmd-card flex flex-wrap gap-2 rounded-2xl p-3.5">
                    <input
                      type="text"
                      value={betSearch}
                      onChange={(e) => setBetSearch(e.target.value)}
                      placeholder="Filter by user or pick..."
                      className="min-w-[160px] flex-1 rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                    />
                    <select
                      value={betGameFilter}
                      onChange={(e) => setBetGameFilter(e.target.value)}
                      className="rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3 py-2 text-xs font-semibold text-white outline-none"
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
                      className="rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3 py-2 text-xs font-semibold text-white outline-none"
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
                      className="btn-crimson rounded-xl px-4 py-2 text-xs font-bold"
                    >
                      Apply
                    </button>
                  </div>

                  {betsLoading && betsList.length === 0 ? (
                    <ListSkeleton rows={6} />
                  ) : (
                    <>
                      {/* Mobile Card List (< 768px) */}
                      <div className="space-y-2 md:hidden">
                        {betsList.map((b) => (
                          <div key={b.id} className="cmd-card flex items-center justify-between gap-2 rounded-2xl p-3.5 text-xs">
                            <div className="min-w-0">
                              <div className="truncate font-bold text-white">{b.username}</div>
                              <div className="truncate text-[11px] text-slate-400">
                                {b.game_name} • <span className="font-mono uppercase">{b.selection}</span>
                              </div>
                              <div className="tabular-nums mt-0.5 font-mono text-[10px] text-slate-500">
                                Stake ₹{formatMoney(b.stake)}
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  b.status === 'won'
                                    ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                                    : b.status === 'lost'
                                      ? 'border-rose-500/30 bg-rose-500/15 text-rose-400'
                                      : 'border-amber-500/30 bg-amber-500/15 text-amber-400'
                                }`}
                              >
                                {b.status}
                              </span>
                              <div className="tabular-nums mt-1 font-mono text-xs font-bold text-emerald-400">
                                ₹{formatMoney(b.payout)}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Desktop Table (>= 768px) */}
                      <div className="cmd-card hidden overflow-hidden rounded-2xl md:block">
                      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5 text-xs">
                        <span className="font-bold text-white">Bet Logs</span>
                        <span className="tabular-nums text-slate-400">{betsTotal} total</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[640px] text-left text-xs">
                          <thead className="bg-[#0B0E14]/60 text-[10px] font-bold uppercase text-slate-400">
                            <tr>
                              <th className="px-4 py-2.5">User</th>
                              <th className="px-4 py-2.5">Game</th>
                              <th className="px-4 py-2.5">Choice</th>
                              <th className="px-4 py-2.5 text-right">Stake</th>
                              <th className="px-4 py-2.5 text-center">Status</th>
                              <th className="px-4 py-2.5 text-right">Payout</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05]">
                            {betsList.map((b) => (
                              <tr key={b.id} className="hover:bg-white/[0.02]">
                                <td className="px-4 py-2.5 font-semibold text-white">
                                  {b.username}
                                </td>
                                <td className="px-4 py-2.5 text-slate-300">{b.game_name}</td>
                                <td className="px-4 py-2.5 font-mono text-[11px] uppercase text-slate-300">
                                  {b.selection}
                                </td>
                                <td className="tabular-nums px-4 py-2.5 text-right font-mono text-white">
                                  ₹{formatMoney(b.stake)}
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  <span
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                      b.status === 'won'
                                        ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                                        : b.status === 'lost'
                                          ? 'border-rose-500/30 bg-rose-500/15 text-rose-400'
                                          : 'border-amber-500/30 bg-amber-500/15 text-amber-400'
                                    }`}
                                  >
                                    {b.status}
                                  </span>
                                </td>
                                <td className="tabular-nums px-4 py-2.5 text-right font-mono font-bold text-emerald-400">
                                  ₹{formatMoney(b.payout)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (6 Clean Tabs, Zero Overflow) */}
      <nav
        aria-label="Admin navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0B0E14]/95 pb-[max(0.4rem,env(safe-area-inset-bottom,0px))] backdrop-blur-md lg:hidden"
      >
        <div className="grid grid-cols-7">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const hasAlert =
              item.id === 'wallet' && totalPendingDeposits + totalPendingWithdrawals > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                  active ? 'text-white' : 'text-slate-500'
                }`}
              >
                {active && (
                  <span className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-[#E11D48]" />
                )}
                <div className="relative">
                  <Icon className={`h-4 w-4 ${active ? 'text-[#FB7185]' : ''}`} />
                  {hasAlert && (
                    <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-amber-400" />
                  )}
                </div>
                <span className="truncate text-[9.5px] leading-tight sm:text-[10px]">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Wallet Adjust Modal */}
      {walletModalUser &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-end justify-center bg-black/75 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-sm sm:items-center sm:p-4"
            onClick={() => !walletBusy && setWalletModalUser(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="modal-bounce-in w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-[#121721] p-5 shadow-2xl"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">Adjust Wallet</h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {walletModalUser.username} • Balance:{' '}
                    <span className="tabular-nums font-bold text-emerald-400">
                      ₹{formatMoney(walletModalUser.wallet_balance)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWalletModalUser(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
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
                    className={`rounded-xl py-2.5 text-xs font-bold uppercase transition ${
                      walletAction === act
                        ? act === 'credit'
                          ? 'bg-emerald-500 text-[#05150E]'
                          : 'bg-[#E11D48] text-white'
                        : 'border border-white/[0.08] bg-[#0B0E14] text-slate-400'
                    }`}
                  >
                    {act === 'credit' ? '+ Credit' : '− Debit'}
                  </button>
                ))}
              </div>

              <div>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={walletAmount}
                  onChange={(e) => setWalletAmount(e.target.value)}
                  className="tabular-nums w-full rounded-xl border border-white/[0.08] bg-[#0B0E14] px-3.5 py-2.5 font-mono text-sm font-bold text-white outline-none focus:border-[#E11D48]/60"
                  placeholder="Amount (₹)"
                />
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {[100, 500, 1000, 5000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setWalletAmount(String(preset))}
                      className="tabular-nums rounded-lg border border-white/[0.06] bg-[#0B0E14] py-1.5 text-[11px] font-semibold text-slate-300 hover:border-white/20"
                    >
                      ₹{preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.05] bg-[#0B0E14] px-3 py-2 text-[11px] text-slate-400">
                Projected Balance:{' '}
                <span className="tabular-nums font-bold text-white">
                  ₹
                  {formatMoney(
                    Math.max(
                      0,
                      Number(walletModalUser.wallet_balance || 0) +
                        (walletAction === 'credit' ? 1 : -1) * (Number(walletAmount) || 0)
                    )
                  )}
                </span>
              </div>

              <button
                type="button"
                disabled={walletBusy}
                onClick={() => {
                  const amt = Number(walletAmount);
                  if (!Number.isFinite(amt) || amt <= 0) {
                    onNotify('Enter a valid positive amount.', 'error');
                    return;
                  }
                  setConfirmState({
                    title: `Confirm ${walletAction.toUpperCase()} ₹${formatMoney(amt)}?`,
                    message: `${walletAction === 'credit' ? 'Credits' : 'Debits'} ₹${formatMoney(amt)} ${walletAction === 'credit' ? 'to' : 'from'} ${walletModalUser.username}'s wallet immediately.`,
                    confirmLabel: `Confirm ${walletAction}`,
                    variant: walletAction === 'credit' ? 'success' : 'danger',
                    onConfirm: executeWalletAdjust,
                  });
                }}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold transition active:scale-95 disabled:opacity-60 ${
                  walletAction === 'credit'
                    ? 'bg-emerald-500 text-[#05150E] hover:bg-emerald-400'
                    : 'btn-crimson'
                }`}
              >
                {walletBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldAlert className="h-4 w-4" />
                )}
                {walletAction === 'credit' ? 'Credit' : 'Debit'} ₹
                {formatMoney(Number(walletAmount) || 0)}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* User History Preview Modal */}
      {historyUser &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-end justify-center bg-black/75 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-sm sm:items-center sm:p-4"
            onClick={() => setHistoryUser(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="modal-bounce-in flex max-h-[82dvh] w-full max-w-md flex-col rounded-2xl border border-white/10 bg-[#121721] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3.5">
                <div>
                  <h3 className="text-sm font-bold text-white">{historyUser.username}</h3>
                  <p className="text-[11px] text-slate-400">Recent bet history</p>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryUser(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto p-4">
                {historyLoading ? (
                  <ListSkeleton rows={4} />
                ) : historyBets.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No bets found for this user.
                  </p>
                ) : (
                  historyBets.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-[#0B0E14] px-3 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">{b.game_name}</div>
                        <div className="font-mono text-[10px] uppercase text-slate-400">
                          {b.selection} • Stake ₹{formatMoney(b.stake)}
                        </div>
                      </div>
                      <div className="text-right">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            b.status === 'won'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : b.status === 'lost'
                                ? 'bg-rose-500/15 text-rose-400'
                                : 'bg-amber-500/15 text-amber-400'
                          }`}
                        >
                          {b.status}
                        </span>
                        <div className="tabular-nums mt-0.5 font-mono text-[11px] font-bold text-emerald-400">
                          ₹{formatMoney(b.payout)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Global Confirmation Dialog */}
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
