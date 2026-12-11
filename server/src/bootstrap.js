// ตั้งต้นครั้งแรกบนเซิร์ฟเวอร์ใหม่ — ตัวแปร: BOOTSTRAP_ADMIN_EMAIL + BOOTSTRAP_ADMIN_PASSWORD
//  • ยังไม่มีแอดมินเลย → ใส่ค่าปัจจุบันของเกม (seed) + สร้างบัญชีเจ้าของ
//  • มีแอดมินแล้ว → ข้าม  ยกเว้นตั้ง BOOTSTRAP_RESET_PASSWORD=true: ตั้งรหัสผ่านใหม่ให้บัญชีอีเมลนั้น (สร้างให้ถ้ายังไม่มี) — ใช้ตอนลืมรหัส/สร้างไว้ด้วยรหัสเก่า; ลบตัวแปรนี้ทิ้งหลังใช้เสร็จ
// ลบตัวแปรรหัสผ่านทิ้งได้หลังล็อกอินสำเร็จ  (ไม่พิมพ์รหัสผ่านลง log เด็ดขาด)
const bcrypt = require('bcryptjs'); const pool = require('./db');
module.exports = async function bootstrap() {
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase(), pw = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
  const reset = process.env.BOOTSTRAP_RESET_PASSWORD === 'true';
  if (!email || !pw) { console.log('[bootstrap] ข้าม: ไม่ได้ตั้ง BOOTSTRAP_ADMIN_EMAIL/PASSWORD (email:', email ? 'มี' : 'ไม่มี', ', password:', pw ? 'มี' : 'ไม่มี', ')'); return; }
  const count = Number((await pool.query('SELECT COUNT(*) FROM admins')).rows[0].count);
  if (count && !reset) { console.log(`[bootstrap] ข้าม: มีแอดมินอยู่แล้ว ${count} บัญชี (ถ้าล็อกอินไม่ได้ ตั้ง BOOTSTRAP_RESET_PASSWORD=true แล้ว deploy ใหม่)`); return; }
  if (pw.length < 10) { console.error(`[bootstrap] รหัสผ่านสั้นกว่า 10 ตัว (ได้ ${pw.length} ตัว) — ข้าม`); return; }
  if (!count) await require('./seed').seed();
  const hash = await bcrypt.hash(pw, 10);
  const r = await pool.query(`INSERT INTO admins(email,password_hash,role,name) VALUES($1,$2,'owner','เจ้าของ')
    ON CONFLICT(email) DO UPDATE SET password_hash=EXCLUDED.password_hash, role='owner' RETURNING (xmax = 0) AS created`, [email, hash]);
  console.log(`[bootstrap] ${r.rows[0].created ? 'สร้างบัญชีเจ้าของแล้ว' : 'ตั้งรหัสผ่านใหม่แล้ว'}: ${email} (รหัสผ่านยาว ${pw.length} ตัว)`);
};
