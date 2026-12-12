// ใช้: node src/create-admin.js <email> <password> [owner|editor|viewer] [ชื่อ]
require('dotenv').config();
const bcrypt = require('bcryptjs'); const pool = require('./db');
(async () => {
  const [email, password, role = 'owner', name = ''] = process.argv.slice(2);
  if (!email || !password || password.length < 10 || !['owner', 'editor', 'viewer'].includes(role)) { console.error('ใช้: node src/create-admin.js <email> <password อย่างน้อย 10 ตัว> [owner|editor|viewer] [ชื่อ]'); process.exit(1); }
  await pool.query(`INSERT INTO admins(email,password_hash,role,name) VALUES($1,$2,$3,$4)
    ON CONFLICT(email) DO UPDATE SET password_hash=EXCLUDED.password_hash, role=EXCLUDED.role`, [email.trim().toLowerCase(), await bcrypt.hash(password, 10), role, name]);
  console.log('พร้อมใช้งาน:', email, role); process.exit(0);
})();
