import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Loader2, Headphones } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import {
  api,
  appConfigApi,
  colourApi,
  createAuthenticatedSocket,
  formatMoney,
  notificationsApi,
  playTone,
  walletApi,
} from './api/client';
import { GAMES } from './data/games';
import Header from './components/Header';
import BottomNav from './components/BottomNav';
import DesktopSidebar from './components/DesktopSidebar';
import NotificationsDrawer from './components/NotificationsDrawer';
import LegalModal from './components/LegalModal';
import SplashScreen from './components/SplashScreen';
import SupportModal, { DEFAULT_SUPPORT, normalizeSupportConfig } from './components/SupportModal';
import ParticleCanvas from './components/games/ParticleCanvas';
import { IosInstallModal, usePwaInstall } from './components/InstallAppBanner';
import soundManager from './utils/soundManager';
import { feedbackWin } from './utils/gameMotion';
import LobbyView from './components/LobbyView';
const ColourPredictionView = lazy(() => import('./components/ColourPredictionView'));
import WalletView from './components/WalletView';
import UserPanelView from './components/UserPanelView';
import LoginScreen from './components/auth/LoginScreen';
import RegisterScreen from './components/auth/RegisterScreen';
const ComingSoonGameView = lazy(() => import('./components/games/ComingSoonGameView'));
const DragonTigerGame = lazy(() => import('./components/games/DragonTigerGame'));
const AndarBaharGame = lazy(() => import('./components/games/AndarBaharGame'));
const MinesGame = lazy(() => import('./components/games/MinesGame'));
const CoinFlipGame = lazy(() => import('./components/games/CoinFlipGame'));
const SevenUpDownGame = lazy(() => import('./components/games/SevenUpDownGame'));
const DiceGame = lazy(() => import('./components/games/DiceGame'));
const AviatorGame = lazy(() => import('./components/games/AviatorGame'));
const PlinkoGame = lazy(() => import('./components/games/PlinkoGame'));
const LimboGame = lazy(() => import('./components/games/LimboGame'));
const TeenPattiGame = lazy(() => import('./components/games/TeenPattiGame'));
const RouletteGame = lazy(() => import('./components/games/RouletteGame'));
const SpinWheelGame = lazy(() => import('./components/games/SpinWheelGame'));
const TowerGame = lazy(() => import('./components/games/TowerGame'));
const BaccaratGame = lazy(() => import('./components/games/BaccaratGame'));
const BlackjackGame = lazy(() => import('./components/games/BlackjackGame'));
const HiLoGame = lazy(() => import('./components/games/HiLoGame'));
const KenoGame = lazy(() => import('./components/games/KenoGame'));
const QuickLudoGame = lazy(() => import('./components/games/QuickLudoGame'));
const SnakesLaddersGame = lazy(() => import('./components/games/SnakesLaddersGame'));
const PenaltyShootoutGame = lazy(() => import('./components/games/PenaltyShootoutGame'));
const CricketBbbGame = lazy(() => import('./components/games/CricketBbbGame'));
const BalloonPopGame = lazy(() => import('./components/games/BalloonPopGame'));
const ScratchCardsGame = lazy(() => import('./components/games/ScratchCardsGame'));

const INITIAL_COLOR_GAME = {
  roundId: null,
  roundCode: '—',
  status: 'open',
  locked: false,
  secondsLeft: 60,
  roundDuration: 60,
  lockAtSeconds: 5,
  lastResult: null,
  history: [],
  onlinePlayers: 128,
  dbConnected: true,
};

