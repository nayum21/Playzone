const express = require('express');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../config/db');
const { isConfiguredAdmin } = require('../config/admins');
const {
  createAndSendOtp,
  verifyAndConsumeOtp,
  verifyVerificationToken,
} = require('../services/otpService');
const {
  isSmsConfigured,
  isEmailConfigured,
  isOtpConfigured,
} = require('../services/smsService');
const { executeAtomicWalletTransaction, roundMoney } = require('../services/walletService');
const {
  ensureUserReferralCode,
  attachReferralOnSignup,
} = require('../services/referralService');
const {
  PUBLIC_USER_COLUMNS,
  sanitizeUser,
  signAuthToken,
  authenticate,
} = require('../middleware/auth');
const { authLimiter, otpLimiter } = require('../middleware/rateLimiter');
const { verifyTurnstile, isTurnstileConfigured } = require('../middleware/turnstile');
const {
  isEmail,
  normalizeEmail,
  normalizePhone,
  normalizeIdentifier,
  isValidUsername,
  isValidPhone,
  isValidPassword,
  createHttpError,
} = require('../utils/validators');

const router = express.Router();
const BCRYPT_ROUNDS = 10;

function isOtpRequiredForRegister() {
  const flag = String(process.env.REQUIRE_OTP || '').trim().toLowerCase();
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return isOtpConfigured();
}

/**
 * GET /api/auth/config
 * Public auth feature flags so the UI knows whether OTP is configured
 */
router.get('/config', (_req, res) => {
  return res.json({
    otpEnabled: isOtpConfigured(),
    smsOtpEnabled: isSmsConfigured(),
    emailOtpEnabled: isEmailConfigured(),
    requireOtpForRegister: isOtpRequiredForRegister(),
    turnstileEnabled: isTurnstileConfigured(),
  });
});

async function findUserByIdentifier(identifier) {
  const res = await query(
    `SELECT ${PUBLIC_USER_COLUMNS}, password_hash
       FROM users
      WHERE LOWER(email) = LOWER($1)
         OR phone = $1
         OR LOWER(username) = LOWER($1)
      LIMIT 1`,
    [identifier]
  );
  return res.rows[0] || null;
}

/**
 * POST /api/auth/send-otp
 * Body: { identifier, purpose: 'register' | 'login' | 'verify' | 'reset_password' }
 */
