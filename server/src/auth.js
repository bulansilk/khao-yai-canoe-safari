const jwt = require('jsonwebtoken');
// แอดมินเสิร์ฟจากเซิร์ฟเวอร์เดียวกับ API → same-origin ใช้ cookie httpOnly SameSite=Strict พอ (ไม่ต้องเก็บ token ใน JS)
const cookieOpts = (maxAge) => ({ httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', ...(maxAge ? { maxAge } : {}) });
function requireAdmin(req, res, next) {
  const token = req.cookies && req.cookies.kyc_admin;
  if (!token) return res.status(401).json({ error: 'not_authenticated' });
  try {
    const p = jwt.verify(token, process.env.JWT_SECRET);
    if (p.type !== 'admin') throw new Error('type');
    req.admin = p; next();
  } catch { res.status(401).json({ error: 'invalid_session' }); }
}
const requireOwner = (req, res, next) => (req.admin.role === 'owner' ? next() : res.status(403).json({ error: 'owner_only' }));
// กัน CSRF เพิ่มอีกชั้น: คำขอเปลี่ยนข้อมูลต้องมีหัว X-Requested-With (เบราว์เซอร์ข้ามโดเมนส่งไม่ได้โดยไม่ผ่าน CORS preflight)
const csrfGuard = (req, res, next) => (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('x-requested-with') === 'kyc-admin' ? next() : res.status(403).json({ error: 'csrf' }));
module.exports = { requireAdmin, requireOwner, csrfGuard, cookieOpts };
