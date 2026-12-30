/**
 * Apply schema.sql directly via node-pg (useful on Render/Railway without psql).
 * Usage:
 *   npm run db:init
 */
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const { pool } = require('../config/db');

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set.');
  }
  const schemaPath = path.join(__dirname, '..', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  console.log('Database schema applied successfully from schema.sql');
  await pool.end();
}

main().catch(async (err) => {
  console.error('Failed to apply schema.sql:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
