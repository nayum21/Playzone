/**
 * Quick CLI script to promote an existing PlayZone user to admin.
 * Usage:
 *   node scripts/makeAdmin.js 8602570921
 */
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const { pool, query } = require('../config/db');

async function main() {
  const input = String(process.argv[2] || '8602570921').trim();
  const digitsOnly = input.replace(/\D/g, '');
  const withPlus91 = digitsOnly.length === 10 ? `+91${digitsOnly}` : input;
  const plain91 = digitsOnly.length === 10 ? `91${digitsOnly}` : digitsOnly;

  const res = await query(
    `UPDATE users
        SET role = 'admin'
      WHERE LOWER(email) = LOWER($1)
         OR phone = $1
         OR phone = $2
         OR phone = $3
         OR (LENGTH($4) >= 10 AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = RIGHT($4, 10))
      RETURNING id, username, phone, email, role`,
    [input, withPlus91, plain91, digitsOnly]
  );

  if (res.rowCount === 0) {
    console.error(`No user found matching "${input}". Register the account first.`);
    process.exitCode = 1;
  } else {
    console.log('Promoted to admin:', res.rows);
  }

  await pool.end();
}

main().catch(async (err) => {
  console.error('Failed to promote user:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
