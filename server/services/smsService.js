/**
 * Production-ready SMS / Email OTP wrapper for PlayZone.
 *
 * Exports:
 *  - sendOTP(phoneOrEmail, otp, options?)  -> Direct wrapper for phone/email OTP
 *  - sendOtp({ identifier, otp, ... })     -> Object-style alias used by otpService.js
 *  - isSmsConfigured()                     -> Whether SMS provider credentials are set
 *  - isEmailConfigured()                   -> Whether Email provider credentials are set
 *  - isOtpConfigured()                     -> Whether any OTP provider is ready
 *
 * Environment variables for production:
 *  - SMS_PROVIDER=fast2sms | msg91
 *  - Fast2SMS: FAST2SMS_API_KEY (optional: FAST2SMS_ROUTE=otp|q)
 *  - MSG91   : MSG91_AUTH_KEY, MSG91_TEMPLATE_ID
 *  - Email (HTTPS API — works on Render Free tier where SMTP ports are blocked):
 *    - EMAIL_PROVIDER=brevo | resend (auto-detected from API keys if omitted)
 *    - Brevo : BREVO_API_KEY, EMAIL_FROM (verified sender email)
 *    - Resend: RESEND_API_KEY, EMAIL_FROM (defaults to onboarding@resend.dev)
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

function cleanEnv(value) {
  return String(value || '').trim().replace(/^['"]|['"]$/g, '');
}

function resolveEmailProvider() {
  const explicit = cleanEnv(process.env.EMAIL_PROVIDER).toLowerCase();
  if (explicit === 'brevo' || explicit === 'resend') {
    return explicit;
  }
  if (cleanEnv(process.env.BREVO_API_KEY)) return 'brevo';
  if (cleanEnv(process.env.RESEND_API_KEY)) return 'resend';
  return '';
}

function isSmsConfigured() {
  const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
  if (!isProd) return true;
  const provider = cleanEnv(process.env.SMS_PROVIDER).toLowerCase();
  if (provider === 'fast2sms') {
    return Boolean(cleanEnv(process.env.FAST2SMS_API_KEY));
  }
  if (provider === 'msg91') {
    return Boolean(cleanEnv(process.env.MSG91_AUTH_KEY) && cleanEnv(process.env.MSG91_TEMPLATE_ID));
  }
  return false;
}

function isEmailConfigured() {
  const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
  if (!isProd) return true;
  const provider = resolveEmailProvider();
  if (provider === 'brevo') {
    return Boolean(cleanEnv(process.env.BREVO_API_KEY) && cleanEnv(process.env.EMAIL_FROM));
  }
  if (provider === 'resend') {
    return Boolean(cleanEnv(process.env.RESEND_API_KEY));
  }
  return false;
}

function isOtpConfigured() {
  return isSmsConfigured() || isEmailConfigured();
}

function buildOtpEmailContent({ otp, purpose = 'login', expiresInMinutes = 5 }) {
  const purposeLabel =
    purpose === 'register'
      ? 'account verification'
      : purpose === 'reset_password'
        ? 'password reset'
        : 'sign-in';
  const subject = `PlayZone Verification Code: ${otp}`;
  const text = `Your PlayZone ${purposeLabel} OTP is ${otp}. This code expires in ${expiresInMinutes} minutes. Do not share it with anyone.`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0b0e14;color:#ffffff;border-radius:16px;">
      <h2 style="margin:0 0 8px;color:#34d399;">PlayZone</h2>
      <p style="margin:0 0 16px;color:#cbd5e1;font-size:14px;">
        Use this 6-digit code to complete your ${purposeLabel}:
      </p>
      <div style="font-size:32px;font-weight:800;letter-spacing:8px;text-align:center;padding:16px;background:#131926;border:1px solid #34d39944;border-radius:12px;color:#34d399;">
        ${otp}
      </div>
      <p style="margin:16px 0 0;color:#94a3b8;font-size:12px;">
        Valid for ${expiresInMinutes} minutes. If you did not request this code, you can safely ignore this email.
      </p>
    </div>
  `.trim();
  return { subject, text, html };
}

async function sendEmailViaBrevo(email, otp, options = {}) {
  const apiKey = cleanEnv(process.env.BREVO_API_KEY);
  const fromEmail = cleanEnv(process.env.EMAIL_FROM);
  const fromName = cleanEnv(process.env.EMAIL_FROM_NAME) || 'PlayZone';
  const purpose = options.purpose || 'login';

  if (!apiKey || !fromEmail) {
    console.error(
      `[Brevo OTP] Missing configuration: BREVO_API_KEY=${apiKey ? 'set' : 'MISSING'} EMAIL_FROM=${fromEmail ? `"${fromEmail}"` : 'MISSING'}`
    );
    throw createSmsError(
      503,
      'Email OTP is not configured (BREVO_API_KEY and EMAIL_FROM are required).'
    );
  }
  const { subject, text, html } = buildOtpEmailContent({
    otp,
    purpose,
    expiresInMinutes: options.expiresInMinutes,
  });

  console.log(
    `[Brevo OTP] Sending email OTP | sender.email=${fromEmail} | to=${email} | purpose=${purpose}`
  );

  let res;
  try {
    res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
    });
  } catch (networkErr) {
    console.error(
      `[Brevo OTP] Network error | sender.email=${fromEmail} | to=${email} | error=${networkErr.message}`
    );
    throw createSmsError(502, `Brevo email request failed: ${networkErr.message}`);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(
      `[Brevo OTP] FAILED | status=${res.status} ${res.statusText} | sender.email=${fromEmail} | to=${email} | code=${data.code || 'unknown'} | message=${data.message || 'none'}`
    );
    throw createSmsError(
      502,
      `Brevo email delivery failed: ${data.message || data.code || res.statusText}`
    );
  }

  console.log(
    `[Brevo OTP] SUCCESS | status=${res.status} | sender.email=${fromEmail} | to=${email} | messageId=${data.messageId || 'n/a'}`
  );
  return { delivered: true, provider: 'brevo', response: data };
}

async function sendEmailViaResend(email, otp, options = {}) {
  const apiKey = cleanEnv(process.env.RESEND_API_KEY);
  const fromEmail = cleanEnv(process.env.EMAIL_FROM) || 'PlayZone <onboarding@resend.dev>';
  if (!apiKey) {
    throw createSmsError(503, 'Email OTP is not configured (RESEND_API_KEY missing).');
  }
  const { subject, text, html } = buildOtpEmailContent({
    otp,
    purpose: options.purpose,
    expiresInMinutes: options.expiresInMinutes,
  });

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [email],
      subject,
      html,
      text,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw createSmsError(
      502,
      `Resend email delivery failed: ${data.message || data.error || res.statusText}`
    );
  }
  return { delivered: true, provider: 'resend', response: data };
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
    const emailProvider = resolveEmailProvider();
    if (emailProvider === 'brevo') {
      return sendEmailViaBrevo(phone, otp, { purpose, expiresInMinutes });
    }
    if (emailProvider === 'resend') {
      return sendEmailViaResend(phone, otp, { purpose, expiresInMinutes });
    }
    throw createSmsError(
      503,
      'Email OTP is not configured on this server (set BREVO_API_KEY + EMAIL_FROM, or RESEND_API_KEY).'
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

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Send an admin reminder / notification email via Brevo HTTPS API.
 * Strictly reads process.env.BREVO_API_KEY and process.env.EMAIL_FROM.
 */
