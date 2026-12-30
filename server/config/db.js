const { Pool } = require('pg');

const isProd = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
const useSsl =
  process.env.PG_SSL === 'true' ||
  (isProd && process.env.PG_SSL !== 'false');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX) || (isProd ? 20 : 15),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 8000,
  ssl: useSsl
    ? {
        rejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTHORIZED === 'true',
      }
    : false,
});

pool.on('error', (err) => {
  console.error('[DB] Unexpected idle client error:', err.message);
});

/**
 * Run a parameterized query against the shared connection pool.
 */
async function query(text, params = []) {
  return pool.query(text, params);
}

/**
 * Execute a callback inside an atomic PostgreSQL transaction.
 * Automatically executes BEGIN, COMMIT on success, and ROLLBACK on error.
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('[DB] Rollback failed:', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

async function checkConnection() {
  const res = await pool.query('SELECT NOW() AS server_time');
  return res.rows[0];
}

module.exports = {
  pool,
  query,
  withTransaction,
  checkConnection,
};
