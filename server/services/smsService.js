/**
 * Production-ready SMS / Email OTP wrapper for PlayZone.
 *
 * Exports:
 *  - sendOTP(phone, otp, options?)       -> Direct wrapper for phone/identifier OTP
 *  - sendOtp({ identifier, otp, ... })   -> Object-style alias used by otpService.js
 *
 * Environment variables for production:
 *  - SMS_PROVIDER=fast2sms | msg91
 *  - Fast2SMS: FAST2SMS_API_KEY (optional: FAST2SMS_ROUTE=otp)
 *  - MSG91   : MSG91_AUTH_KEY, MSG91_TEMPLATE_ID
 */

function normalizeIndianPhoneDigits(identifier) {
  const digits = String(identifier || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

function createSmsError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  return err;
}

function isSmsConfigured() {
  const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
  if (!isProd) return true;
  const provider = String(process.env.SMS_PROVIDER || '').trim().toLowerCase();
  if (provider === 'fast2sms') {
    return Boolean(process.env.FAST2SMS_API_KEY);
  }
  if (provider === 'msg91') {
    return Boolean(process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID);
  }
  return false;
}

async function sendViaFast2SMS(phone, otp, expiresInMinutes = 5) {
  const apiKey = String(process.env.FAST2SMS_API_KEY || '').trim().replace(/^['"]|['"]$/g, '');
  if (!apiKey) {
    throw createSmsError(503, 'SMS OTP is not configured (FAST2SMS_API_KEY missing). Please use Password sign up/in.');
  }
  const numbers = normalizeIndianPhoneDigits(phone);
  const route = String(process.env.FAST2SMS_ROUTE || 'otp').trim().toLowerCase();
  const payload =
    route === 'q'
      ? {
          route: 'q',
          message: `Your PlayZone OTP is ${otp}. Valid for ${expiresInMinutes} minutes. Do not share it with anyone.`,
          language: 'english',
          numbers,
        }
      : {
          route,
          variables_values: String(otp),
          numbers,
        };

  const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
    method: 'POST',
    headers: {
      authorization: apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.return === false) {
    throw createSmsError(502, `Fast2SMS delivery failed: ${data.message || res.statusText}`);
  }
  return { delivered: true, provider: 'fast2sms', response: data };
}

async function sendViaMSG91(phone, otp) {
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateId = process.env.MSG91_TEMPLATE_ID;
  if (!authKey || !templateId) {
    throw createSmsError(503, 'SMS OTP is not configured (MSG91 credentials missing). Please use Password sign up/in.');
  }

  const digits = String(phone || '').replace(/\D/g, '');
  const mobile = digits.length === 10 ? `91${digits}` : digits;

  const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(
    templateId
  )}&mobile=${encodeURIComponent(mobile)}&otp=${encodeURIComponent(String(otp))}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      authkey: authKey,
      'Content-Type': 'application/json',
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.type === 'error') {
    throw createSmsError(502, `MSG91 delivery failed: ${data.message || res.statusText}`);
  }
  return { delivered: true, provider: 'msg91', response: data };
}

/**
 * Send a 6-digit OTP to a phone number (or email in dev mode).
 */
async function sendOTP(phone, otp, options = {}) {
  const purpose = options.purpose || 'login';
  const expiresInMinutes = options.expiresInMinutes || 5;
  const channel = String(phone).includes('@') ? 'EMAIL' : 'SMS';
  const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

  // Dev mode: always log cleanly to server console
  if (!isProd) {
    console.log('[DEV OTP]', phone, otp);
    console.log(`[DEV ${channel} OTP] purpose=${purpose} expires=${expiresInMinutes}m`);
    return { delivered: true, provider: 'console-dev', channel };
  }

  if (channel === 'EMAIL') {
    throw createSmsError(
      503,
      'Email OTP is not configured on this server. Please use a phone number or Password sign up/in.'
    );
  }

  const provider = String(process.env.SMS_PROVIDER || '').trim().toLowerCase();
  if (provider === 'fast2sms') {
    return sendViaFast2SMS(phone, otp, expiresInMinutes);
  }
  if (provider === 'msg91') {
    return sendViaMSG91(phone, otp);
  }

  throw createSmsError(
    503,
    `SMS OTP is not configured on this server (SMS_PROVIDER="${provider || 'unset'}"). Please use Password sign up/in.`
  );
}

/**
 * Object-style helper alias used by otpService.js.
 */
async function sendOtp({ identifier, otp, purpose = 'login', expiresInMinutes = 5 }) {
  return sendOTP(identifier, otp, { purpose, expiresInMinutes });
}

module.exports = {
  sendOTP,
  sendOtp,
  isSmsConfigured,
};
