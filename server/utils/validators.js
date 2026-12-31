const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;
const PHONE_REGEX = /^\+?[0-9]{7,15}$/;
const OTP_REGEX = /^[0-9]{6}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isEmail(value) {
  return EMAIL_REGEX.test(String(value || '').trim().toLowerCase());
}

function normalizeEmail(value) {
  const trimmed = String(value || '').trim().toLowerCase();
  return trimmed || null;
}

function normalizePhone(value) {
  if (!value) return null;
  const cleaned = String(value).trim().replace(/[\s\-()]/g, '');
  return cleaned || null;
}

function normalizeIdentifier(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (raw.includes('@')) {
    return raw.toLowerCase();
  }
  const phoneCandidate = raw.replace(/[\s\-()]/g, '');
  if (PHONE_REGEX.test(phoneCandidate)) {
    return phoneCandidate;
  }
  return raw;
}

function isValidUsername(username) {
  return USERNAME_REGEX.test(String(username || '').trim());
}

function isValidPhone(phone) {
  return PHONE_REGEX.test(normalizePhone(phone) || '');
}

function isValidOtp(otp) {
  return OTP_REGEX.test(String(otp || '').trim());
}

function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}

function isValidUuid(value) {
  return UUID_REGEX.test(String(value || '').trim());
}

function assertUuid(value, label = 'ID') {
  const clean = String(value || '').trim();
  if (!UUID_REGEX.test(clean)) {
    throw createHttpError(400, `Invalid ${label} format.`);
  }
  return clean;
}

function createHttpError(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

module.exports = {
  isEmail,
  normalizeEmail,
  normalizePhone,
  normalizeIdentifier,
  isValidUsername,
  isValidPhone,
  isValidOtp,
  isValidPassword,
  isValidUuid,
  assertUuid,
  createHttpError,
};