router.post('/send-otp', otpLimiter, verifyTurnstile, async (req, res, next) => {
  try {
    const rawIdentifier = req.body?.identifier;
    const purpose = String(req.body?.purpose || 'login').toLowerCase();
    const identifier = normalizeIdentifier(rawIdentifier);

    if (!identifier || (!isEmail(identifier) && !isValidPhone(identifier))) {
      throw createHttpError(400, 'Enter a valid email address or phone number.');
    }

    const existingUser = await query(
      `SELECT id, is_banned FROM users WHERE LOWER(email) = LOWER($1) OR phone = $1 LIMIT 1`,
      [identifier]
    );

    if (purpose === 'register' && existingUser.rows[0]) {
      throw createHttpError(409, 'An account with this email or phone already exists.');
    }

    if ((purpose === 'login' || purpose === 'verify' || purpose === 'reset_password')) {
      const user = existingUser.rows[0];
      if (!user) {
        throw createHttpError(404, 'No account found for that email or phone number.');
      }
      if (user.is_banned) {
        throw createHttpError(403, 'Your account has been suspended.');
      }
    }

    const result = await createAndSendOtp({ identifier, purpose });
    const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

    return res.json({
      success: true,
      message: isProd
        ? 'Verification code sent.'
        : 'OTP generated (check server console in dev mode).',
      identifier,
      purpose: result.purpose,
      expiresInSeconds: result.expiresInSeconds,
      ...(!isProd && result.devOtp ? { devOtp: result.devOtp } : {}),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/verify-otp
 * Body: { identifier, otp, purpose }
 */
router.post('/verify-otp', authLimiter, async (req, res, next) => {
  try {
    const identifier = normalizeIdentifier(req.body?.identifier);
    const otp = req.body?.otp;
    const purpose = String(req.body?.purpose || 'login').toLowerCase();

    if (!identifier) {
      throw createHttpError(400, 'Identifier (email or phone) is required.');
    }

    const result = await verifyAndConsumeOtp({ identifier, otp, purpose });

    return res.json({
      success: true,
      verified: result.verified,
      verificationToken: result.verificationToken,
      identifier,
      purpose,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/register
 * Body: { username, phone, email, password, verificationToken?, otp? }
 */
router.post('/register', authLimiter, verifyTurnstile, async (req, res, next) => {
  try {
    const username = String(req.body?.username || '').trim();
    const phone = normalizePhone(req.body?.phone);
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    const verificationToken = req.body?.verificationToken;
    const otp = req.body?.otp;

    if (!isValidUsername(username)) {
      throw createHttpError(
        400,
        'Username must be 3–24 characters using letters, numbers, or underscores.'
      );
    }
    if (!phone && !email) {
      throw createHttpError(400, 'At least one phone number or email address is required.');
    }
    if (email && !isEmail(email)) {
      throw createHttpError(400, 'Enter a valid email address.');
    }
    if (phone && !isValidPhone(phone)) {
      throw createHttpError(400, 'Enter a valid phone number (7–15 digits, optional +).');
    }
    if (!isValidPassword(password)) {
      throw createHttpError(400, 'Password must be at least 8 characters.');
    }

    // Verify OTP proof via short-lived token (from /verify-otp) OR direct otp field
    const requireOtp = isOtpRequiredForRegister();
    let isVerified = false;
    if (requireOtp || verificationToken || otp) {
      let verifiedIdentifier = null;
      if (verificationToken) {
        const payload = verifyVerificationToken(verificationToken, 'register');
        verifiedIdentifier = normalizeIdentifier(payload.identifier);
      } else if (otp) {
        const target = normalizeIdentifier(phone || email);
        await verifyAndConsumeOtp({ identifier: target, otp, purpose: 'register' });
        verifiedIdentifier = target;
      } else {
        throw createHttpError(
          400,
          'OTP verification is required before completing registration.'
        );
      }

      const matchesContact =
        (phone && verifiedIdentifier === phone) ||
        (email && verifiedIdentifier?.toLowerCase() === email.toLowerCase());

      if (!matchesContact) {
        throw createHttpError(400, 'Verified OTP does not match the provided phone or email.');
      }
      isVerified = true;
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const welcomeBonus = roundMoney(process.env.DEMO_WELCOME_BONUS || 0);

    const initialRole = isVerified && isConfiguredAdmin({ phone, email }) ? 'admin' : 'user';

    const createdUser = await withTransaction(async (client) => {
      const insertRes = await client.query(
        `INSERT INTO users (username, phone, email, password_hash, role, wallet_balance, is_verified)
         VALUES ($1, $2, $3, $4, $5, 0, $6)
         RETURNING ${PUBLIC_USER_COLUMNS}`,
        [username, phone, email, passwordHash, initialRole, isVerified]
      );

      let userRow = insertRes.rows[0];
      const generatedCode = await ensureUserReferralCode(userRow.id, client);
      userRow = { ...userRow, referral_code: generatedCode };

      const refCodeInput = req.body?.referralCode || req.body?.ref || '';
      if (refCodeInput) {
        const linked = await attachReferralOnSignup({
          referredUserId: userRow.id,
          referralCode: refCodeInput,
          client,
        });
        if (linked) {
          const freshRef = await client.query(
            `SELECT referred_by_code FROM users WHERE id = $1`,
            [userRow.id]
          );
          userRow = {
            ...userRow,
            referred_by_code: freshRef.rows[0]?.referred_by_code || null,
          };
        }
      }

      if (Number.isFinite(welcomeBonus) && welcomeBonus > 0) {
        const bonusResult = await executeAtomicWalletTransaction({
          userId: userRow.id,
          type: 'bonus',
          amountDelta: welcomeBonus,
          referenceId: `welcome-${userRow.id}`,
          client,
        });
        userRow = { ...userRow, wallet_balance: bonusResult.balance };
      }

      return sanitizeUser(userRow);
    });

    const token = signAuthToken(createdUser);

    return res.status(201).json({
      success: true,
      token,
      user: createdUser,
      features: {
        demoTopupEnabled:
          process.env.ENABLE_DEMO_TOPUP === 'true' && createdUser.role === 'admin',
      },
    });
  } catch (err) {
    if (err.code === '23505') {
      const detail = String(err.detail || '');
      if (detail.includes('username')) {
        return next(createHttpError(409, 'Username is already taken.'));
      }
      if (detail.includes('email')) {
        return next(createHttpError(409, 'Email address is already registered.'));
      }
      if (detail.includes('phone')) {
        return next(createHttpError(409, 'Phone number is already registered.'));
      }
      return next(createHttpError(409, 'Account already exists.'));
    }
    return next(err);
  }
});

/**
 * POST /api/auth/login
 * Password mode: { mode: 'password', identifier, password }
 * OTP mode     : { mode: 'otp', identifier, otp | verificationToken }
 */
router.post('/login', authLimiter, verifyTurnstile, async (req, res, next) => {
  try {
    const rawIdentifier = req.body?.identifier;
    const identifier = normalizeIdentifier(rawIdentifier);
    const password = req.body?.password;
    const otp = req.body?.otp;
    const verificationToken = req.body?.verificationToken;
    const requestedMode = req.body?.mode
      ? String(req.body.mode).toLowerCase()
      : otp || verificationToken
        ? 'otp'
        : 'password';

    if (!identifier) {
      throw createHttpError(400, 'Email, phone, or username is required.');
    }

    const userRow = await findUserByIdentifier(identifier);
    if (!userRow) {
      throw createHttpError(401, 'Invalid credentials.');
    }
    if (userRow.is_banned) {
      throw createHttpError(403, 'Your account has been suspended.');
    }

    if (requestedMode === 'otp') {
      const contactId = isEmail(identifier) ? identifier : normalizePhone(identifier) || identifier;

      if (verificationToken) {
        const payload = verifyVerificationToken(verificationToken, 'login');
        const verified = normalizeIdentifier(payload.identifier);
        const matchesUser =
          (userRow.email && verified?.toLowerCase() === userRow.email.toLowerCase()) ||
          (userRow.phone && verified === userRow.phone);
        if (!matchesUser) {
          throw createHttpError(401, 'OTP verification token does not match this account.');
        }
      } else if (otp) {
        await verifyAndConsumeOtp({ identifier: contactId, otp, purpose: 'login' });
      } else {
        throw createHttpError(400, 'Enter the 6-digit OTP code to sign in.');
      }

      if (!userRow.is_verified) {
        await query(`UPDATE users SET is_verified = true WHERE id = $1`, [userRow.id]);
        userRow.is_verified = true;
      }
    } else {
      if (!password || typeof password !== 'string' || password.length > 128) {
        throw createHttpError(400, 'Password is required.');
      }
      const passwordOk = await bcrypt.compare(password, userRow.password_hash);
      if (!passwordOk) {
        throw createHttpError(401, 'Invalid credentials.');
      }
    }

    const safeUser = sanitizeUser(userRow);
    const token = signAuthToken(safeUser);

    return res.json({
      success: true,
      token,
      user: safeUser,
      features: {
        demoTopupEnabled:
          process.env.ENABLE_DEMO_TOPUP === 'true' && safeUser.role === 'admin',
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/reset-password
 * Body: { identifier, otp, newPassword, turnstileToken }
 */
router.post('/reset-password', authLimiter, verifyTurnstile, async (req, res, next) => {
  try {
    const identifier = normalizeIdentifier(req.body?.identifier);
    const otp = req.body?.otp;
    const newPassword = String(req.body?.newPassword || '');

    if (!identifier || (!isEmail(identifier) && !isValidPhone(identifier))) {
      throw createHttpError(400, 'Enter a valid email address or phone number.');
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      throw createHttpError(400, 'New password must be between 6 and 128 characters.');
    }

    const userRow = await findUserByIdentifier(identifier);
    if (!userRow) {
      throw createHttpError(404, 'No account found for that email or phone number.');
    }
    if (userRow.is_banned) {
      throw createHttpError(403, 'Your account has been suspended.');
    }

    await verifyAndConsumeOtp({ identifier, otp, purpose: 'reset_password' });
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await query(
      `UPDATE users SET password_hash = $1 WHERE id = $2`,
      [passwordHash, userRow.id]
    );

    return res.json({
      success: true,
      message: 'Password updated successfully. You can now sign in.',
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auth/me
 * Requires Bearer JWT
 */
router.get('/me', authenticate, async (req, res) => {
  return res.json({
    user: req.user,
    features: {
      demoTopupEnabled:
        process.env.ENABLE_DEMO_TOPUP === 'true' && req.user.role === 'admin',
    },
  });
});

module.exports = router;
