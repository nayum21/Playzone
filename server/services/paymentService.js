const { query } = require('../config/db');

function formatPaymentSettings(row) {
  if (!row) {
    return {
      upi_id: 'playzone@upi',
      upi_name: 'PlayZone Official',
      qr_image_url: '',
      min_deposit: 100,
      max_deposit: 50000,
      min_withdrawal: 100,
      max_withdrawal: 50000,
      instructions:
        'Pay via any UPI app using the QR code or UPI ID above, then enter the 12-digit UTR number.',
    };
  }
  return {
    upi_id: row.upi_id || '',
    upi_name: row.upi_name || 'PlayZone',
    qr_image_url: row.qr_image_url || '',
    min_deposit: Number(row.min_deposit || 100),
    max_deposit: Number(row.max_deposit || 50000),
    min_withdrawal: Number(row.min_withdrawal || 100),
    max_withdrawal: Number(row.max_withdrawal || 50000),
    instructions: row.instructions || '',
    updated_at: row.updated_at,
  };
}

async function getPaymentSettings() {
  const res = await query(`SELECT * FROM payment_settings WHERE id = 1`);
  return formatPaymentSettings(res.rows[0]);
}

function isSafeImageSource(value) {
  if (!value) return true;
  const s = String(value).trim();
  if (s.length > 1_800_000) return false; // ~1.3MB binary limit for base64 image
  return /^https?:\/\//i.test(s) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s);
}

module.exports = {
  formatPaymentSettings,
  getPaymentSettings,
  isSafeImageSource,
};
