const { getAppSetting, setAppSetting } = require('./appSettingsService');
const { sendReminderEmail } = require('./smsService');

const ALERT_CONFIG_KEY = 'admin_alert_config';
const DEFAULT_ALERT_CONFIG = {
  enabled: true,
  email_enabled: true,
  admin_email: 'king0921y@gmail.com',
  sound_enabled: true,
};

function normalizeAlertConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const email = typeof src.admin_email === 'string' ? src.admin_email.trim() : '';
  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : DEFAULT_ALERT_CONFIG.enabled,
    email_enabled:
      src.email_enabled !== undefined
        ? Boolean(src.email_enabled)
        : DEFAULT_ALERT_CONFIG.email_enabled,
    admin_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ? email
      : DEFAULT_ALERT_CONFIG.admin_email,
    sound_enabled:
      src.sound_enabled !== undefined
        ? Boolean(src.sound_enabled)
        : DEFAULT_ALERT_CONFIG.sound_enabled,
  };
}

async function getAdminAlertConfig() {
  try {
    const raw = await getAppSetting(ALERT_CONFIG_KEY, DEFAULT_ALERT_CONFIG);
    return normalizeAlertConfig(raw);
  } catch {
    return { ...DEFAULT_ALERT_CONFIG };
  }
}

async function updateAdminAlertConfig(patch, updatedBy = null) {
  const current = await getAdminAlertConfig();
  const next = normalizeAlertConfig({ ...current, ...patch });
  await setAppSetting(ALERT_CONFIG_KEY, next, updatedBy);
  return next;
}

/**
 * Fires an instant real-time Socket.IO alert + optional non-blocking email alert
 * to PlayZone Admin whenever a player submits a Deposit or Withdrawal request.
 */
function notifyAdminsOfPayment(io, payload = {}) {
  const kind = payload.kind === 'withdrawal' ? 'withdrawal' : 'deposit';
  const amount = Number(payload.amount || 0);
  const username = String(payload.username || 'Player');
  const detail = String(payload.detail || '');
  const eventPayload = {
    id: payload.id || String(Date.now()),
    kind,
    username,
    amount,
    detail,
    createdAt: payload.createdAt || new Date().toISOString(),
  };

  console.log(
    `[Admin Alert] NEW ${kind.toUpperCase()} | user=${username} | amount=₹${amount.toFixed(2)} | detail=${detail}`
  );

  // Fire-and-forget so player API response stays instant
  (async () => {
    const cfg = await getAdminAlertConfig();
    if (!cfg.enabled) return;

    if (io) {
      io.to('admin').emit('admin:payment_alert', {
        ...eventPayload,
        soundEnabled: cfg.sound_enabled,
      });
    }

    if (cfg.email_enabled && cfg.admin_email) {
      const label = kind === 'withdrawal' ? 'Withdrawal Request' : 'Deposit Request';
      await sendReminderEmail({
        to: cfg.admin_email,
        title: `New ${label}: ₹${amount.toFixed(2)} (${username})`,
        message: `Player "${username}" submitted a new ${kind} request of ₹${amount.toFixed(2)}.${detail ? `\nDetails: ${detail}` : ''}\n\nOpen PZ Admin (https://pz-desk.vercel.app) → Wallet to review and approve/reject.`,
        type: kind === 'withdrawal' ? 'alert' : 'bonus',
      });
    }
  })().catch((err) => {
    console.error('[Admin Alert] Dispatch failed:', err.message);
  });
}

module.exports = {
  DEFAULT_ALERT_CONFIG,
  getAdminAlertConfig,
  updateAdminAlertConfig,
  notifyAdminsOfPayment,
};
