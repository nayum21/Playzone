const jwt = require('jsonwebtoken');
const { query } = require('../config/db');
const { getJwtSecret } = require('../services/otpService');

const PUBLIC_USER_COLUMNS =
  'id, username, phone, email, role, wallet_balance, is_verified, is_banned, referral_code, referred_by_code, created_at';

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    phone: row.phone,
    email: row.email,
    role: row.role,
    wallet_balance: Number(row.wallet_balance),
    is_verified: Boolean(row.is_verified),
    is_banned: Boolean(row.is_banned),
    referral_code: row.referral_code || null,
    referred_by_code: row.referred_by_code || null,
    created_at: row.created_at,
  };
}

function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      username: user.username,
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

async function authenticate(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication token required.' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }

    const result = await query(
      `SELECT ${PUBLIC_USER_COLUMNS}
         FROM users
        WHERE id = $1`,
      [decoded.sub]
    );

    const user = result.rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Account no longer exists.' });
    }
    if (user.is_banned) {
      return res.status(403).json({ error: 'Your account has been suspended.' });
    }

    req.user = sanitizeUser(user);
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    return next();
  };
}

module.exports = {
  PUBLIC_USER_COLUMNS,
  sanitizeUser,
  signAuthToken,
  authenticate,
  requireRole,
};
