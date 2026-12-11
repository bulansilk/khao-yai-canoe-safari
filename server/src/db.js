const { Pool } = require('pg');
require('dotenv').config();
// timestamptz เสมอ + ระบุ Asia/Bangkok ตอนเชื่อมต่อ (บทเรียน BL TimeFlow: ห้ามพึ่ง default ของเซิร์ฟเวอร์)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: '-c TimeZone=Asia/Bangkok',
  max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000, statement_timeout: 15000,
});
pool.on('error', (e) => console.error('pg pool error (idle):', e.message));
module.exports = pool;