async function sendReminderEmail({ to, title, message, type = 'reminder' }) {
  const recipient = String(to || '').trim();
  const apiKey = cleanEnv(process.env.BREVO_API_KEY);
  const fromEmail = cleanEnv(process.env.EMAIL_FROM);
  const fromName = cleanEnv(process.env.EMAIL_FROM_NAME) || 'PlayZone';
  const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return { status: 'skipped', reason: 'missing_or_invalid_email' };
  }

  if (!isProd && !apiKey) {
    console.log(`[DEV Reminder Email] sender=${fromEmail || 'unset'} to=${recipient} title="${title}"`);
    return { status: 'sent', provider: 'console-dev' };
  }

  if (!apiKey || !fromEmail) {
    console.error(
      `[Reminder Email] Missing configuration: BREVO_API_KEY=${apiKey ? 'set' : 'MISSING'} EMAIL_FROM=${fromEmail ? `"${fromEmail}"` : 'MISSING'}`
    );
    return { status: 'failed', reason: 'Brevo credentials missing (BREVO_API_KEY / EMAIL_FROM).' };
  }

  const badgeColor =
    type === 'bonus' ? '#10B981' : type === 'alert' ? '#E11D48' : '#3B82F6';
  const badgeLabel =
    type === 'bonus' ? 'BONUS' : type === 'alert' ? 'ALERT' : 'REMINDER';

  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br/>');
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:500px;margin:0 auto;padding:24px;background:#0B0E14;color:#F8FAFC;border-radius:16px;border:1px solid #1E2636;">
      <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${badgeColor}22;color:${badgeColor};font-size:11px;font-weight:700;letter-spacing:0.06em;">
        ${badgeLabel}
      </div>
      <h2 style="margin:14px 0 8px;color:#F8FAFC;font-size:20px;">${safeTitle}</h2>
      <p style="margin:0 0 20px;color:#CBD5E1;font-size:14px;line-height:1.6;">${safeMessage}</p>
      <div style="border-top:1px solid #1E2636;padding-top:12px;color:#64748B;font-size:11px;">
        Sent by PlayZone · Play<span style="color:#10B981;font-weight:700;">Zone</span>
      </div>
    </div>
  `.trim();

  console.log(
    `[Reminder Email] Sending via Brevo | sender.email=${fromEmail} | to=${recipient} | type=${type}`
  );

  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email: recipient }],
        subject: String(title).slice(0, 160),
        htmlContent: html,
        textContent: `${title}\n\n${message}\n\n— PlayZone`,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error(
        `[Reminder Email] FAILED | status=${res.status} ${res.statusText} | sender.email=${fromEmail} | to=${recipient} | code=${data.code || 'unknown'} | message=${data.message || 'none'}`
      );
      return { status: 'failed', reason: data.message || data.code || res.statusText };
    }

    console.log(
      `[Reminder Email] SUCCESS | status=${res.status} | sender.email=${fromEmail} | to=${recipient} | messageId=${data.messageId || 'n/a'}`
    );
    return { status: 'sent', messageId: data.messageId || null };
  } catch (err) {
    console.error(
      `[Reminder Email] Network error | sender.email=${fromEmail} | to=${recipient} | error=${err.message}`
    );
    return { status: 'failed', reason: err.message };
  }
}

/**
 * Send an admin reminder SMS via Fast2SMS.
 * Strips +91/spaces/non-digits to a clean 10-digit Indian mobile number.
 */
async function sendReminderSms({ phone, message }) {
  const numbers = normalizeIndianPhoneDigits(phone).slice(-10);
  const apiKey = cleanEnv(process.env.FAST2SMS_API_KEY);
  const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

  if (!numbers || !/^[6-9]\d{9}$/.test(numbers)) {
    return { status: 'skipped', reason: 'missing_or_invalid_phone' };
  }

  if (!isProd && !apiKey) {
    console.log(`[DEV Reminder SMS] to=${numbers} message="${message}"`);
    return { status: 'sent', provider: 'console-dev' };
  }

  if (!apiKey) {
    console.error(`[Reminder SMS] Missing configuration: FAST2SMS_API_KEY=MISSING | to=${numbers}`);
    return { status: 'failed', reason: 'FAST2SMS_API_KEY is not configured.' };
  }

  const smsText = String(message || '').trim().slice(0, 320);
  console.log(`[Reminder SMS] Sending via Fast2SMS | to=${numbers}`);

  try {
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: 'q',
        message: smsText,
        language: 'english',
        numbers,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.return === false) {
      const reason = Array.isArray(data.message)
        ? data.message.join(', ')
        : data.message || res.statusText;
      console.error(
        `[Reminder SMS] FAILED | status=${res.status} | to=${numbers} | message=${reason}`
      );
      return { status: 'failed', reason };
    }

    console.log(`[Reminder SMS] SUCCESS | status=${res.status} | to=${numbers}`);
    return { status: 'sent', requestId: data.request_id || null };
  } catch (err) {
    console.error(`[Reminder SMS] Network error | to=${numbers} | error=${err.message}`);
    return { status: 'failed', reason: err.message };
  }
}

module.exports = {
  sendOTP,
  sendOtp,
  sendReminderEmail,
  sendReminderSms,
  isSmsConfigured,
  isEmailConfigured,
  isOtpConfigured,
};
