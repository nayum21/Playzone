const { createHttpError } = require('../utils/validators');

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TEST_SECRET_KEY = '1x0000000000000000000000000000000AA'; // Cloudflare official always-pass test secret

let warnedMissingSecret = false;

function getTurnstileSecret() {
  const configured = String(process.env.TURNSTILE_SECRET_KEY || '').trim();
  if (configured) return configured;
  const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
  if (!isProd) {
    return TEST_SECRET_KEY;
  }
  return '';
}

function isTurnstileConfigured() {
  return Boolean(getTurnstileSecret());
}

/**
 * Reusable Express middleware validating Cloudflare Turnstile token from `req.body.turnstileToken`.
 * - Always pair with express-rate-limit for defense in depth.
 * - Rejects missing token with 400 and failed verification with 403.
 */
async function verifyTurnstile(req, _res, next) {
  try {
    const secret = getTurnstileSecret();
    if (!secret) {
      if (String(process.env.TURNSTILE_REQUIRED || '').trim().toLowerCase() === 'true') {
        throw createHttpError(503, 'CAPTCHA verification is not configured on the server.');
      }
      if (!warnedMissingSecret) {
        warnedMissingSecret = true;
        console.warn(
          '[Turnstile] TURNSTILE_SECRET_KEY is not set in production — skipping verification until configured.'
        );
      }
      return next();
    }

    const token =
      typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken.trim() : '';

    if (!token) {
      throw createHttpError(400, 'Please complete the security check before continuing.');
    }
    if (token.length > 4096) {
      throw createHttpError(400, 'Invalid security token.');
    }

    const form = new URLSearchParams();
    form.append('secret', secret);
    form.append('response', token);
    if (req.ip) {
      form.append('remoteip', req.ip);
    }

    let data = null;
    try {
      const response = await fetch(SITEVERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        throw new Error(`Cloudflare HTTP ${response.status}`);
      }
      data = await response.json();
    } catch (err) {
      console.error('[Turnstile] Verification request failed:', err.message);
      throw createHttpError(403, 'Security verification failed. Please try again.');
    }

    if (!data || data.success !== true) {
      const codes = Array.isArray(data?.['error-codes']) ? data['error-codes'].join(', ') : 'unknown';
      console.warn('[Turnstile] Token rejected:', codes);
      throw createHttpError(403, 'Security check expired or failed. Please retry.');
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  verifyTurnstile,
  isTurnstileConfigured,
};
