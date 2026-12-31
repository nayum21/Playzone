import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import {
  api,
  colourApi,
  createAuthenticatedSocket,
  formatMoney,
  playTone,
  walletApi,
} from './api/client';
import { GAMES } from './data/games';
import Header from './components/Header';
import BottomNav from './components/BottomNav';
import { IosInstallModal, usePwaInstall } from './components/InstallAppBanner';
import soundManager from './utils/soundManager';
import LobbyView from './components/LobbyView';
import ColourPredictionView from './components/ColourPredictionView';
import WalletView from './components/WalletView';
import UserPanelView from './components/UserPanelView';
import AdminPanelView from './components/admin/AdminPanelView';
import LoginScreen from './components/auth/LoginScreen';
import RegisterScreen from './components/auth/RegisterScreen';
import ComingSoonGameView from './components/games/ComingSoonGameView';
import DragonTigerGame from './components/games/DragonTigerGame';
import AndarBaharGame from './components/games/AndarBaharGame';
import MinesGame from './components/games/MinesGame';
import CoinFlipGame from './components/games/CoinFlipGame';
import SevenUpDownGame from './components/games/SevenUpDownGame';
import DiceGame from './components/games/DiceGame';
import AviatorGame from './components/games/AviatorGame';
import PlinkoGame from './components/games/PlinkoGame';
import LimboGame from './components/games/LimboGame';
import TeenPattiGame from './components/games/TeenPattiGame';
import RouletteGame from './components/games/RouletteGame';
import SpinWheelGame from './components/games/SpinWheelGame';
import TowerGame from './components/games/TowerGame';
import BaccaratGame from './components/games/BaccaratGame';
import BlackjackGame from './components/games/BlackjackGame';
import HiLoGame from './components/games/HiLoGame';
import KenoGame from './components/games/KenoGame';
import QuickLudoGame from './components/games/QuickLudoGame';
import SnakesLaddersGame from './components/games/SnakesLaddersGame';
import PenaltyShootoutGame from './components/games/PenaltyShootoutGame';
import CricketBbbGame from './components/games/CricketBbbGame';
import BalloonPopGame from './components/games/BalloonPopGame';
import ScratchCardsGame from './components/games/ScratchCardsGame';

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
    setLiveBalance,
    updateUser,
  } = useAuth();

  const [authView, setAuthView] = useState('login');
  const pwa = usePwaInstall();
  const [routePath, setRoutePath] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  // Wake up Render backend before the user taps their first bet
  useEffect(() => {
    api.get('/health', { timeout: 10000 }).catch(() => {});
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

  const navigate = useCallback((path) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoutePath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoutePath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => soundManager.subscribeSound(setSoundEnabled), []);

  // Preload & cache decoded AudioBuffers for the active game's sound pack on mount
  useEffect(() => {
    soundManager.preloadGameAudio(activeGameId);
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
    socket.on('wallet:update', (payload) => {
      if (mounted && typeof payload?.balance === 'number') {
        setLiveBalance(payload.balance);
      }
    });
    socket.on('roundId', (payload) => {
      if (!mounted) return;
      setColorGame((prev) => {
        if (prev.roundCode !== payload.roundCode || prev.roundId !== payload.roundId) {
          setMyColorBets([]);
        }
        return {
          ...prev,
          roundId: payload.roundId,
          roundCode: payload.roundCode,
          status: payload.status || 'open',
          locked: Boolean(payload.locked),
          secondsLeft: payload.secondsLeft ?? prev.secondsLeft,
          dbConnected: payload.dbConnected ?? prev.dbConnected,
        };
      });
    });
    socket.on('timer', (payload) => {
      if (!mounted) return;
      setColorGame((prev) => ({
        ...prev,
        roundId: payload.roundId ?? prev.roundId,
        roundCode: payload.roundCode ?? prev.roundCode,
        status: payload.status ?? prev.status,
        locked: Boolean(payload.locked),
        secondsLeft: payload.secondsLeft,
        onlinePlayers: payload.onlinePlayers ?? prev.onlinePlayers,
      }));
    });
    socket.on('roundResult', (payload) => {
      if (!mounted) return;
      setColorGame((prev) => ({
        ...prev,
        lastResult: {
          roundId: payload.roundId,
          roundCode: payload.roundCode,
          number: payload.number,
          colors: payload.colors,
          timestamp: payload.timestamp,
        },
        history: Array.isArray(payload.history) ? payload.history : prev.history,
      }));
    });
    socket.on('color:state', (snapshot) => {
      if (!mounted) return;
      setColorGame(snapshot);
    });
    socket.on('color:my_result', (summary) => {
      if (!mounted) return;
      refreshMyBets();
      if (summary.totalPayout > 0) {
        playTone('win', soundRef.current);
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

    return () => {
      mounted = false;
      socketRef.current = null;
      socket.disconnect();
    };
  }, [isAuthenticated, token, setLiveBalance, refreshMyBets, showToast]);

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

  const handleNavChange = useCallback((tab) => {
    setActiveTab(tab);
    setActiveGameId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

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

    const backToLobby = () => setActiveGameId(null);
    const sharedProps = {
      balance,
      onBack: backToLobby,
      onBalanceChange: setLiveBalance,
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
              if (typeof data.balance === 'number') setLiveBalance(data.balance);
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
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B0E14] text-slate-300">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
        <span className="mt-3 text-xs font-medium">Loading PlayZone...</span>
      </div>
    );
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

  // Role-protected /admin route
  if (routePath === '/admin') {
    if (user?.role !== 'admin') {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B0E14] px-4 text-center text-white">
          <div className="glass-card max-w-md rounded-3xl border-rose-500/30 p-7">
            <div className="text-4xl font-extrabold text-rose-400">403</div>
            <h1 className="mt-2 text-lg font-extrabold">Admin Access Required</h1>
            <p className="mt-1.5 text-xs text-slate-400">
              Your account does not have administrator privileges for PlayZone.
            </p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-5 py-2.5 text-xs font-extrabold text-[#06120D]"
            >
              Back to Lobby
            </button>
          </div>
        </div>
      );
    }
    return (
      <>
        {toast && (
          <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex justify-center px-4">
            <div
              className={`animate-fade-in-up inline-flex max-w-md items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold shadow-2xl backdrop-blur-xl ${
                toast.variant === 'error'
                  ? 'border-rose-400/40 bg-rose-950/90 text-rose-200'
                  : 'border-emerald-400/40 bg-[#072017]/90 text-emerald-200'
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
        <AdminPanelView
          socketRef={socketRef}
          currentUserId={user?.id}
          onBalanceSync={setLiveBalance}
          onExitAdmin={() => navigate('/')}
          onNotify={showToast}
        />
      </>
    );
  }

  const canUseDemoTopup = Boolean(features?.demoTopupEnabled && user?.role === 'admin');

  return (
    <div className="relative min-h-screen bg-[#0A0708] text-[#F8FAFC]">
      <div className="pointer-events-none fixed inset-0 bg-grid-pattern opacity-60" />
      <div className="pointer-events-none fixed -top-36 left-1/2 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-[#FF2E4D]/[0.14] blur-[130px]" />
      <div className="pointer-events-none fixed bottom-0 right-0 h-[320px] w-[360px] rounded-full bg-[#F97316]/[0.08] blur-[120px]" />

      <Header
        balance={balance}
        balanceBump={balanceBump}
        username={user?.username}
        isAdmin={user?.role === 'admin'}
        isConnected={isConnected}
        pwa={pwa}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        onLogoClick={() => handleNavChange('home')}
        onWalletClick={() => handleNavChange('wallet')}
        onProfileClick={() => handleNavChange('profile')}
        onAdminClick={() => navigate('/admin')}
        showDemoTopup={canUseDemoTopup}
        addingFunds={addingFunds}
        onDemoTopup={() => handleDemoTopup(1000)}
      />

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-[74px] z-[90] flex justify-center px-4">
          <div
            className={`modal-bounce-in inline-flex max-w-md items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold shadow-2xl backdrop-blur-xl ${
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

      <main className="relative z-10 mx-auto w-full max-w-6xl px-3.5 pb-28 pt-4 sm:px-5 sm:pt-6">
        {activeTab === 'home' && (
          <LobbyView
            username={user?.username}
            colorGame={colorGame}
            onSelectGame={handleSelectGame}
            pwa={pwa}
            showHero
          />
        )}

        {activeTab === 'games' && activeGameId && renderActiveGame()}

        {activeTab === 'games' && !activeGameId && (
          <LobbyView
            username={user?.username}
            colorGame={colorGame}
            onSelectGame={handleSelectGame}
            pwa={pwa}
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
            onLogout={() => {
              logout();
              setAuthView('login');
              setActiveTab('home');
              setActiveGameId(null);
            }}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onChange={handleNavChange} />
      <IosInstallModal
        open={pwa.iosGuideOpen}
        isIos={pwa.isIos}
        onClose={() => pwa.setIosGuideOpen(false)}
      />
    </div>
  );
}
