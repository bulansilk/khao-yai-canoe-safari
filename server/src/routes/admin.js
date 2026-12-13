const express = require('express'); const pool = require('../db');
const { requireAdmin, requireOwner, denyViewer } = require('../auth');
const { buildDraft, checkDraft, checkCheckpoint, SCENES, SIGNS, BUILTIN_ANIMALS, ID_RE } = require('../lib/config');
const r = express.Router();
r.use(requireAdmin);
r.use(require('./live'));            // ภาพรวมวัน (ผู้ดูเข้าได้) · เรือ · ผู้ใช้ — แต่ละเส้นทางกันสิทธิ์ของตัวเอง
r.use(denyViewer);                 // จากนี้ลงไป ผู้ดู (viewer) เข้าไม่ได้
r.use(require('./content'));
r.use(require('./assets').router);

const audit = (req, action, target, before, after) =>
  pool.query('INSERT INTO audit_log(admin_id,action,target,before,after) VALUES($1,$2,$3,$4,$5)', [req.admin.adminId, action, target, before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after)]);

// ฟิลด์ของจุดที่แอดมินแก้ได้ (ตัวอื่นที่ส่งมาถูกทิ้ง กันขยะเข้า config สาธารณะ)
const CP_FIELDS = ['name', 'lat', 'lng', 'radius', 'approachRadius', 'approachMessage', 'scene', 'animal', 'type', 'hours', 'chance', 'fleeRadius', 'sign'];
function pickCp(body) {
  const d = {};
  for (const k of CP_FIELDS) if (body[k] !== undefined && body[k] !== null && body[k] !== '') d[k] = body[k];
  return d;
}

r.get('/meta', async (req, res) => {
  const extra = (await pool.query('SELECT animal_id FROM animals')).rows.map((x) => x.animal_id).filter((id) => !BUILTIN_ANIMALS.includes(id));
  res.json({ scenes: SCENES, signs: SIGNS, animals: [...BUILTIN_ANIMALS, ...extra] });
});

// ---- จุดพบสัตว์ ----
r.get('/checkpoints', async (req, res) => {
  const { rows } = await pool.query('SELECT checkpoint_id AS id, zone_id, sort_no, enabled, data, updated_at FROM checkpoints ORDER BY sort_no, checkpoint_id');
  res.json(rows.map(({ data, ...x }) => ({ ...x, ...data })));
});
r.post('/checkpoints', async (req, res) => {
  const id = String(req.body.id || '');
  const data = pickCp(req.body), errs = checkCheckpoint(data, id);
  if (errs.length) return res.status(400).json({ error: 'invalid', details: errs });
  const sort = (await pool.query('SELECT COALESCE(MAX(sort_no),-1)+1 AS n FROM checkpoints')).rows[0].n;
  const zone = req.body.zone_id || null;
  if (zone && !(await pool.query('SELECT 1 FROM zones WHERE zone_id=$1', [zone])).rows.length) return res.status(400).json({ error: 'invalid', details: ['ไม่พบโซนนี้'] });
  const ins = await pool.query('INSERT INTO checkpoints(checkpoint_id,zone_id,sort_no,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING checkpoint_id', [id, zone, sort, data]);
  if (!ins.rowCount) return res.status(409).json({ error: 'id_exists' });
  await audit(req, 'checkpoint.create', id, null, data);
  res.status(201).json({ id });
});
r.put('/checkpoints/:id', async (req, res) => {
  const id = req.params.id;
  const old = (await pool.query('SELECT * FROM checkpoints WHERE checkpoint_id=$1', [id])).rows[0];
  if (!old) return res.status(404).json({ error: 'not_found' });
  const data = pickCp(req.body), errs = checkCheckpoint(data, id);
  if (errs.length) return res.status(400).json({ error: 'invalid', details: errs });
  const enabled = typeof req.body.enabled === 'boolean' ? req.body.enabled : old.enabled;
  const zone = req.body.zone_id === undefined ? old.zone_id : (req.body.zone_id || null);
  if (zone && !(await pool.query('SELECT 1 FROM zones WHERE zone_id=$1', [zone])).rows.length) return res.status(400).json({ error: 'invalid', details: ['ไม่พบโซนนี้'] });
  // ฟิลด์ที่ไม่ได้ส่งมา = ลบออก (ฟอร์มส่งค่าครบทุกครั้ง) แต่คงฟิลด์เสริมที่แอดมินยังไม่มีหน้าแก้ (_todo ฯลฯ)
  const keep = Object.fromEntries(Object.entries(old.data).filter(([k]) => !CP_FIELDS.includes(k)));
  await pool.query('UPDATE checkpoints SET data=$2, enabled=$3, zone_id=$4, updated_at=now() WHERE checkpoint_id=$1', [id, { ...keep, ...data }, enabled, zone]);
  await audit(req, 'checkpoint.update', id, old.data, data);
  res.json({ ok: true });
});
r.delete('/checkpoints/:id', async (req, res) => {
  const old = (await pool.query('DELETE FROM checkpoints WHERE checkpoint_id=$1 RETURNING data', [req.params.id])).rows[0];
  if (!old) return res.status(404).json({ error: 'not_found' });
  await audit(req, 'checkpoint.delete', req.params.id, old.data, null);
  res.json({ ok: true });
});
r.post('/checkpoints-order', async (req, res) => {           // body: { ids: [ลำดับใหม่ของ id ทั้งหมด] }
  const ids = req.body.ids;
  if (!Array.isArray(ids) || !ids.every((x) => typeof x === 'string')) return res.status(400).json({ error: 'invalid_payload' });
  const have = (await pool.query('SELECT checkpoint_id FROM checkpoints')).rows.map((x) => x.checkpoint_id).sort();
  if (JSON.stringify([...ids].sort()) !== JSON.stringify(have)) return res.status(400).json({ error: 'ids_mismatch' });   // ต้องส่งครบทุกจุด กันลำดับเพี้ยนจากหน้าจอค้าง
  await pool.query('UPDATE checkpoints c SET sort_no=v.n FROM (SELECT x AS id, (ord-1)::int AS n FROM unnest($1::text[]) WITH ORDINALITY AS t(x,ord)) v WHERE c.checkpoint_id=v.id', [ids]);
  await audit(req, 'checkpoint.reorder', '', null, ids);
  res.json({ ok: true });
});

