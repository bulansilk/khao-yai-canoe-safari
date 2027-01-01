require('dotenv').config();
const express = require('express');
// Express 4 ไม่จับ rejection ของ async handler → ส่งเข้า next(err) (กันโปรเซสล้มจากคำขอเดียว — แพตช์เดียวกับแอปคาเฟ่)
const Layer = require('express/lib/router/layer');
Layer.prototype.handle_request = function (req, res, next) {
  const fn = this.handle; if (fn.length > 3) return next();
  try { const x = fn(req, res, next); if (x && typeof x.catch === 'function') x.catch(next); } catch (e) { next(e); }
};
const cors = require('cors'); const cookieParser = require('cookie-parser'); const path = require('path'); const fs = require('fs');
const pool = require('./db'); const { csrfGuard } = require('./auth');
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) { console.error('ต้องตั้ง JWT_SECRET (อย่างน้อย 24 ตัวอักษร)'); process.exit(1); }

const app = express();
app.set('trust proxy', 1); app.disable('x-powered-by');
app.use((req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin'); next(); });
app.use(express.json({ limit: '1mb' })); app.use(cookieParser());

// config สาธารณะ — เกมบน GitHub Pages ดึงข้ามโดเมน (อ่านอย่างเดียว ไม่ใช้ cookie จึงเปิด CORS กว้างได้)
app.get('/api/config', cors({ origin: true, methods: ['GET'], maxAge: 600 }), async (req, res) => {
  const row = (await pool.query('SELECT snapshot FROM config_versions ORDER BY version DESC LIMIT 1')).rows[0];
  if (!row) return res.status(404).json({ error: 'not_published' });
  const etag = 'W/"v' + row.snapshot.version + '"';
  res.setHeader('ETag', etag); res.setHeader('Cache-Control', 'public, max-age=60');
  if (req.get('if-none-match') === etag) return res.status(304).end();
  res.json(row.snapshot);
});
app.get('/health', async (req, res) => { await pool.query('SELECT 1'); res.json({ ok: true }); });

// ไฟล์ที่อัปโหลด: ชื่อไฟล์มี hash ของเนื้อหา → แคชถาวรได้; เปิด CORS ให้เกม (GitHub Pages) โหลดโมเดล/เสียง/รูปข้ามโดเมน
const { UPLOAD_DIR } = require('./routes/assets');
app.use('/media', cors({ origin: true, methods: ['GET'], maxAge: 86400 }), express.static(UPLOAD_DIR, { immutable: true, maxAge: '365d', index: false, dotfiles: 'deny' }));
// ไฟล์ที่มากับเกม (โมเดล/เสียง/รูป) ให้หน้าพรีวิวในแอดมินใช้ (มีเมื่อ deploy จากทั้ง repo)
const gamePublic = path.join(__dirname, '..', '..', 'public');
if (fs.existsSync(gamePublic)) for (const d of ['models', 'sounds', 'ui']) app.use('/game-assets/' + d, express.static(path.join(gamePublic, d), { index: false, maxAge: '1h' }));

// สาธารณะ: หน้า/API ของลูกเรือ + รับเหตุการณ์ทริปนิรนาม (กันด้วยความลับในลิงก์/ตรวจรูปแบบ/จำกัดอัตรา)
app.use(require('./routes/crew').router);
app.use(require('./routes/staff').router);

// API แอดมิน: same-origin เท่านั้น (ไม่เปิด CORS) + ตัวกัน CSRF
app.use('/api/admin/auth', csrfGuard, require('./routes/auth'));
app.use('/api/admin', csrfGuard, require('./routes/admin'));

// หน้าแอดมิน (build แล้วอยู่ ../admin/dist)
const adminDist = path.join(__dirname, '..', '..', 'admin', 'dist');
if (fs.existsSync(adminDist)) { app.use('/admin', express.static(adminDist)); app.get('/admin/*', (req, res) => res.sendFile(path.join(adminDist, 'index.html'))); }

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'server_error' }); });
const port = process.env.PORT || 4000;
require('./bootstrap')().catch((e) => console.error('[bootstrap] ล้มเหลว:', e.message));
module.exports = app.listen(port, () => console.log(`KYC admin API on :${port}`));
