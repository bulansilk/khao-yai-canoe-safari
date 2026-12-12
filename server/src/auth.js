const jwt = require('jsonwebtoken');
// แอดมินเสิร์ฟจากเซิร์ฟเวอร์เดียวกับ API → same-origin ใช้ cookie httpOnly SameSite=Strict พอ (ไม่ต้องเก็บ token ใน JS)
const cookieOpts = (maxAge) => ({ httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', ...(maxAge ? { maxAge } : {}) });
const pool = require('./db');
// ตรวจกับฐานข้อมูลทุกคำขอ: ลดสิทธิ์/ลบบัญชี มีผลทันที (ไม่ต้องรอ token หมดอายุ) · ใช้บทบาทจาก DB ไม่ใช่จาก token
async function requireAdmin(req, res, next) {
  const token = req.cookies && req.cookies.kyc_admin;
  if (!token) return res.status(401).json({ error: 'not_authenticated' });
  let p;
  try { p = jwt.verify(token, process.env.JWT_SECRET); if (p.type !== 'admin') throw new Error('type'); } catch { return res.status(401).json({ error: 'invalid_session' }); }
  const a = (await pool.query('SELECT admin_id, role, name FROM admins WHERE admin_id=$1', [p.adminId])).rows[0];
  if (!a) return res.status(401).json({ error: 'invalid_session' });
  req.admin = { ...p, role: a.role, name: a.name }; next();
}
// ผู้ดู (viewer) เห็นได้เฉพาะหน้าภาพรวม — เส้นทางอื่นทั้งหมดต้องเป็น owner/editor
const denyViewer = (req, res, next) => (req.admin.role === 'viewer' ? res.status(403).json({ error: 'viewer_forbidden' }) : next());
const requireOwner = (req, res, next) => (req.admin.role === 'owner' ? next() : res.status(403).json({ error: 'owner_only' }));
// กัน CSRF เพิ่มอีกชั้น: คำขอเปลี่ยนข้อมูลต้องมีหัว X-Requested-With (เบราว์เซอร์ข้ามโดเมนส่งไม่ได้โดยไม่ผ่าน CORS preflight)
const csrfGuard = (req, res, next) => (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('x-requested-with') === 'kyc-admin' ? next() : res.status(403).json({ error: 'csrf' }));
module.exports = { requireAdmin, requireOwner, denyViewer, csrfGuard, cookieOpts };