// ---- ฉบับร่าง / เผยแพร่ ----
const latest = async () => (await pool.query('SELECT version, snapshot, note, created_at FROM config_versions ORDER BY version DESC LIMIT 1')).rows[0] || null;
// เทียบเนื้อหาแบบไม่สนลำดับคีย์ (jsonb จัดเรียงคีย์ใหม่เอง) และไม่นับ version/publishedAt
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const strip = (c) => { const { version, publishedAt, ...rest } = c; return JSON.stringify(canon(rest)); };
r.get('/draft', async (req, res) => {
  const cfg = await buildDraft(), chk = checkDraft(cfg), live = await latest();
  res.json({ config: cfg, ...chk, liveVersion: live ? live.version : 0, changed: !live || strip(live.snapshot) !== strip(cfg) });
});
r.post('/publish', requireOwner, async (req, res) => {
  const cfg = await buildDraft(), chk = checkDraft(cfg);
  if (chk.errors.length) return res.status(422).json({ error: 'validation_failed', ...chk });
  const live = await latest();
  if (live && strip(live.snapshot) === strip(cfg)) return res.status(409).json({ error: 'nothing_to_publish' });
  const note = String(req.body.note || '').slice(0, 300);
  // เลขเวอร์ชันมาจาก SERIAL; ใส่ลงใน snapshot ด้วย (เกมเทียบเลขกันถอยเวอร์ชัน)
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const v = (await c.query("SELECT nextval(pg_get_serial_sequence('config_versions','version')) AS v")).rows[0].v;
    const snap = { ...cfg, version: Number(v), publishedAt: new Date().toISOString() };
    await c.query('INSERT INTO config_versions(version,snapshot,note,published_by) VALUES($1,$2,$3,$4)', [v, snap, note, req.admin.adminId]);
    await c.query('COMMIT');
    await audit(req, 'publish', 'v' + v, null, { note });
    res.json({ version: Number(v), warnings: chk.warnings });
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
});
r.get('/versions', async (req, res) => {
  res.json((await pool.query('SELECT v.version, v.note, v.created_at, a.name AS by FROM config_versions v LEFT JOIN admins a ON a.admin_id=v.published_by ORDER BY version DESC LIMIT 50')).rows);
});
// ย้อนกลับ = เผยแพร่ snapshot เก่าซ้ำเป็นเลขเวอร์ชันใหม่ (เกมไม่ถอยเลขเอง จึงต้องเป็นเลขใหม่) — ฉบับร่างไม่ถูกแตะ
r.post('/versions/:v/rollback', requireOwner, async (req, res) => {
  const old = (await pool.query('SELECT snapshot FROM config_versions WHERE version=$1', [req.params.v])).rows[0];
  if (!old) return res.status(404).json({ error: 'not_found' });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const v = (await c.query("SELECT nextval(pg_get_serial_sequence('config_versions','version')) AS v")).rows[0].v;
    const snap = { ...old.snapshot, version: Number(v), publishedAt: new Date().toISOString() };
    await c.query('INSERT INTO config_versions(version,snapshot,note,published_by) VALUES($1,$2,$3,$4)', [v, snap, `ย้อนกลับไปเวอร์ชัน ${req.params.v}`, req.admin.adminId]);
    await c.query('COMMIT');
    await audit(req, 'rollback', 'v' + req.params.v, null, { newVersion: Number(v) });
    res.json({ version: Number(v) });
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
});
r.get('/audit', async (req, res) => {
  res.json((await pool.query('SELECT l.id, l.action, l.target, l.created_at, a.name AS by FROM audit_log l LEFT JOIN admins a USING(admin_id) ORDER BY l.id DESC LIMIT 100')).rows);
});
module.exports = r;
