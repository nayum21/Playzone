import React, { useCallback, useEffect, useState } from 'react';
import {
  User,
  Wallet,
  History,
  Share2,
  ShieldCheck,
  Edit3,
  Check,
  Copy,
  X,
  Save,
  Loader2,
  Plus,
  RefreshCw,
  Lock,
  Eye,
  EyeOff,
  LogOut,
  Wifi,
  WifiOff,
  Volume2,
  VolumeX,
  Mail,
  Smartphone,
  Hash,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Download,
  Gift,
  MessageCircle,
} from 'lucide-react';
import { formatMoney, userApi, walletApi } from '../api/client';
import { GAMES } from '../data/games';
import DepositWithdrawPanel from './wallet/DepositWithdrawPanel';

const PANEL_TABS = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'bets', label: 'Bet History', icon: History },
  { id: 'referral', label: 'Referral', icon: Share2 },
  { id: 'security', label: 'Security', icon: ShieldCheck },
];

const TX_FILTERS = [
  { id: '', label: 'All' },
  { id: 'deposit', label: 'Deposits' },
  { id: 'withdrawal', label: 'Withdrawals' },
  { id: 'bet', label: 'Bets' },
  { id: 'win', label: 'Wins' },
  { id: 'bonus', label: 'Bonus' },
];

const BET_STATUS_FILTERS = [
  { id: '', label: 'All' },
  { id: 'won', label: 'Won' },
  { id: 'lost', label: 'Lost' },
  { id: 'placed', label: 'Pending' },
  { id: 'refunded', label: 'Refunded' },
];

const DEMO_PRESETS = [500, 1000, 5000];

