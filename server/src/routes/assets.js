const express = require('express'); const fs = require('fs'); const path = require('path');
const pool = require('../db'); const { prepare } = require('../lib/assets');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const r = express.Router();
const audit = (req, a, t, b) => pool.query('INSERT INTO audit_log(admin_id,action,target,after) VALUES($1,$2,$3,$4)', [req.admin.adminId, a, t, b ? JSON.stringify(b) : null]);

r.get('/assets', async (req, res) => {
  const rows = (await pool.query('SELECT asset_id,kind,filename,original_name,bytes,info,created_at FROM assets ORDER BY created_at DESC')).rows;
  res.json(rows);
});
// อัปโหลดดิบ: PUT /assets?kind=model&name=tiger.glb  body = ไบต์ของไฟล์ (Content-Type: application/octet-stream)
r.put('/assets', express.raw({ type: '*/*', limit: '16mb' }), async (req, res) => {
  const kind = String(req.query.kind || ''), name = String(req.query.name || '');
  if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'invalid', details: ['ไม่มีไฟล์'] });
  let p; try { p = prepare(kind, name, req.body); } catch (e) { return res.status(400).json({ error: 'invalid', details: [e.message] }); }
  const dest = path.join(UPLOAD_DIR, p.filename);
  if (!fs.existsSync(dest)) fs.writeFileSync(dest, req.body);
  const ins = await pool.query(`INSERT INTO assets(kind,filename,original_name,bytes,sha256,info,uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(filename) DO NOTHING RETURNING asset_id`, [kind, p.filename, name.slice(0, 120), req.body.length, p.sha, JSON.stringify(p.info), req.admin.adminId]);
  if (ins.rowCount) await audit(req, 'asset.upload', p.filename, { kind, bytes: req.body.length });
  res.status(ins.rowCount ? 201 : 200).json({ filename: p.filename, duplicate: !ins.rowCount, warnings: p.info.warnings || [], info: p.info });
});
r.delete('/assets/:filename', async (req, res) => {
  const f = req.params.filename;
  const used = (await pool.query(`SELECT 1 FROM animals WHERE data::text LIKE $1 UNION ALL SELECT 1 FROM items WHERE data::text LIKE $1 LIMIT 1`, [`%asset:${f}%`])).rowCount;
  if (used) return res.status(409).json({ error: 'in_use', details: ['ไฟล์นี้ยังถูกใช้อยู่ในสัตว์/ไอเทม (ฉบับร่าง) — ถอดออกก่อน'] });
  const live = (await pool.query('SELECT 1 FROM config_versions WHERE snapshot::text LIKE $1 AND version=(SELECT MAX(version) FROM config_versions) LIMIT 1', [`%/media/${f}%`])).rowCount;
  if (live) return res.status(409).json({ error: 'in_use', details: ['ไฟล์นี้ยังอยู่ในเวอร์ชันที่ผู้เล่นใช้อยู่ — เผยแพร่เวอร์ชันที่ไม่ใช้ไฟล์นี้ก่อน'] });
  const d = await pool.query('DELETE FROM assets WHERE filename=$1', [f]);
  if (!d.rowCount) return res.status(404).json({ error: 'not_found' });
  try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(f))); } catch { /* ไม่มีแล้ว */ }
  await audit(req, 'asset.delete', f); res.json({ ok: true });
});
module.exports = { router: r, UPLOAD_DIR };
