import axios from 'axios';
import { io } from 'socket.io-client';

const TOKEN_KEY = 'pz_admin_jwt';
const DEFAULT_API = 'https://playzone-api-91ot.onrender.com';
const RAW_API_ORIGIN = (import.meta.env.VITE_API_URL || DEFAULT_API)
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '');

let unauthorizedHandler = null;
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export const api = axios.create({
  baseURL: `${RAW_API_ORIGIN}/api`,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (error) => {
    const status = error.response?.status;
    const url = String(error.config?.url || '');
    if (status === 401 && !url.includes('/auth/login')) {
      setStoredToken(null);
      if (typeof unauthorizedHandler === 'function') unauthorizedHandler();
    }
    const msg = error.response?.data?.error || 'Network error. Check backend connection.';
    const err = new Error(msg);
    err.status = status;
    return Promise.reject(err);
  }
);

export function createAdminSocket(token) {
  return io(RAW_API_ORIGIN, {
    transports: ['websocket', 'polling'],
    auth: token ? { token } : undefined,
    reconnectionAttempts: 10,
    reconnectionDelay: 1200,
  });
}

export const authApi = {
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data),
  health: async () => {
    const start = performance.now();
    const res = await api.get('/health', { timeout: 8000 });
    return { ...res.data, latencyMs: Math.round(performance.now() - start) };
  },
};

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
  getReferrals: () => api.get('/admin/referrals').then((r) => r.data),
  updateReferralSettings: (payload) =>
    api.patch('/admin/referrals/settings', payload).then((r) => r.data),
  getLiveTables: () => api.get('/admin/live-tables').then((r) => r.data),
  updateLiveTableConfig: (gameKey, payload) =>
    api.patch(`/admin/live-tables/${encodeURIComponent(gameKey)}/config`, payload).then((r) => r.data),
  overrideLiveTableResult: (gameKey, selection) =>
    api.post(`/admin/live-tables/${encodeURIComponent(gameKey)}/override`, { selection }).then((r) => r.data),
  forceLiveTableNextRound: (gameKey) =>
    api.post(`/admin/live-tables/${encodeURIComponent(gameKey)}/next-round`).then((r) => r.data),
  getAuditLogs: (limit = 50) =>
    api.get('/admin/audit-logs', { params: { limit } }).then((r) => r.data),
  getGameConfigs: () => api.get('/admin/game-configs').then((r) => r.data),
  updateGameConfig: (gameId, payload) =>
    api.patch(`/admin/game-configs/${encodeURIComponent(gameId)}`, payload).then((r) => r.data),
  bulkSaveGameConfigs: (games) =>
    api.put('/admin/game-configs/bulk', { games }).then((r) => r.data),
  getAppDownload: () => api.get('/admin/app-download').then((r) => r.data),
  updateAppDownload: (payload) => api.patch('/admin/app-download', payload).then((r) => r.data),
  getStatsResets: () => api.get('/admin/stats-resets').then((r) => r.data),
  resetStats: (scope) => api.post('/admin/stats-resets', { scope }).then((r) => r.data),
  getSupportSettings: () => api.get('/admin/support-settings').then((r) => r.data),
  updateSupportSettings: (payload) => api.patch('/admin/support-settings', payload).then((r) => r.data),
  getReminders: (limit = 50) => api.get('/admin/reminders', { params: { limit } }).then((r) => r.data),
  sendReminder: (payload) => api.post('/admin/reminders', payload).then((r) => r.data),
  getAlertSettings: () => api.get('/admin/alert-settings').then((r) => r.data),
  updateAlertSettings: (payload) => api.patch('/admin/alert-settings', payload).then((r) => r.data),
  getSupportTickets: (params = {}) => api.get('/admin/support/tickets', { params }).then((r) => r.data),
  getSupportTicketDetail: (id) => api.get(`/admin/support/tickets/${encodeURIComponent(id)}`).then((r) => r.data),
  replySupportTicket: (id, payload) => api.post(`/admin/support/tickets/${encodeURIComponent(id)}/reply`, payload).then((r) => r.data),
  setSupportTicketStatus: (id, status) => api.patch(`/admin/support/tickets/${encodeURIComponent(id)}/status`, { status }).then((r) => r.data),
};

export function formatMoney(value) {
  const num = Number(value) || 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
