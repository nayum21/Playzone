const DEFAULT_ADMIN_PHONES = ['8602570921'];
const DEFAULT_ADMIN_EMAILS = ['nayumy0921@gmail.com'];

function normalizePhone10(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

function getConfiguredAdmins() {
  const disableDefaults =
    String(process.env.DISABLE_DEFAULT_ADMINS || '').trim().toLowerCase() === 'true';

  const envPhones = String(process.env.ADMIN_PHONES || '')
    .split(',')
    .map(normalizePhone10)
    .filter((p) => p.length === 10);
  const envEmails = String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  return {
    phones: Array.from(new Set([...(disableDefaults ? [] : DEFAULT_ADMIN_PHONES), ...envPhones])),
    emails: Array.from(new Set([...(disableDefaults ? [] : DEFAULT_ADMIN_EMAILS), ...envEmails])),
  };
}

function isConfiguredAdmin({ phone, email } = {}) {
  const { phones, emails } = getConfiguredAdmins();
  const cleanPhone = normalizePhone10(phone);
  const cleanEmail = String(email || '').trim().toLowerCase();
  return Boolean(
    (cleanPhone && phones.includes(cleanPhone)) ||
      (cleanEmail && emails.includes(cleanEmail))
  );
}

module.exports = {
  getConfiguredAdmins,
  isConfiguredAdmin,
};
