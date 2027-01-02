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

module.exports = {
  sendOTP,
  sendOtp,
  isSmsConfigured,
  isEmailConfigured,
  isOtpConfigured,
};