export default function App() {
  const {
    token,
    user,
    balance,
    features,
    initializing,
    isAuthenticated,
    applySession,
    logout,
    refreshBalance,
    setLiveBalance,
    updateUser,
  } = useAuth();

  const [authView, setAuthView] = useState('login');
  const pwa = usePwaInstall();
  const [apkConfig, setApkConfig] = useState({
    apk_download_enabled: false,
    apk_download_url: '',
    app_version: 'v1.0.0',
  });
  const [supportConfig, setSupportConfig] = useState(DEFAULT_SUPPORT);
  const [supportOpen, setSupportOpen] = useState(false);
  const [legalState, setLegalState] = useState({ open: false, tab: 'terms' });
  const [minSplashDone, setMinSplashDone] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setMinSplashDone(true), 650);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!initializing && minSplashDone) {
      const t = setTimeout(() => setShowSplash(false), 320);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [initializing, minSplashDone]);

  // In-app Notifications & Reminders
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  // Wake up Render backend & hydrate live APK download + support config from PostgreSQL
  useEffect(() => {
    api.get('/health', { timeout: 10000 }).catch(() => {});
    appConfigApi
      .get()
      .then((cfg) => {
        if (cfg && typeof cfg === 'object') {
          setApkConfig(cfg);
          if (cfg.support && typeof cfg.support === 'object') {
            setSupportConfig(cfg.support);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Capture ?ref=CODE from invite link and persist for signup
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const refParam = (params.get('ref') || '').trim().toUpperCase();
    if (refParam && /^[A-Z0-9-]{4,20}$/.test(refParam)) {
      try {
        localStorage.setItem('playzone_ref_code', refParam);
      } catch {
        // ignore storage errors
      }
      if (!isAuthenticated) {
        setAuthView('register');
      }
    }
  }, [isAuthenticated]);
  const [activeTab, setActiveTab] = useState('home');
  const [activeGameId, setActiveGameId] = useState(null);

  const [colorGame, setColorGame] = useState(INITIAL_COLOR_GAME);
  const [myColorBets, setMyColorBets] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [balanceBump, setBalanceBump] = useState(false);
  const [addingFunds, setAddingFunds] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => soundManager.isSoundEnabled());
  const [toast, setToast] = useState(null);

  const prevBalanceRef = useRef(balance);
  const soundRef = useRef(soundEnabled);
  const toastTimerRef = useRef(null);
  const socketRef = useRef(null);
  const colorGameRef = useRef(INITIAL_COLOR_GAME);
  const activeTabRef = useRef(activeTab);
  const activeGameIdRef = useRef(activeGameId);

  useEffect(() => {
    activeTabRef.current = activeTab;
    activeGameIdRef.current = activeGameId;
    // Sync latest buffered Colour Prediction snapshot when returning to Lobby or Colour Prediction
    if (
      activeTab === 'home' ||
      (activeTab === 'games' && (!activeGameId || activeGameId === 'colour_prediction'))
    ) {
      setColorGame(colorGameRef.current);
    }
  }, [activeTab, activeGameId]);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => soundManager.subscribeSound(setSoundEnabled), []);

  // Lazy-load ONLY the opened game's audio pack on mount (never preload all on startup)
  useEffect(() => {
    if (activeGameId) {
      soundManager.preloadGameAudio(activeGameId);
    }
  }, [activeGameId]);

  const handleToggleSound = useCallback(() => {
    const next = soundManager.toggleSound();
    setSoundEnabled(next);
    if (next) soundManager.ui.click();
  }, []);

  useEffect(() => {
    if (balance !== prevBalanceRef.current) {
      prevBalanceRef.current = balance;
      setBalanceBump(true);
      const t = setTimeout(() => setBalanceBump(false), 500);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [balance]);

  const showToast = useCallback((message, variant = 'success') => {
    setToast({ message, variant, id: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const loadNotifications = useCallback(async () => {
    setNotificationsLoading(true);
    try {
      const data = await notificationsApi.list(40);
      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount || 0));
    } catch {
      // silent on background refresh
    } finally {
      setNotificationsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    loadNotifications();
  }, [isAuthenticated, loadNotifications]);

  const handleMarkNotificationRead = useCallback(
    async (id) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await notificationsApi.markRead(id);
      } catch {
        loadNotifications();
      }
    },
    [loadNotifications]
  );

  const handleMarkAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      await notificationsApi.markAllRead();
      showToast('All reminders marked as read.', 'info');
    } catch {
      loadNotifications();
    }
  }, [loadNotifications, showToast]);

  const refreshMyBets = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const data = await colourApi.getMyBets();
      setMyColorBets(data.bets || []);
    } catch {
      // Ignore transient errors
    }
  }, [isAuthenticated]);

  // Authenticated Socket.io & live Colour Prediction sync
  useEffect(() => {
    if (!isAuthenticated || !token) {
      setIsConnected(false);
      setMyColorBets([]);
      return undefined;
    }

    let mounted = true;

    colourApi
      .getState()
      .then((data) => {
        if (mounted) setColorGame(data);
      })
      .catch(() => {});

    refreshMyBets();

    const socket = createAuthenticatedSocket(token);
    socketRef.current = socket;

    socket.on('connect', () => {
      if (mounted) setIsConnected(true);
    });
    socket.on('disconnect', () => {
      if (mounted) setIsConnected(false);
    });
    socket.on('notification:new', (notif) => {
      if (!mounted || !notif || !notif.id) return;
      setNotifications((prev) => [
        {
          id: notif.id,
          title: notif.title,
          message: notif.message,
          type: notif.type || 'reminder',
          isBroadcast: Boolean(notif.isBroadcast),
          isRead: false,
          createdAt: notif.created_at || new Date().toISOString(),
        },
        ...prev.filter((p) => p.id !== notif.id),
      ]);
      setUnreadCount((c) => c + 1);
      showToast(notif.title || 'New reminder received!', 'info');
    });
    socket.on('wallet:update', (payload) => {
      const next = Number(payload?.balance);
      if (mounted && Number.isFinite(next)) {
        setLiveBalance(next);
      }
    });
    const shouldPaintColorTick = () =>
      activeTabRef.current === 'home' ||
      (activeTabRef.current === 'games' &&
        (!activeGameIdRef.current || activeGameIdRef.current === 'colour_prediction'));

    socket.on('roundId', (payload) => {
      if (!mounted) return;
      const prev = colorGameRef.current;
      if (prev.roundCode !== payload.roundCode || prev.roundId !== payload.roundId) {
        setMyColorBets([]);
      }
      const next = {
        ...prev,
        roundId: payload.roundId,
        roundCode: payload.roundCode,
        status: payload.status || 'open',
        locked: Boolean(payload.locked),
        secondsLeft: payload.secondsLeft ?? prev.secondsLeft,
        dbConnected: payload.dbConnected ?? prev.dbConnected,
      };
      colorGameRef.current = next;
      if (shouldPaintColorTick()) setColorGame(next);
    });
    socket.on('timer', (payload) => {
      if (!mounted) return;
      const prev = colorGameRef.current;
      const next = {
        ...prev,
        roundId: payload.roundId ?? prev.roundId,
        roundCode: payload.roundCode ?? prev.roundCode,
        status: payload.status ?? prev.status,
        locked: Boolean(payload.locked),
        secondsLeft: payload.secondsLeft,
        onlinePlayers: payload.onlinePlayers ?? prev.onlinePlayers,
      };
      colorGameRef.current = next;
      // Avoid re-rendering App + active game every 1s when playing another game
      if (shouldPaintColorTick()) setColorGame(next);
    });
    socket.on('roundResult', (payload) => {
      if (!mounted) return;
      const prev = colorGameRef.current;
      const next = {
        ...prev,
        lastResult: {
          roundId: payload.roundId,
          roundCode: payload.roundCode,
          number: payload.number,
          colors: payload.colors,
          timestamp: payload.timestamp,
        },
        history: Array.isArray(payload.history) ? payload.history : prev.history,
      };
      colorGameRef.current = next;
      if (shouldPaintColorTick()) setColorGame(next);
    });
    socket.on('color:state', (snapshot) => {
      if (!mounted) return;
      colorGameRef.current = snapshot;
      if (shouldPaintColorTick()) setColorGame(snapshot);
    });
    socket.on('color:my_result', (summary) => {
      if (!mounted) return;
      if (summary?.balance !== undefined && summary?.balance !== null) {
        const next = Number(summary.balance);
        if (Number.isFinite(next)) setLiveBalance(next);
      }
      refreshBalance().catch(() => {});
      refreshMyBets();
      if (summary.totalPayout > 0) {
        playTone('win', soundRef.current);
        feedbackWin(summary.totalPayout >= 250);
        showToast(
          `Won +${formatMoney(summary.totalPayout)}! Round hit ${summary.number} (${(summary.colors || []).join(' + ')})`,
          'success'
        );
      } else {
        showToast(
          `Round #${summary.roundCode} hit ${summary.number} (${(summary.colors || []).join(' + ')})`,
          'info'
        );
      }
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshBalance().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      socketRef.current = null;
      socket.disconnect();
    };
  }, [isAuthenticated, token, setLiveBalance, refreshBalance, refreshMyBets, showToast]);

  const handleDemoTopup = useCallback(
    async (amount = 1000) => {
      setAddingFunds(true);
      try {
        const res = await walletApi.demoTopup(amount);
        setLiveBalance(res.balance);
        playTone('coin', soundRef.current);
        showToast(`+${formatMoney(amount)} test credit added.`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        setAddingFunds(false);
      }
    },
    [setLiveBalance, showToast]
  );

  const handleSelectGame = useCallback((game) => {
    if (!game) return;
    setActiveGameId(game.id);
    setActiveTab('games');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleNavChange = useCallback(
    (tab) => {
      setActiveTab(tab);
      setActiveGameId(null);
      if (tab === 'home' || tab === 'wallet' || tab === 'profile') {
        refreshBalance().catch(() => {});
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [refreshBalance]
  );

  const handleAuthSuccess = useCallback(
    (data) => {
      applySession(data);
      setActiveTab('home');
      setActiveGameId(null);
      showToast(`Welcome, ${data.user?.username || 'Player'}!`, 'success');
    },
    [applySession, showToast]
  );

  function renderActiveGame() {
    const gameMeta = GAMES.find((g) => g.id === activeGameId);
    if (!gameMeta) return null;

    const backToLobby = () => {
      setActiveGameId(null);
      refreshBalance().catch(() => {});
    };
    const safeBalanceChange = (nextVal) => {
      const numeric = Number(nextVal);
      if (Number.isFinite(numeric)) setLiveBalance(numeric);
    };
    const sharedProps = {
      balance,
      socketRef,
      onBack: backToLobby,
      onBalanceChange: safeBalanceChange,
      onNotify: showToast,
      soundEnabled,
    };

    switch (gameMeta.id) {
      case 'colour_prediction':
        return (
          <ColourPredictionView
            gameState={colorGame}
            myBets={myColorBets}
            walletBalance={balance}
            onBack={backToLobby}
            onNotify={showToast}
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            onOptimisticBet={({ tempBet, stake }) => {
              setLiveBalance(Math.max(0, Math.round((balance - stake) * 100) / 100));
              setMyColorBets((prev) => [tempBet, ...prev]);
            }}
            onBetRollback={({ tempId, prevBalance }) => {
              setLiveBalance(prevBalance);
              setMyColorBets((prev) => prev.filter((b) => b.id !== tempId));
            }}
            onBetPlaced={(data, tempId) => {
              if (Number.isFinite(Number(data?.balance))) setLiveBalance(Number(data.balance));
              if (data.bet) {
                setMyColorBets((prev) => {
                  const replaced = prev.map((b) => (b.id === tempId ? data.bet : b));
                  return replaced.some((b) => b.id === data.bet.id)
                    ? replaced
                    : [data.bet, ...prev.filter((b) => b.id !== tempId)];
                });
              }
            }}
          />
        );
      case 'dragon_tiger':
        return <DragonTigerGame {...sharedProps} />;
      case 'andar_bahar':
        return <AndarBaharGame {...sharedProps} />;
      case 'mines':
        return <MinesGame {...sharedProps} />;
      case 'coin_flip':
        return <CoinFlipGame {...sharedProps} />;
      case 'seven_up_down':
        return <SevenUpDownGame {...sharedProps} />;
      case 'dice':
        return <DiceGame {...sharedProps} />;
      case 'aviator':
        return <AviatorGame {...sharedProps} />;
      case 'plinko':
        return <PlinkoGame {...sharedProps} />;
      case 'limbo':
        return <LimboGame {...sharedProps} />;
      case 'teen_patti':
        return <TeenPattiGame {...sharedProps} />;
      case 'roulette':
        return <RouletteGame {...sharedProps} />;
      case 'spin_wheel':
        return <SpinWheelGame {...sharedProps} />;
      case 'tower':
        return <TowerGame {...sharedProps} />;
      case 'baccarat':
        return <BaccaratGame {...sharedProps} />;
      case 'blackjack':
        return <BlackjackGame {...sharedProps} />;
      case 'hi_lo':
        return <HiLoGame {...sharedProps} />;
      case 'keno':
        return <KenoGame {...sharedProps} />;
      case 'quick_ludo':
        return <QuickLudoGame {...sharedProps} />;
      case 'snakes_ladders':
        return <SnakesLaddersGame {...sharedProps} />;
      case 'penalty_shootout':
        return <PenaltyShootoutGame {...sharedProps} />;
      case 'cricket_bbb':
        return <CricketBbbGame {...sharedProps} />;
      case 'balloon_pop':
        return <BalloonPopGame {...sharedProps} />;
      case 'scratch_cards':
        return <ScratchCardsGame {...sharedProps} />;
      default:
        return (
          <ComingSoonGameView
            game={gameMeta}
            onBack={backToLobby}
            onLaunchGame={handleSelectGame}
          />
        );
    }
  }

  if (initializing) {
    return <SplashScreen fading={false} />;
  }

  if (!isAuthenticated) {
    if (authView === 'register') {
      return (
        <RegisterScreen
          onSuccess={handleAuthSuccess}
          onSwitchToLogin={() => setAuthView('login')}
        />
      );
    }
    return (
      <LoginScreen
        onSuccess={handleAuthSuccess}
        onSwitchToRegister={() => setAuthView('register')}
      />
    );
  }

  const canUseDemoTopup = Boolean(features?.demoTopupEnabled && user?.role === 'admin');
  const isPlayingGame = activeTab === 'games' && Boolean(activeGameId);
  const normalizedSupport = normalizeSupportConfig(supportConfig);
  const currentGameMeta = activeGameId ? GAMES.find((g) => g.id === activeGameId) : null;
  const pageTitle =
    activeTab === 'games' && currentGameMeta
      ? currentGameMeta.title
      : activeTab === 'games'
        ? 'All Games'
        : activeTab === 'wallet'
          ? 'Wallet & Deposits'
          : activeTab === 'profile'
            ? 'Profile & Settings'
            : 'Lobby';

  const handleLogoutAction = () => {
    logout();
    setAuthView('login');
    setActiveTab('home');
    setActiveGameId(null);
  };

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden bg-[#0D1017] text-[#F1F5F9] lg:flex">
      <DesktopSidebar
        activeTab={activeTab}
        activeGameId={activeGameId}
        isConnected={isConnected}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        onChangeTab={handleNavChange}
        onSelectGame={handleSelectGame}
        onOpenSupport={() => setSupportOpen(true)}
        onLogout={handleLogoutAction}
        pwa={pwa}
        apkConfig={apkConfig}
      />

      <div className="min-w-0 flex-1">
        <Header
          balance={balance}
          balanceBump={balanceBump}
          pageTitle={pageTitle}
          username={user?.username}
          isConnected={isConnected}
          pwa={pwa}
          soundEnabled={soundEnabled}
          onToggleSound={handleToggleSound}
          unreadCount={unreadCount}
          onNotificationsClick={() => {
            setNotificationsOpen(true);
            loadNotifications();
          }}
          onLogoClick={() => handleNavChange('home')}
          onWalletClick={() => handleNavChange('wallet')}
          onProfileClick={() => handleNavChange('profile')}
          showDemoTopup={canUseDemoTopup}
          addingFunds={addingFunds}
          onDemoTopup={() => handleDemoTopup(1000)}
        />

        {toast && (
          <div className="pointer-events-none fixed inset-x-0 top-[68px] z-[90] flex justify-center px-4">
            <div
              className={`modal-bounce-in inline-flex max-w-md items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold shadow-2xl ${
                toast.variant === 'error'
                  ? 'border-[#FF2E4D]/50 bg-[#2A0E14]/95 text-rose-200 shadow-crimson-sm'
                  : toast.variant === 'info'
                    ? 'border-[#F97316]/40 bg-[#24130D]/95 text-orange-200'
                    : 'border-emerald-400/45 bg-[#072017]/95 text-emerald-200'
              }`}
            >
              {toast.variant === 'error' ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <span>{toast.message}</span>
            </div>
          </div>
        )}

        <main className="relative z-10 mx-auto w-full max-w-[1440px] px-3 pb-28 pt-4 sm:px-6 sm:pt-5 lg:px-8 lg:pb-10 lg:pt-6">
          {activeTab === 'home' && (
            <LobbyView
              username={user?.username}
              colorGame={colorGame}
              onSelectGame={handleSelectGame}
              onOpenWallet={() => handleNavChange('wallet')}
              onOpenProfile={() => handleNavChange('profile')}
              onOpenSupport={() => setSupportOpen(true)}
              pwa={pwa}
              apkConfig={apkConfig}
              showHero
            />
          )}

          {activeTab === 'games' && activeGameId && (
            <Suspense
              fallback={
                <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-white/[0.06] bg-[#121721] text-slate-400">
                  <Loader2 className="h-6 w-6 animate-spin text-[#10B981]" />
                  <span className="mt-2.5 text-xs font-medium">Loading game arena...</span>
                </div>
              }
            >
              {renderActiveGame()}
            </Suspense>
          )}

          {activeTab === 'games' && !activeGameId && (
            <LobbyView
              username={user?.username}
              colorGame={colorGame}
              onSelectGame={handleSelectGame}
              pwa={pwa}
              apkConfig={apkConfig}
              showHero={false}
            />
          )}

          {activeTab === 'wallet' && (
            <WalletView
              balance={balance}
              showDemoTopup={canUseDemoTopup}
              addingFunds={addingFunds}
              onDemoTopup={handleDemoTopup}
              onBalanceSync={setLiveBalance}
              onNotify={showToast}
            />
          )}

          {activeTab === 'profile' && (
            <UserPanelView
              user={user}
              balance={balance}
              showDemoTopup={canUseDemoTopup}
              addingFunds={addingFunds}
              soundEnabled={soundEnabled}
              isConnected={isConnected}
              onToggleSound={handleToggleSound}
              onDemoTopup={handleDemoTopup}
              onBalanceSync={setLiveBalance}
              onUserUpdated={updateUser}
              onNotify={showToast}
              pwa={pwa}
              apkConfig={apkConfig}
              supportConfig={supportConfig}
              onOpenSupport={() => setSupportOpen(true)}
              onLogout={handleLogoutAction}
            />
          )}

          {/* Compact Footer Support Strip (hidden during active gameplay) */}
          {!isPlayingGame && (
            <footer className="mt-8 border-t border-white/[0.06] pt-5 text-xs text-[#64748B]">
              <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <span className="font-bold text-[#94A3B8]">Need help?</span>{' '}
                  <span>Support Timings: {normalizedSupport.timings}</span>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                    {[
                      { id: 'terms', label: 'Terms' },
                      { id: 'privacy', label: 'Privacy Policy' },
                      { id: 'responsible', label: '18+ Responsible Gaming' },
                      { id: 'refunds', label: 'Withdrawal Rules' },
                    ].map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setLegalState({ open: true, tab: l.id })}
                        className="text-[#64748B] transition hover:text-[#F1F5F9]"
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={normalizedSupport.whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-emerald-400 hover:text-emerald-300"
                  >
                    WhatsApp Chat
                  </a>
                  <a
                    href={normalizedSupport.mailtoHref}
                    className="font-semibold text-[#94A3B8] hover:text-white"
                  >
                    {normalizedSupport.email}
                  </a>
                  <button
                    type="button"
                    onClick={() => setSupportOpen(true)}
                    className="rounded-lg border border-white/10 bg-[#161B24] px-2.5 py-1 font-semibold text-[#F1F5F9] hover:border-white/25"
                  >
                    Support
                  </button>
                </div>
              </div>
            </footer>
          )}
        </main>
      </div>

      {/* Floating Help Button (desktop only — mobile uses Hero quick pill, Profile & Footer so zero cards are covered) */}
      {!isPlayingGame && (
        <button
          type="button"
          onClick={() => setSupportOpen(true)}
          aria-label="Open Customer Support"
          title="Customer Support"
          className="fixed bottom-6 right-6 z-30 hidden h-11 w-11 items-center justify-center rounded-full border border-emerald-400/35 bg-[#121721]/95 text-emerald-400 shadow-lg transition hover:scale-105 hover:bg-emerald-500 hover:text-[#042416] active:scale-95 lg:inline-flex"
        >
          <Headphones className="h-5 w-5" />
        </button>
      )}

      <BottomNav activeTab={activeTab} onChange={handleNavChange} />
      <ParticleCanvas />
      <SupportModal
        open={supportOpen}
        supportConfig={supportConfig}
        socketRef={socketRef}
        onClose={() => setSupportOpen(false)}
        onNotify={showToast}
      />
      <NotificationsDrawer
        open={notificationsOpen}
        notifications={notifications}
        unreadCount={unreadCount}
        loading={notificationsLoading}
        onClose={() => setNotificationsOpen(false)}
        onMarkRead={handleMarkNotificationRead}
        onMarkAllRead={handleMarkAllRead}
      />
      <LegalModal
        open={legalState.open}
        initialTab={legalState.tab}
        onClose={() => setLegalState((s) => ({ ...s, open: false }))}
      />
      <IosInstallModal
        open={pwa.iosGuideOpen}
        isIos={pwa.isIos}
        onClose={() => pwa.setIosGuideOpen(false)}
      />
      {showSplash && <SplashScreen fading={minSplashDone && !initializing} />}
    </div>
  );
}
