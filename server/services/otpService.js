const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query, withTransaction } = require('../config/db');
const { sendOtp } = require('./smsService');
const { createHttpError, isValidOtp } = require('../utils/validators');

const BCRYPT_ROUNDS = 10;
const OTP_EXPIRES_MINUTES = Number(process.env.OTP_EXPIRES_MINUTES) || 5;
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS) || 5;
const VALID_PURPOSES = new Set(['register', 'login', 'verify', 'reset_password']);

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET must be set (at least 16 characters).');
  }
  return secret;
}

function generateNumericOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function signVerificationToken({ identifier, purpose }) {
  return jwt.sign(
    { identifier, purpose, otpVerified: true },
    getJwtSecret(),
    { expiresIn: '10m' }
  );
}

function verifyVerificationToken(token, expectedPurpose) {
  try {
    const payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (!payload.otpVerified || !payload.identifier) {
      throw createHttpError(400, 'Invalid OTP verification token.');
    }
    if (expectedPurpose && payload.purpose !== expectedPurpose) {
      throw createHttpError(400, 'OTP verification token purpose mismatch.');
    }
    return payload;
  } catch (err) {
    if (err.status) throw err;
    throw createHttpError(400, 'OTP verification token is invalid or expired.');
  }
}

/**
 * Create, hash, persist, and dispatch a new 6-digit OTP.
 * Invalidates older unused OTPs for the same identifier + purpose.
 */
async function createAndSendOtp({ identifier, purpose = 'login' }) {
  if (!VALID_PURPOSES.has(purpose)) {
    throw createHttpError(400, 'Invalid OTP purpose.');
  }

  const otp = generateNumericOtp();
  const otpHash = await bcrypt.hash(otp, BCRYPT_ROUNDS);

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE otp_verifications
          SET is_used = true
        WHERE identifier = $1
          AND purpose = $2
          AND is_used = false`,
      [identifier, purpose]
    );

    await client.query(
      `INSERT INTO otp_verifications (identifier, otp_code_hash, purpose, expires_at)
       VALUES ($1, $2, $3, NOW() + ($4::text || ' minutes')::interval)`,
      [identifier, otpHash, purpose, String(OTP_EXPIRES_MINUTES)]
    );
  });

  await sendOtp({
    identifier,
    otp,
    purpose,
    expiresInMinutes: OTP_EXPIRES_MINUTES,
  });

  const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

  return {
    expiresInSeconds: OTP_EXPIRES_MINUTES * 60,
    purpose,
    ...(!isProd ? { devOtp: otp } : {}),
  };
}

/**
 * Atomically validate and consume the latest unused OTP for an identifier + purpose.
 */
async function verifyAndConsumeOtp({ identifier, otp, purpose = 'login' }) {
  if (!VALID_PURPOSES.has(purpose)) {
    throw createHttpError(400, 'Invalid OTP purpose.');
  }
  if (!isValidOtp(otp)) {
    throw createHttpError(400, 'OTP must be a 6-digit numeric code.');
  }

  // Note: failed-attempt increment must persist, so we commit after updating attempts
  // and throw the HTTP error only after the transaction completes.
  const outcome = await withTransaction(async (client) => {
    const res = await client.query(
      `SELECT id, otp_code_hash, expires_at, attempts, is_used
         FROM otp_verifications
        WHERE identifier = $1
          AND purpose = $2
          AND is_used = false
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE`,
      [identifier, purpose]
    );

    const record = res.rows[0];
    if (!record) {
      return { ok: false, status: 400, error: 'No active OTP found. Request a new code.' };
    }

    if (new Date(record.expires_at).getTime() <= Date.now()) {
      await client.query(`UPDATE otp_verifications SET is_used = true WHERE id = $1`, [record.id]);
      return { ok: false, status: 400, error: 'OTP has expired. Request a new code.' };
    }

    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      await client.query(`UPDATE otp_verifications SET is_used = true WHERE id = $1`, [record.id]);
      return {
        ok: false,
        status: 429,
        error: 'Maximum OTP attempts exceeded. Request a new code.',
      };
    }

    const matches = await bcrypt.compare(String(otp).trim(), record.otp_code_hash);
    if (!matches) {
      const nextAttempts = record.attempts + 1;
      const exhausted = nextAttempts >= OTP_MAX_ATTEMPTS;
      await client.query(
        `UPDATE otp_verifications
            SET attempts = $1,
                is_used = $2
          WHERE id = $3`,
        [nextAttempts, exhausted, record.id]
      );
      return {
        ok: false,
        status: exhausted ? 429 : 400,
        error: exhausted
          ? 'Maximum OTP attempts exceeded. Request a new code.'
          : `Invalid OTP code. ${OTP_MAX_ATTEMPTS - nextAttempts} attempt(s) remaining.`,
        attemptsRemaining: Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts),
      };
    }

    await client.query(
      `UPDATE otp_verifications
          SET is_used = true,
              attempts = attempts + 1
        WHERE id = $1`,
      [record.id]
    );

    return { ok: true, id: record.id };
  });

  if (!outcome.ok) {
    throw createHttpError(outcome.status, outcome.error, {
      attemptsRemaining: outcome.attemptsRemaining,
    });
  }

  // If verifying an existing account, flip is_verified = true
  if (purpose === 'verify') {
    await query(
      `UPDATE users
          SET is_verified = true
        WHERE (LOWER(email) = LOWER($1) OR phone = $1)`,
      [identifier]
    );
  }

  return {
    verified: true,
    verificationToken: signVerificationToken({ identifier, purpose }),
  };
}

module.exports = {
  createAndSendOtp,
  verifyAndConsumeOtp,
  verifyVerificationToken,
  getJwtSecret,
};
