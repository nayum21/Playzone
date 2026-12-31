const { query } = require('../config/db');
const { createHttpError } = require('../utils/validators');

const SETTING_KEY_REGEX = /^[a-z0-9_.-]{2,100}$/i;

function assertSettingKey(key) {
  const clean = String(key || '').trim();
  if (!SETTING_KEY_REGEX.test(clean)) {
    throw createHttpError(400, 'Invalid setting key.');
  }
  return clean;
}

async function getAppSetting(key, fallback = null) {
  const clean = assertSettingKey(key);
  const res = await query(
    `SELECT key, value, updated_by, updated_at
       FROM app_settings
      WHERE key = $1`,
    [clean]
  );
  if (!res.rows[0]) return fallback;
  return res.rows[0].value;
}

async function getAllAppSettings() {
  const res = await query(
    `SELECT key, value, updated_by, updated_at
       FROM app_settings
      ORDER BY key ASC`
  );
  return res.rows.map((row) => ({
    key: row.key,
    value: row.value,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  }));
}

async function setAppSetting(key, value, updatedBy = null) {
  const clean = assertSettingKey(key);
  if (value === undefined) {
    throw createHttpError(400, 'Setting value is required.');
  }
  const serialized = JSON.stringify(value);
  const res = await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at)
     VALUES ($1, $2::jsonb, $3::uuid, NOW())
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
     RETURNING key, value, updated_by, updated_at`,
    [clean, serialized, updatedBy || null]
  );
  const row = res.rows[0];
  return {
    key: row.key,
    value: row.value,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

module.exports = {
  getAppSetting,
  getAllAppSettings,
  setAppSetting,
};
