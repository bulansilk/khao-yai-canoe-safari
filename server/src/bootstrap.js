// ตั้งต้นครั้งแรกบนเซิร์ฟเวอร์ใหม่: ถ้ายังไม่มีแอดมินเลย และตั้งตัวแปร BOOTSTRAP_ADMIN_EMAIL + BOOTSTRAP_ADMIN_PASSWORD
// → ใส่ค่าปัจจุบันของเกม (seed) + สร้างบัญชีเจ้าของ  ทำครั้งเดียว (พอมีแอดมินแล้วจะข้ามเสมอ) — ลบตัวแปรทั้งสองทิ้งได้หลังเข้าสู่ระบบสำเร็จ
const bcrypt = require('bcryptjs'); const pool = require('./db');
module.exports = async function bootstrap() {
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase(), pw = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
  if (!email || !pw) return;
  if ((await pool.query('SELECT 1 FROM admins LIMIT 1')).rowCount) return;
  if (pw.length < 10) { console.error('[bootstrap] รหัสผ่านสั้นกว่า 10 ตัว — ข้าม'); return; }
  await require('./seed').seed();
  await pool.query("INSERT INTO admins(email,password_hash,role,name) VALUES($1,$2,'owner','เจ้าของ')", [email, await bcrypt.hash(pw, 10)]);
  console.log('[bootstrap] สร้างบัญชีเจ้าของแล้ว:', email);
};
