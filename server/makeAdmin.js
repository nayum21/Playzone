const { Pool } = require('pg');
require('dotenv').config();
const p = new Pool({ connectionString: process.env.DATABASE_URL });
p.query("UPDATE users SET role = 'admin' WHERE phone = '8602570921'")
  .then(r => { console.log('Admin Updated:', r.rowCount); process.exit(0); })
  .catch(e => { console.error('ERROR:', e.message); process.exit(1); });