export default function UserPanelView({
  user,
  balance,
  showDemoTopup,
  addingFunds,
  soundEnabled,
  isConnected,
  onToggleSound,
  onDemoTopup,
  onBalanceSync,
  onUserUpdated,
  onNotify,
  pwa = null,
  apkConfig = null,
  supportConfig = null,
  onOpenSupport,
  onLogout,
  initialSection = 'profile',
}) {
  const [section, setSection] = useState(initialSection);

  // Profile state
  const [profileStats, setProfileStats] = useState({
    totalBets: 0,
    totalWins: 0,
    totalLosses: 0,
    totalStaked: 0,
    totalPayout: 0,
  });
  const [referralCode, setReferralCode] = useState(
    user?.referral_code || ''
  );
  const [referralData, setReferralData] = useState({
    enabled: true,
    bonusAmount: 20,
    minDepositAmount: 100,
    stats: { totalInvited: 0, pendingCount: 0, completedCount: 0, totalEarned: 0 },
    referrals: [],
    rewardHint: '',
  });
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    username: user?.username || '',
    phone: user?.phone || '',
    email: user?.email || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Wallet & Transactions state
  const [walletSubTab, setWalletSubTab] = useState('deposit'); // 'deposit' | 'withdraw' | 'transactions'
  const [txFilter, setTxFilter] = useState('');
  const [transactions, setTransactions] = useState([]);
  const [txPagination, setTxPagination] = useState({ total: 0, hasMore: false, offset: 0 });
  const [txLoading, setTxLoading] = useState(false);
  const [txError, setTxError] = useState('');
  const [customDemoAmount, setCustomDemoAmount] = useState('1000');

  // Bet History state
  const [betStatusFilter, setBetStatusFilter] = useState('');
  const [betGameFilter, setBetGameFilter] = useState('');
  const [bets, setBets] = useState([]);
  const [betSummary, setBetSummary] = useState({
    totalBets: 0,
    wonBets: 0,
    totalStaked: 0,
    totalPayout: 0,
  });
  const [betPagination, setBetPagination] = useState({ total: 0, hasMore: false, offset: 0 });
  const [betsLoading, setBetsLoading] = useState(false);
  const [betsError, setBetsError] = useState('');

  // Referral copy feedback
  const [copiedKey, setCopiedKey] = useState('');

  // Change Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [changingPass, setChangingPass] = useState(false);
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');

  // Load fresh profile + referral + stats
  const loadProfile = useCallback(async () => {
    try {
      const data = await userApi.getProfile();
      if (data.user) {
        onUserUpdated(data.user);
        setEditForm({
          username: data.user.username || '',
          phone: data.user.phone || '',
          email: data.user.email || '',
        });
        if (data.user.referral_code) setReferralCode(data.user.referral_code);
      }
      if (data.stats) setProfileStats(data.stats);
    } catch {
      // Keep cached user context
    }
  }, [onUserUpdated]);

  const loadReferral = useCallback(async () => {
    try {
      const data = await userApi.getReferral();
      if (data.referralCode) setReferralCode(data.referralCode);
      setReferralData({
        enabled: Boolean(data.enabled),
        bonusAmount: Number(data.bonusAmount ?? 20),
        minDepositAmount: Number(data.minDepositAmount ?? 100),
        stats: data.stats || { totalInvited: 0, pendingCount: 0, completedCount: 0, totalEarned: 0 },
        referrals: data.referrals || [],
        rewardHint: data.rewardHint || '',
      });
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadProfile();
    loadReferral();
  }, [loadProfile, loadReferral]);

  // Load Wallet Ledger
  const loadTransactions = useCallback(
    async ({ reset = true, type = txFilter } = {}) => {
      const offset = reset ? 0 : txPagination.offset + 20;
      setTxLoading(true);
      setTxError('');
      try {
        const params = { limit: 20, offset };
        if (type) params.type = type;
        const [balRes, txRes] = await Promise.all([
          reset ? walletApi.getBalance() : Promise.resolve(null),
          walletApi.getTransactions(params),
        ]);
        if (balRes && typeof balRes.balance === 'number') onBalanceSync(balRes.balance);
        setTransactions((prev) => (reset ? txRes.transactions : [...prev, ...txRes.transactions]));
        setTxPagination({
          total: txRes.pagination.total,
          hasMore: txRes.pagination.hasMore,
          offset,
        });
      } catch (err) {
        setTxError(err.message);
      } finally {
        setTxLoading(false);
      }
    },
    [txFilter, txPagination.offset, onBalanceSync]
  );

  // Load Bet History across all games
  const loadBets = useCallback(
    async ({ reset = true, status = betStatusFilter, gameType = betGameFilter } = {}) => {
      const offset = reset ? 0 : betPagination.offset + 20;
      setBetsLoading(true);
      setBetsError('');
      try {
        const params = { limit: 20, offset };
        if (status) params.status = status;
        if (gameType) params.gameType = gameType;
        const data = await userApi.getBets(params);
        setBets((prev) => (reset ? data.bets : [...prev, ...data.bets]));
        setBetSummary(data.summary || { totalBets: 0, wonBets: 0, totalStaked: 0, totalPayout: 0 });
        setBetPagination({
          total: data.pagination.total,
          hasMore: data.pagination.hasMore,
          offset,
        });
      } catch (err) {
        setBetsError(err.message);
      } finally {
        setBetsLoading(false);
      }
    },
    [betStatusFilter, betGameFilter, betPagination.offset]
  );

  useEffect(() => {
    if (section === 'wallet') {
      loadTransactions({ reset: true, type: txFilter });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, txFilter]);

  useEffect(() => {
    if (section === 'bets') {
      loadBets({ reset: true, status: betStatusFilter, gameType: betGameFilter });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, betStatusFilter, betGameFilter]);

  async function handleCopy(key, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify('Copied to clipboard!', 'success');
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      onNotify('Could not copy automatically. Please copy manually.', 'error');
    }
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    setProfileError('');
    setSavingProfile(true);
    try {
      const res = await userApi.updateProfile({
        username: editForm.username.trim(),
        phone: editForm.phone.trim() || null,
        email: editForm.email.trim() || null,
      });
      onUserUpdated(res.user);
      setEditing(false);
      onNotify('Profile updated successfully.', 'success');
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPassError('');
    setPassSuccess('');

    if (!currentPassword) {
      setPassError('Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPassError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassError('New password and confirmation do not match.');
      return;
    }

    setChangingPass(true);
    try {
      const res = await userApi.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPassSuccess(res.message || 'Password updated successfully.');
      onNotify('Password changed successfully.', 'success');
    } catch (err) {
      setPassError(err.message);
    } finally {
      setChangingPass(false);
    }
  }

  const inviteLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${referralCode}`
      : `/?ref=${referralCode}`;

  const liveGames = GAMES.filter((g) => g.status === 'live');

  return (
    <div className="animate-fade-in-up space-y-4">
      {/* Top User Summary Banner */}
      <section className="glass-card relative overflow-hidden rounded-3xl border-emerald-500/25 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-emerald-sm sm:h-16 sm:w-16">
              <User className="h-7 w-7 text-[#06120D] sm:h-8 sm:w-8" strokeWidth={2.4} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-extrabold text-white sm:text-xl">
                  {user?.username || 'Player'}
                </h1>
                <span className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                  {user?.role || 'user'}
                </span>
              </div>
              <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {user?.is_verified ? 'OTP Verified Account' : 'Unverified Account'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] px-4 py-2 text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                Balance
              </div>
              <div className="tabular-nums font-mono text-base font-extrabold text-white sm:text-lg">
                {formatMoney(balance)}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-3 text-xs font-bold text-rose-200 transition hover:bg-rose-500/20"
              title="Logout"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </section>

      {/* Panel Sub-Navigation Tabs */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        {PANEL_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                  : 'border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ── 1. PROFILE SECTION ─────────────────────────────────────────── */}
      {section === 'profile' && (
        <div className="space-y-4">
          {(pwa?.canInstall ||
            (apkConfig?.apk_download_enabled && String(apkConfig?.apk_download_url || '').trim())) && (
            <section className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border-white/10 p-4">
              <div className="flex items-center gap-3">
                <img
                  src="/icons/icon-192.png"
                  alt="PlayZone"
                  className="h-10 w-10 rounded-xl border border-white/10"
                />
                <div>
                  <div className="text-sm font-extrabold text-white">PlayZone Mobile App</div>
                  <div className="text-[11px] text-slate-400">
                    {apkConfig?.apk_download_enabled && String(apkConfig?.apk_download_url || '').trim()
                      ? `Direct Android .APK${apkConfig?.app_version ? ` • ${apkConfig.app_version}` : ''} or Add to Home Screen`
                      : 'Add full-screen shortcut on your phone'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {apkConfig?.apk_download_enabled &&
                  String(apkConfig?.apk_download_url || '').trim() && (
                    <a
                      href={String(apkConfig.apk_download_url).trim()}
                      download="PlayZone.apk"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-crimson inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download APK
                    </a>
                  )}
                {pwa?.canInstall && (
                  <button
                    type="button"
                    onClick={pwa.triggerInstall}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                      apkConfig?.apk_download_enabled &&
                      String(apkConfig?.apk_download_url || '').trim()
                        ? 'border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]'
                        : 'btn-crimson'
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Add to Home Screen
                  </button>
                )}
              </div>
            </section>
          )}
          <section className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border-emerald-500/20 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-white">Customer Support</div>
                <div className="text-[11px] text-slate-400">
                  WhatsApp, Call &amp; Email • {supportConfig?.timings || '10:00 AM – 10:00 PM IST'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenSupport?.()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-[#042416] transition hover:bg-emerald-400 active:scale-95"
            >
              Get Help
            </button>
          </section>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Total Bets</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-white">
                {profileStats.totalBets}
              </div>
            </div>
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Wins</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-emerald-300">
                {profileStats.totalWins}
              </div>
            </div>
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Total Staked</div>
              <div className="mt-1 font-mono text-base font-extrabold text-white">
                {formatMoney(profileStats.totalStaked)}
              </div>
            </div>
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Total Payout</div>
              <div className="mt-1 font-mono text-base font-extrabold text-teal-300">
                {formatMoney(profileStats.totalPayout)}
              </div>
            </div>
          </div>

          <section className="glass-card rounded-3xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Account Details</h2>
              {!editing ? (
                <button
                  type="button"
                  onClick={() => {
                    setProfileError('');
                    setEditForm({
                      username: user?.username || '',
                      phone: user?.phone || '',
                      email: user?.email || '',
                    });
                    setEditing(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500 hover:text-[#06120D]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit Profile
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setProfileError('');
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
              )}
            </div>

            {editing ? (
              <form onSubmit={handleSaveProfile} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Name / Username
                  </label>
                  <input
                    type="text"
                    value={editForm.username}
                    onChange={(e) => setEditForm((f) => ({ ...f, username: e.target.value }))}
                    className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400/60"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-300">Phone</label>
                    <input
                      type="tel"
                      value={editForm.phone}
                      onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                      placeholder="+919876543210"
                      className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-emerald-400/60"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-300">Email</label>
                    <input
                      type="email"
                      value={editForm.email}
                      onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400/60"
                    />
                  </div>
                </div>

                {profileError && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{profileError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-5 py-2.5 text-xs font-extrabold text-[#06120D] shadow-emerald-sm transition hover:brightness-110 disabled:opacity-60"
                >
                  {savingProfile ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save Changes
                </button>
              </form>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3.5">
                  <User className="h-4 w-4 shrink-0 text-emerald-400" />
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Name</div>
                    <div className="truncate text-sm font-bold text-white">
                      {user?.username || '—'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Hash className="h-4 w-4 shrink-0 text-emerald-400" />
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        User ID
                      </div>
                      <div className="truncate font-mono text-xs font-semibold text-white">
                        {user?.id || '—'}
                      </div>
                    </div>
                  </div>
                  {user?.id && (
                    <button
                      type="button"
                      onClick={() => handleCopy('uid', user.id)}
                      className="shrink-0 rounded-lg border border-white/10 bg-white/[0.05] p-1.5 text-slate-300 hover:text-emerald-300"
                      title="Copy User ID"
                    >
                      {copiedKey === 'uid' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3.5">
                  <Smartphone className="h-4 w-4 shrink-0 text-emerald-400" />
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Phone</div>
                    <div className="truncate font-mono text-sm font-semibold text-white">
                      {user?.phone || 'Not linked'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3.5">
                  <Mail className="h-4 w-4 shrink-0 text-emerald-400" />
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Email</div>
                    <div className="truncate text-sm font-semibold text-white">
                      {user?.email || 'Not linked'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3.5 sm:col-span-2">
                  <Calendar className="h-4 w-4 shrink-0 text-emerald-400" />
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Member Since
                    </div>
                    <div className="text-xs font-semibold text-white">
                      {user?.created_at
                        ? new Date(user.created_at).toLocaleString(undefined, {
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric',
                          })
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ── 2. WALLET & TRANSACTIONS SECTION ───────────────────────────── */}
      {section === 'wallet' && (
        <div className="space-y-4">
          <section className="glass-card rounded-3xl border-emerald-500/25 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-400">Current Wallet Balance</div>
                <div className="mt-1 font-mono text-3xl font-extrabold text-white">
                  {formatMoney(balance)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadTransactions({ reset: true, type: txFilter })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-400/40"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${txLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {user?.role === 'admin' && showDemoTopup && (
              <div className="mt-5 space-y-2.5 border-t border-white/[0.07] pt-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Add Demo Funds (Testing Mode)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {DEMO_PRESETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={addingFunds}
                      onClick={async () => {
                        await onDemoTopup(amt);
                        loadTransactions({ reset: true, type: txFilter });
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 font-mono text-xs font-bold text-emerald-200 transition hover:bg-emerald-500 hover:text-[#06120D] disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {amt.toLocaleString()}
                    </button>
                  ))}
                  <div className="flex flex-1 min-w-[170px] items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      max="50000"
                      value={customDemoAmount}
                      onChange={(e) => setCustomDemoAmount(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3 py-2 font-mono text-xs text-white outline-none focus:border-emerald-400/50"
                      placeholder="Custom"
                    />
                    <button
                      type="button"
                      disabled={addingFunds}
                      onClick={async () => {
                        const val = Number(customDemoAmount);
                        if (!val || val <= 0) return;
                        await onDemoTopup(val);
                        loadTransactions({ reset: true, type: txFilter });
                      }}
                      className="shrink-0 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-3.5 py-2 text-xs font-extrabold text-[#06120D]"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#0F141F]/90 p-1">
            {[
              { id: 'deposit', label: 'Deposit' },
              { id: 'withdraw', label: 'Withdraw' },
              { id: 'transactions', label: 'Transactions' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setWalletSubTab(t.id)}
                className={`rounded-xl py-2.5 text-xs font-bold transition ${
                  walletSubTab === t.id
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {walletSubTab === 'deposit' && (
            <DepositWithdrawPanel
              mode="deposit"
              balance={balance}
              onBalanceSync={onBalanceSync}
              onNotify={onNotify}
            />
          )}

          {walletSubTab === 'withdraw' && (
            <DepositWithdrawPanel
              mode="withdraw"
              balance={balance}
              onBalanceSync={onBalanceSync}
              onNotify={onNotify}
            />
          )}

          {walletSubTab === 'transactions' && (
            <>
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
            {TX_FILTERS.map((f) => (
              <button
                key={f.id || 'all'}
                type="button"
                onClick={() => setTxFilter(f.id)}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  txFilter === f.id
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                    : 'border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <section className="glass-card overflow-hidden rounded-3xl p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Deposit / Withdraw / Transaction History</h3>
              <span className="font-mono text-[11px] text-slate-400">{txPagination.total} total</span>
            </div>

            {txError && (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{txError}</span>
              </div>
            )}

            {txLoading && transactions.length === 0 ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
                Loading transactions...
              </div>
            ) : transactions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No transactions found.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead className="bg-white/[0.04] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">Reference</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5 text-right">Balance After</th>
                      <th className="px-3 py-2.5 text-center">Status</th>
                      <th className="px-3 py-2.5 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {transactions.map((tx) => {
                      const isCredit = Number(tx.amount) >= 0;
                      return (
                        <tr key={tx.id} className="hover:bg-white/[0.025]">
                          <td className="px-3 py-2.5 font-bold capitalize text-white">{tx.type}</td>
                          <td className="max-w-[160px] truncate px-3 py-2.5 font-mono text-[11px] text-slate-400">
                            {tx.reference_id || tx.id}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-bold ${
                              isCredit ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {isCredit ? '+' : ''}
                            {formatMoney(tx.amount)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                            {formatMoney(tx.balance_after)}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span className="rounded-md bg-white/[0.07] px-2 py-0.5 text-[10px] font-bold uppercase text-slate-200">
                              {tx.status}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] text-slate-400">
                            {new Date(tx.created_at).toLocaleString([], {
                              month: 'short',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {txPagination.hasMore && (
              <button
                type="button"
                disabled={txLoading}
                onClick={() => loadTransactions({ reset: false, type: txFilter })}
                className="mt-3 w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-bold text-slate-200 hover:border-emerald-400/35"
              >
                Load more transactions
              </button>
            )}
          </section>
            </>
          )}
        </div>
      )}

      {/* ── 3. BET HISTORY SECTION ─────────────────────────────────────── */}
      {section === 'bets' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Bets Shown</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-white">
                {betSummary.totalBets}
              </div>
            </div>
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Won</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-emerald-300">
                {betSummary.wonBets}
              </div>
            </div>
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Staked</div>
              <div className="mt-1 font-mono text-base font-extrabold text-white">
                {formatMoney(betSummary.totalStaked)}
              </div>
            </div>
            <div className="glass-card rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Payout</div>
              <div className="mt-1 font-mono text-base font-extrabold text-teal-300">
                {formatMoney(betSummary.totalPayout)}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
              {BET_STATUS_FILTERS.map((f) => (
                <button
                  key={f.id || 'all'}
                  type="button"
                  onClick={() => setBetStatusFilter(f.id)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    betStatusFilter === f.id
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                      : 'border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <select
              value={betGameFilter}
              onChange={(e) => setBetGameFilter(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#0F141F] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-emerald-400/50"
            >
              <option value="">All Games</option>
              {liveGames.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </div>

          <section className="glass-card overflow-hidden rounded-3xl p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Bet History (All Games)</h3>
              <span className="font-mono text-[11px] text-slate-400">{betPagination.total} total</span>
            </div>

            {betsError && (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{betsError}</span>
              </div>
            )}

            {betsLoading && bets.length === 0 ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
                Loading bet history...
              </div>
            ) : bets.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No bets match the selected filters.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-white/[0.07]">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="bg-white/[0.04] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Game</th>
                      <th className="px-3 py-2.5">Round / Period</th>
                      <th className="px-3 py-2.5">Choice</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5 text-center">Status</th>
                      <th className="px-3 py-2.5 text-right">Payout</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {bets.map((b) => (
                      <tr key={b.id} className="hover:bg-white/[0.025]">
                        <td className="px-3 py-2.5 font-bold text-white">{b.game_name}</td>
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
                                  : b.status === 'refunded'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {b.status}
                          </span>
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono font-bold ${
                            b.status === 'won' ? 'text-emerald-300' : 'text-slate-400'
                          }`}
                        >
                          {formatMoney(b.payout)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {betPagination.hasMore && (
              <button
                type="button"
                disabled={betsLoading}
                onClick={() =>
                  loadBets({ reset: false, status: betStatusFilter, gameType: betGameFilter })
                }
                className="mt-3 w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-bold text-slate-200 hover:border-emerald-400/35"
              >
                Load more bets
              </button>
            )}
          </section>
        </div>
      )}

      {/* ── 4. REFERRAL / INVITE SECTION ───────────────────────────────── */}
      {section === 'referral' && (
        <section className="glass-card space-y-5 rounded-3xl border-[#FF2E4D]/35 p-5 shadow-crimson-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF2E4D]/25 to-[#F97316]/20 text-[#FF2E4D]">
                <Gift className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-white">Refer &amp; Earn</h2>
                <p className="mt-0.5 text-xs text-[#94A3B8]">
                  Earn <span className="font-mono font-bold text-emerald-400">₹{formatMoney(referralData.bonusAmount)}</span> for every qualified friend!
                </p>
              </div>
            </div>
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[10px] font-bold uppercase text-emerald-300">
              Referrer-Only Bonus
            </span>
          </div>

          {/* Live Referral Stats */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#2A161A] bg-[#0A0708]/75 p-3">
              <div className="text-[10px] font-bold uppercase text-[#94A3B8]">Invited</div>
              <div className="mt-0.5 font-mono text-xl font-extrabold text-white">
                {referralData.stats.totalInvited}
              </div>
            </div>
            <div className="rounded-2xl border border-[#2A161A] bg-[#0A0708]/75 p-3">
              <div className="text-[10px] font-bold uppercase text-[#94A3B8]">Pending</div>
              <div className="mt-0.5 font-mono text-xl font-extrabold text-amber-300">
                {referralData.stats.pendingCount}
              </div>
            </div>
            <div className="rounded-2xl border border-[#2A161A] bg-[#0A0708]/75 p-3">
              <div className="text-[10px] font-bold uppercase text-[#94A3B8]">Completed</div>
              <div className="mt-0.5 font-mono text-xl font-extrabold text-emerald-300">
                {referralData.stats.completedCount}
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3">
              <div className="text-[10px] font-bold uppercase text-emerald-300">Earned</div>
              <div className="mt-0.5 font-mono text-xl font-extrabold text-emerald-400">
                ₹{formatMoney(referralData.stats.totalEarned)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#FF2E4D]/35 bg-[#0A0708]/85 p-4">
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">
              Your Unique Referral Code
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-2xl font-extrabold tracking-widest text-[#FF2E4D]">
                {referralCode || '—'}
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('code', referralCode)}
                  className="btn-crimson inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold"
                >
                  {copiedKey === 'code' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copiedKey === 'code' ? 'Copied!' : 'Copy Code'}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Join PlayZone using my referral code ${referralCode}: ${inviteLink}`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500 hover:text-[#06120D]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#2A161A] bg-white/[0.02] p-4">
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#94A3B8]">
              Invite Link
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteLink}
                className="w-full rounded-xl border border-[#2A161A] bg-[#0A0708]/90 px-3 py-2 font-mono text-xs text-slate-200 outline-none"
              />
              <button
                type="button"
                onClick={() => handleCopy('link', inviteLink)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#FF2E4D]/40 bg-[#FF2E4D]/15 px-3.5 py-2 text-xs font-bold text-rose-200 hover:bg-[#FF2E4D] hover:text-white"
              >
                {copiedKey === 'link' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy Link
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <strong>Strict Reward Rule:</strong>{' '}
            {referralData.rewardHint ||
              `Only YOU (the referrer) earn ₹${formatMoney(referralData.bonusAmount)} after your friend completes their 1st approved deposit (min ₹${formatMoney(referralData.minDepositAmount)}) AND places their 1st bet.`}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { step: '1', title: 'Friend signs up', desc: 'Using your referral code or link.' },
              {
                step: '2',
                title: '1st Deposit & 1st Bet',
                desc: `Min ₹${formatMoney(referralData.minDepositAmount)} approved deposit + 1 bet.`,
              },
              {
                step: '3',
                title: `You get ₹${formatMoney(referralData.bonusAmount)}`,
                desc: 'Credited atomically to your wallet.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-[#2A161A] bg-[#0A0708]/60 p-3.5"
              >
                <div className="mb-1.5 flex h-6 w-6 items-center justify-center rounded-lg bg-[#FF2E4D]/20 font-mono text-xs font-extrabold text-[#FF2E4D]">
                  {item.step}
                </div>
                <div className="text-xs font-bold text-white">{item.title}</div>
                <p className="mt-0.5 text-[11px] text-[#94A3B8]">{item.desc}</p>
              </div>
            ))}
          </div>

          {referralData.referrals.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
                Your Invited Friends ({referralData.referrals.length})
              </h3>
              <div className="overflow-x-auto rounded-2xl border border-[#2A161A]">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead className="bg-white/[0.04] text-[10px] font-bold uppercase text-[#94A3B8]">
                    <tr>
                      <th className="px-3 py-2">Friend</th>
                      <th className="px-3 py-2 text-center">Deposit</th>
                      <th className="px-3 py-2 text-center">1st Bet</th>
                      <th className="px-3 py-2 text-right">Reward</th>
                      <th className="px-3 py-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2A161A]">
                    {referralData.referrals.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 font-bold text-white">{r.username}</td>
                        <td className="px-3 py-2 text-center">
                          {r.hasDeposited ? (
                            <span className="text-emerald-400">✓</span>
                          ) : (
                            <span className="text-[#94A3B8]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {r.hasBet ? (
                            <span className="text-emerald-400">✓</span>
                          ) : (
                            <span className="text-[#94A3B8]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-300">
                          ₹{formatMoney(r.bonusAmount)}
                        </td>
                        <td className="px-3 py-2 text-center">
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
            </div>
          )}
        </section>
      )}

      {/* ── 5. ACCOUNT SECURITY SECTION ────────────────────────────────── */}
      {section === 'security' && (
        <div className="space-y-4">
          <section className="glass-card rounded-3xl p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-bold text-white">Change Password</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-white"
              >
                {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showPasswords ? 'Hide' : 'Show'}
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Current Password
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400/60"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    New Password
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400/60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Confirm New Password
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full rounded-xl border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400/60"
                  />
                </div>
              </div>

              {passError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{passError}</span>
                </div>
              )}

              {passSuccess && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{passSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={changingPass}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-5 py-2.5 text-xs font-extrabold text-[#06120D] shadow-emerald-sm transition hover:brightness-110 disabled:opacity-60"
              >
                {changingPass ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                Update Password
              </button>
            </form>
          </section>

          <section className="glass-card divide-y divide-white/[0.06] rounded-3xl">
            <div className="flex items-center justify-between p-4">
              <div className="flex items-center gap-3">
                {isConnected ? (
                  <Wifi className="h-5 w-5 text-emerald-400" />
                ) : (
                  <WifiOff className="h-5 w-5 text-amber-400" />
                )}
                <div>
                  <div className="text-sm font-bold text-white">Live Socket Connection</div>
                  <div className="text-xs text-slate-400">
                    {isConnected ? 'Authenticated room active' : 'Reconnecting...'}
                  </div>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isConnected
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {isConnected ? 'Online' : 'Offline'}
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleSound}
              className="flex w-full items-center justify-between p-4 text-left hover:bg-white/[0.02]"
            >
              <div className="flex items-center gap-3">
                {soundEnabled ? (
                  <Volume2 className="h-5 w-5 text-emerald-400" />
                ) : (
                  <VolumeX className="h-5 w-5 text-slate-400" />
                )}
                <div>
                  <div className="text-sm font-bold text-white">Sound Effects</div>
                  <div className="text-xs text-slate-400">Audio chime on wins &amp; credits</div>
                </div>
              </div>
              <div
                className={`flex h-6 w-11 items-center rounded-full p-0.5 transition ${
                  soundEnabled ? 'bg-emerald-500 justify-end' : 'bg-white/15 justify-start'
                }`}
              >
                <span className="h-5 w-5 rounded-full bg-white shadow" />
              </div>
            </button>

            <div className="p-4">
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/15 py-3 text-xs font-extrabold text-rose-200 transition hover:bg-rose-500/25"
              >
                <LogOut className="h-4 w-4" />
                Logout of PlayZone
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
