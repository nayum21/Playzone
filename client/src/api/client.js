import axios from 'axios';
import { io } from 'socket.io-client';

const TOKEN_STORAGE_KEY = 'playzone_jwt';
// Use VITE_API_URL in production; fall back to http://<hostname>:5000 for local/LAN testing
const DEFAULT_LOCAL_API =
  typeof window !== 'undefined'
    ? `http://${window.location.hostname}:5000`
    : 'http://localhost:5000';
const RAW_API_ORIGIN = (import.meta.env.VITE_API_URL || DEFAULT_LOCAL_API)
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '');

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (e.g. restricted browsing mode)
  }
}

export const api = axios.create({
  baseURL: RAW_API_ORIGIN ? `${RAW_API_ORIGIN}/api` : '/api',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach Bearer JWT token automatically
api.interceptors.request.use(
  (config) => {
    const token = getStoredToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: normalize errors & clear invalid sessions on 401
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const reqUrl = String(error.config?.url || '');
    const isAuthAttempt =
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/register') ||
      reqUrl.includes('/auth/verify-otp') ||
      reqUrl.includes('/auth/send-otp');

    if (status === 401 && !isAuthAttempt) {
      setStoredToken(null);
      if (typeof unauthorizedHandler === 'function') {
        unauthorizedHandler();
      }
    }

    const message =
      error.response?.data?.error ||
      (error.code === 'ECONNABORTED'
        ? 'Request timed out. Please try again.'
        : 'Network error. Please check if the server is running.');

    const normalized = new Error(message);
    normalized.status = status;
    normalized.data = error.response?.data;
    return Promise.reject(normalized);
  }
);

// Socket.io factory with JWT handshake auth
export function createAuthenticatedSocket(token) {
  return io(RAW_API_ORIGIN || undefined, {
    transports: ['websocket', 'polling'],
    auth: token ? { token } : undefined,
    reconnectionAttempts: 10,
    reconnectionDelay: 1200,
  });
}

// Auth API helpers
export const authApi = {
  getConfig: () => api.get('/auth/config').then((r) => r.data),
  sendOtp: (payload) => api.post('/auth/send-otp', payload).then((r) => r.data),
  verifyOtp: (payload) => api.post('/auth/verify-otp', payload).then((r) => r.data),
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data),
};

// Admin Panel API helpers (role='admin' required)
export const adminApi = {
  getOverview: () => api.get('/admin/overview').then((r) => r.data),
  getColourState: () => api.get('/admin/games/colour-prediction').then((r) => r.data),
  setColourOverride: (payload) =>
    api.post('/admin/games/colour-prediction/override', payload).then((r) => r.data),
  updateColourSettings: (payload) =>
    api.patch('/admin/games/colour-prediction/settings', payload).then((r) => r.data),
  getGameSettings: () => api.get('/admin/games/settings').then((r) => r.data),
  setGameStatus: (gameId, payload) =>
    api
      .patch(
        `/admin/games/${gameId}/status`,
        typeof payload === 'boolean' ? { paused: payload } : payload
      )
      .then((r) => r.data),
  bulkUpdateGameSettings: (payload) =>
    api.patch('/admin/games/settings/bulk', payload).then((r) => r.data),
  getRounds: (params = {}) => api.get('/admin/games/rounds', { params }).then((r) => r.data),
  getUsers: (params = {}) => api.get('/admin/users', { params }).then((r) => r.data),
  adjustUserWallet: (userId, payload) =>
    api.post(`/admin/users/${userId}/wallet`, payload).then((r) => r.data),
  setUserStatus: (userId, isBanned) =>
    api.patch(`/admin/users/${userId}/status`, { isBanned }).then((r) => r.data),
  getTransactions: (params = {}) =>
    api.get('/admin/transactions', { params }).then((r) => r.data),
  reviewTransaction: (txId, decision) =>
    api.post(`/admin/transactions/${txId}/review`, { decision }).then((r) => r.data),
  getBets: (params = {}) => api.get('/admin/bets', { params }).then((r) => r.data),
  // Manual UPI / QR Payments Admin
  getPaymentSettings: () => api.get('/admin/payments/settings').then((r) => r.data),
  updatePaymentSettings: (payload) =>
    api.patch('/admin/payments/settings', payload).then((r) => r.data),
  getDepositRequests: (params = {}) =>
    api.get('/admin/payments/deposits', { params }).then((r) => r.data),
  reviewDepositRequest: (id, payload) =>
    api.post(`/admin/payments/deposits/${id}/review`, payload).then((r) => r.data),
  getWithdrawalRequests: (params = {}) =>
    api.get('/admin/payments/withdrawals', { params }).then((r) => r.data),
  reviewWithdrawalRequest: (id, payload) =>
    api.post(`/admin/payments/withdrawals/${id}/review`, payload).then((r) => r.data),
  // Referrals Admin
  getReferrals: () => api.get('/admin/referrals').then((r) => r.data),
  updateReferralSettings: (payload) =>
    api.patch('/admin/referrals/settings', payload).then((r) => r.data),
  // Persistent App Settings (`app_settings` table)
  getAppSettings: () => api.get('/admin/app-settings').then((r) => r.data),
  updateAppSetting: (key, value) =>
    api.patch(`/admin/app-settings/${encodeURIComponent(key)}`, { value }).then((r) => r.data),
  // Live Synchronized Table Timers & Modes
  getLiveTables: () => api.get('/admin/live-tables').then((r) => r.data),
  updateLiveTableConfig: (gameKey, payload) =>
    api.patch(`/admin/live-tables/${encodeURIComponent(gameKey)}/config`, payload).then((r) => r.data),
  overrideLiveTableResult: (gameKey, selection) =>
    api.post(`/admin/live-tables/${encodeURIComponent(gameKey)}/override`, { selection }).then((r) => r.data),
  forceLiveTableNextRound: (gameKey) =>
    api.post(`/admin/live-tables/${encodeURIComponent(gameKey)}/next-round`).then((r) => r.data),
  getAuditLogs: (limit = 50) =>
    api.get('/admin/audit-logs', { params: { limit } }).then((r) => r.data),
  // Central 24-Game Registry Control (`game_configs` table)
  getGameConfigs: () => api.get('/admin/game-configs').then((r) => r.data),
  updateGameConfig: (gameId, payload) =>
    api.patch(`/admin/game-configs/${encodeURIComponent(gameId)}`, payload).then((r) => r.data),
  bulkSaveGameConfigs: (games) =>
    api.put('/admin/game-configs/bulk', { games }).then((r) => r.data),
  // App Download / APK Config
  getAppDownload: () => api.get('/admin/app-download').then((r) => r.data),
  updateAppDownload: (payload) => api.patch('/admin/app-download', payload).then((r) => r.data),
};

// Public read-only App Download / APK Config
export const appConfigApi = {
  get: () => api.get('/app-config').then((r) => r.data),
};

// Live Synchronized Table Games API helpers
export const liveApi = {
  getGames: () => api.get('/live/games').then((r) => r.data),
  getState: (gameKey) => api.get(`/live/${encodeURIComponent(gameKey)}/state`).then((r) => r.data),
  getMyBets: (gameKey) =>
    api.get(`/live/${encodeURIComponent(gameKey)}/my-bets`).then((r) => r.data),
  placeBet: (gameKey, payload) =>
    api.post(`/live/${encodeURIComponent(gameKey)}/bet`, payload).then((r) => r.data),
};

// User UPI / QR Payments API helpers
export const paymentsApi = {
  getSettings: () => api.get('/payments/settings').then((r) => r.data),
  submitDeposit: (payload) => api.post('/payments/deposits', payload).then((r) => r.data),
  getDeposits: () => api.get('/payments/deposits').then((r) => r.data),
  submitWithdrawal: (payload) => api.post('/payments/withdrawals', payload).then((r) => r.data),
  getWithdrawals: () => api.get('/payments/withdrawals').then((r) => r.data),
};

// User Panel API helpers
export const userApi = {
  getProfile: () => api.get('/user/profile').then((r) => r.data),
  updateProfile: (payload) => api.patch('/user/profile', payload).then((r) => r.data),
  changePassword: (payload) => api.post('/user/change-password', payload).then((r) => r.data),
  getBets: (params = {}) => api.get('/user/bets', { params }).then((r) => r.data),
  getReferral: () => api.get('/user/referral').then((r) => r.data),
};

// Wallet API helpers
export const walletApi = {
  getBalance: () => api.get('/wallet/balance').then((r) => r.data),
  getTransactions: (params = {}) =>
    api.get('/wallet/transactions', { params }).then((r) => r.data),
  demoTopup: (amount = 1000) =>
    api.post('/wallet/demo-topup', { amount }).then((r) => r.data),
};

// Unified 24-Game Play API helpers
export const playApi = {
  getCatalog: () => api.get('/play/catalog').then((r) => r.data),
  getHistory: (gameType, limit = 15) =>
    api.get(`/play/${gameType}/history`, { params: { limit } }).then((r) => r.data),
  coinFlip: (payload) => api.post('/play/coin-flip', payload).then((r) => r.data),
  sevenUpDown: (payload) => api.post('/play/seven-up-down', payload).then((r) => r.data),
  dice: (payload) => api.post('/play/dice', payload).then((r) => r.data),
  dragonTiger: (payload) => api.post('/play/dragon-tiger', payload).then((r) => r.data),
  andarBahar: (payload) => api.post('/play/andar-bahar', payload).then((r) => r.data),
  minesActive: () => api.get('/play/mines/active').then((r) => r.data),
  minesStart: (payload) => api.post('/play/mines/start', payload).then((r) => r.data),
  minesReveal: (payload) => api.post('/play/mines/reveal', payload).then((r) => r.data),
  minesCashout: (payload) => api.post('/play/mines/cashout', payload).then((r) => r.data),
  // Batch 2
  aviatorActive: () => api.get('/play/aviator/active').then((r) => r.data),
  aviatorStart: (payload) => api.post('/play/aviator/start', payload).then((r) => r.data),
  aviatorCheck: (payload) => api.post('/play/aviator/check', payload).then((r) => r.data),
  aviatorCashout: (payload) => api.post('/play/aviator/cashout', payload).then((r) => r.data),
  plinko: (payload) => api.post('/play/plinko', payload).then((r) => r.data),
  limbo: (payload) => api.post('/play/limbo', payload).then((r) => r.data),
  teenPatti: (payload) => api.post('/play/teen-patti', payload).then((r) => r.data),
  roulette: (payload) => api.post('/play/roulette', payload).then((r) => r.data),
  spinWheel: (payload) => api.post('/play/spin-wheel', payload).then((r) => r.data),
  // Batch 3
  towerActive: () => api.get('/play/tower/active').then((r) => r.data),
  towerStart: (payload) => api.post('/play/tower/start', payload).then((r) => r.data),
  towerClimb: (payload) => api.post('/play/tower/climb', payload).then((r) => r.data),
  towerCashout: (payload) => api.post('/play/tower/cashout', payload).then((r) => r.data),
  baccarat: (payload) => api.post('/play/baccarat', payload).then((r) => r.data),
  blackjackActive: () => api.get('/play/blackjack/active').then((r) => r.data),
  blackjackStart: (payload) => api.post('/play/blackjack/start', payload).then((r) => r.data),
  blackjackAction: (payload) => api.post('/play/blackjack/action', payload).then((r) => r.data),
  hiLo: (payload) => api.post('/play/hi-lo', payload).then((r) => r.data),
  keno: (payload) => api.post('/play/keno', payload).then((r) => r.data),
  // Batch 4 (All 24 Live!)
  quickLudo: (payload) => api.post('/play/quick-ludo', payload).then((r) => r.data),
  snakesLadders: (payload) => api.post('/play/snakes-ladders', payload).then((r) => r.data),
  penaltyActive: () => api.get('/play/penalty-shootout/active').then((r) => r.data),
  penaltyStart: (payload) => api.post('/play/penalty-shootout/start', payload).then((r) => r.data),
  penaltyKick: (payload) => api.post('/play/penalty-shootout/kick', payload).then((r) => r.data),
  penaltyCashout: (payload) => api.post('/play/penalty-shootout/cashout', payload).then((r) => r.data),
  cricketBbb: (payload) => api.post('/play/cricket-bbb', payload).then((r) => r.data),
  balloonActive: () => api.get('/play/balloon-pop/active').then((r) => r.data),
  balloonStart: (payload) => api.post('/play/balloon-pop/start', payload).then((r) => r.data),
  balloonPump: (payload) => api.post('/play/balloon-pop/pump', payload).then((r) => r.data),
  balloonCashout: (payload) => api.post('/play/balloon-pop/cashout', payload).then((r) => r.data),
  scratchCards: (payload) => api.post('/play/scratch-cards', payload).then((r) => r.data),
};

// Games API helpers
export const colourApi = {
  getState: () => api.get('/colour/state').then((r) => r.data),
  getHistory: (limit = 20) =>
    api.get('/colour/history', { params: { limit } }).then((r) => r.data),
  getMyBets: () => api.get('/colour/my-bets').then((r) => r.data),
  placeBet: (payload) => api.post('/colour/bet', payload).then((r) => r.data),
};

export const gamesApi = {
  getColorPrediction: colourApi.getState,
  getMyColorBets: colourApi.getMyBets,
  placeColorBet: colourApi.placeBet,
};

export function formatMoney(value) {
  const num = Number(value) || 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

import { playLegacyTone } from '../utils/soundManager';

export function playTone(type = 'click', enabled = true) {
  playLegacyTone(type, enabled);
}
