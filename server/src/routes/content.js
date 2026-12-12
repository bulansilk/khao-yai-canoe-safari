// สัตว์ / ไอเทม / โซน
const path = require('path'); const { pathToFileURL } = require('url');
const express = require('express'); const pool = require('../db'); const { requireOwner } = require('../auth');
const DEF = require('../../data/animal-defaults.json');
const { ID_RE } = require('../lib/config');
const r = express.Router();
const audit = (req, a, t, b, af) => pool.query('INSERT INTO audit_log(admin_id,action,target,before,after) VALUES($1,$2,$3,$4,$5)', [req.admin.adminId, a, t, b == null ? null : JSON.stringify(b), af == null ? null : JSON.stringify(af)]);
const bad = (res, ...details) => res.status(400).json({ error: 'invalid', details });
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const assetExists = async (f) => (await pool.query('SELECT 1 FROM assets WHERE filename=$1', [f])).rowCount > 0;

// ไฟล์ที่อนุญาต: ของที่มากับเกม (ชื่อเปล่า ต้องอยู่ในรายการ builtin) หรือ asset:<ชื่อไฟล์ที่อัปโหลดแล้ว>
async function checkFile(v, kind, label, errs) {
  if (typeof v !== 'string') return errs.push(`${label}: ต้องเป็นชื่อไฟล์`);
  if (v.startsWith('asset:')) { if (!(await assetExists(v.slice(6)))) errs.push(`${label}: ไม่พบไฟล์ที่อัปโหลด`); return; }
  const list = kind === 'model' ? DEF.builtin.models : DEF.builtin.sounds;
  // เสียงที่โค้ดเกมอ้างอยู่แต่ยังไม่มีไฟล์ใน public/sounds ก็ให้เลือกได้ (เกมจัดการไฟล์หายอยู่แล้ว)
  const named = kind === 'sound' ? Object.values(DEF.animals).flatMap((a) => Object.values(a.sounds || {})) : [];
  if (!list.includes(v) && !named.includes(v)) errs.push(`${label}: ไม่รู้จักไฟล์ "${v}"`);
}

// ---- สัตว์ ----
r.get('/animals', async (req, res) => {
  const ov = Object.fromEntries((await pool.query('SELECT animal_id, data FROM animals')).rows.map((x) => [x.animal_id, x.data]));
  const animals = Object.entries(DEF.animals).map(([id, d]) => ({ id, builtin: true, defaults: d, overrides: ov[id] || {} }));
  for (const [id, o] of Object.entries(ov)) if (!DEF.animals[id]) animals.push({ id, builtin: false, defaults: null, overrides: o });
  res.json({ motions: DEF.motions, builtin: DEF.builtin, animals });
});
const IMG_KIND = async (f) => (await pool.query("SELECT 1 FROM assets WHERE filename=$1 AND kind='image'", [f])).rowCount > 0;
// สมุดภาคสนามของสัตว์ (เกมอ่านใน guide.js): สัตว์ที่มากับเกมแก้ได้ fact/card/en/habitat/no/secret · สัตว์ใหม่ตั้งได้ครบ (เพิ่ม enabled/cat/art/sil)
async function cleanGuide(g, builtin, errs) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) { errs.push('ข้อมูลสมุดภาคสนามไม่ถูกต้อง'); return undefined; }
  const o = {};
  if (g.fact !== undefined) { if (typeof g.fact !== 'string' || g.fact.length > 300) errs.push('ข้อความความรู้ยาวเกิน 300 ตัวอักษร'); else o.fact = g.fact.trim(); }
  if (g.card !== undefined) {
    const c = g.card, k = {};
    if (!c || typeof c !== 'object') errs.push('ค่าการ์ดพลังไม่ถูกต้อง');
    else {
      for (const f of ['power', 'speed', 'brain', 'rarity']) if (c[f] !== undefined) { if (!Number.isInteger(c[f]) || c[f] < 1 || c[f] > 5) errs.push(`ค่า ${f} ต้อง 1–5`); else k[f] = c[f]; }
      if (c.special !== undefined) { if (typeof c.special !== 'string' || c.special.length > 40) errs.push('ชื่อพลังพิเศษยาวเกิน 40 ตัวอักษร'); else k.special = c.special.trim(); }
      if (c.text !== undefined) { if (typeof c.text !== 'string' || c.text.length > 160) errs.push('ข้อความพลังพิเศษยาวเกิน 160 ตัวอักษร'); else k.text = c.text.trim(); }
      o.card = k;
    }
  }
  if (g.en !== undefined) { if (typeof g.en !== 'string' || g.en.length > 40) errs.push('ชื่ออังกฤษยาวเกิน 40 ตัวอักษร'); else o.en = g.en.trim(); }
  if (g.habitat !== undefined) { if (!['forest', 'water', 'grass', 'canopy'].includes(g.habitat)) errs.push('ถิ่นที่อยู่ไม่ถูกต้อง'); else o.habitat = g.habitat; }
  if (g.no !== undefined) { if (!Number.isInteger(g.no) || g.no < 1 || g.no > 99) errs.push('เลขที่การ์ดต้อง 1–99'); else o.no = g.no; }
  if (g.secret !== undefined) { if (typeof g.secret !== 'boolean') errs.push('secret ต้องเป็น true/false'); else o.secret = g.secret; }
  if (!builtin) {
    if (g.enabled !== undefined) { if (typeof g.enabled !== 'boolean') errs.push('enabled ต้องเป็น true/false'); else o.enabled = g.enabled; }
    if (g.cat !== undefined) { if (!['big', 'bird', 'monkey', 'reptile'].includes(g.cat)) errs.push('ประเภทสัตว์ไม่ถูกต้อง'); else o.cat = g.cat; }
    for (const f of ['art', 'sil']) if (g[f] !== undefined && g[f] !== '') { if (typeof g[f] !== 'string' || !g[f].startsWith('asset:') || !(await IMG_KIND(g[f].slice(6)))) errs.push(`รูป ${f}: ต้องเลือกจากรูปที่อัปโหลดในคลังไฟล์`); else o[f] = g[f]; }
  }
  return o;
}
async function cleanAnimal(body, isNew, builtin = false) {
  const errs = [], out = {};
  if (body.name !== undefined) { if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 60) errs.push('ชื่อสัตว์ไม่ถูกต้อง'); else out.name = body.name.trim(); }
  if (body.sounds) {
    out.sounds = {};
    for (const k of ['call', 'land', 'voice']) if (body.sounds[k]) { await checkFile(body.sounds[k], 'sound', 'เสียง ' + k, errs); out.sounds[k] = body.sounds[k]; }
  }
  if (body.guide !== undefined) { const g = await cleanGuide(body.guide, builtin, errs); if (g && Object.keys(g).length) out.guide = g; }
  for (const st of ['cute', 'real']) {
    const s = body.styles && body.styles[st]; if (!s) { if (isNew) errs.push('สัตว์ใหม่ต้องมีทั้งสไตล์ cute และ real'); continue; }
    const o = out.styles ||= {}; const t = o[st] = {};
    if (s.file !== undefined) { await checkFile(s.file, 'model', `โมเดล ${st}`, errs); t.file = s.file; } else if (isNew) errs.push(`ต้องเลือกโมเดล ${st}`);
    if (s.height !== undefined) { if (!num(s.height) || s.height < 0.1 || s.height > 8) errs.push(`ความสูง ${st} ต้อง 0.1–8 เมตร`); else t.height = s.height; } else if (isNew) errs.push(`ต้องระบุความสูง ${st}`);
    if (s.dist !== undefined && s.dist !== null) { if (!num(s.dist) || s.dist < 2 || s.dist > 30) errs.push(`ระยะวาง ${st} ต้อง 2–30 เมตร`); else t.dist = s.dist; }
    if (s.turn !== undefined && s.turn !== null) { if (!Number.isInteger(s.turn) || s.turn < -180 || s.turn > 180) errs.push(`หมุนตัว ${st} ต้อง −180..180 องศา`); else t.turn = s.turn; }
    if (s.motion !== undefined) { if (!DEF.motions.includes(s.motion)) errs.push(`ท่า "${s.motion}" ไม่มีในเกม`); else t.motion = s.motion; }
  }
  return { out, errs };
}
r.put('/animals/:id', async (req, res) => {
  const id = req.params.id, builtin = !!DEF.animals[id];
  const old = (await pool.query('SELECT data FROM animals WHERE animal_id=$1', [id])).rows[0];
  if (!builtin && !old) return res.status(404).json({ error: 'not_found' });
  const { out, errs } = await cleanAnimal(req.body, false, builtin); if (errs.length) return bad(res, ...errs);
  await pool.query(`INSERT INTO animals(animal_id,data) VALUES($1,$2) ON CONFLICT(animal_id) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`, [id, JSON.stringify(out)]);
  await audit(req, 'animal.update', id, old && old.data, out); res.json({ ok: true });
});
r.delete('/animals/:id/overrides', async (req, res) => {       // รีเซ็ตกลับเป็นค่าฝังในเกม (สัตว์ใหม่ = ลบสัตว์)
  const used = (await pool.query("SELECT name FROM (SELECT data->>'name' AS name, data->>'animal' AS a FROM checkpoints) x WHERE a=$1 LIMIT 1", [req.params.id])).rowCount;
  if (!DEF.animals[req.params.id] && used) return bad(res, 'สัตว์นี้ยังถูกใช้ในจุดพบสัตว์ — เปลี่ยนจุดก่อน');
  const d = await pool.query('DELETE FROM animals WHERE animal_id=$1 RETURNING data', [req.params.id]);
  if (d.rowCount) await audit(req, 'animal.reset', req.params.id, d.rows[0].data, null); res.json({ ok: true });
});
r.post('/animals', async (req, res) => {
  const id = String(req.body.id || '');
  if (!ID_RE.test(id)) return bad(res, 'id ต้องเป็น a-z 0-9 _');
  if (DEF.animals[id] || (await pool.query('SELECT 1 FROM animals WHERE animal_id=$1', [id])).rowCount) return res.status(409).json({ error: 'id_exists' });
  const { out, errs } = await cleanAnimal(req.body, true); if (!out.name) errs.push('ต้องมีชื่อสัตว์'); if (errs.length) return bad(res, ...errs);
  for (const s of Object.values(out.styles)) s.dist ??= 8;
  await pool.query('INSERT INTO animals(animal_id,data) VALUES($1,$2)', [id, JSON.stringify(out)]);
  await audit(req, 'animal.create', id, null, out); res.status(201).json({ id });
});

// ---- ไอเทม / แสตมป์ ----
const KINDS = ['reward', 'zoneItem', 'stamp'];
r.get('/items', async (req, res) => res.json((await pool.query('SELECT kind,item_id AS id,sort_no,data FROM items ORDER BY kind,sort_no,item_id')).rows.map(({ data, ...x }) => ({ ...x, ...data }))));
async function cleanItem(b) {
  const errs = [], d = {};
  if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 60) errs.push('ต้องมีชื่อ (ไม่เกิน 60 ตัวอักษร)'); else d.name = b.name.trim();
  if (typeof b.img !== 'string' || !b.img) errs.push('ต้องเลือกรูป');
  else if (b.img.startsWith('asset:')) { if (!(await assetExists(b.img.slice(6)))) errs.push('ไม่พบรูปที่อัปโหลด'); else d.img = b.img; }
  else if (!/^[\w.-]{1,120}$/.test(b.img)) errs.push('ชื่อรูปไม่ถูกต้อง'); else d.img = b.img;
  if (b.zone != null && b.zone !== '') { if (typeof b.zone !== 'string' || b.zone.length > 40) errs.push('ชื่อโซนยาวเกิน'); else d.zone = b.zone; }
  return { d, errs };
}
r.post('/items', async (req, res) => {
  const { kind, id } = req.body;
  if (!KINDS.includes(kind) || !ID_RE.test(String(id))) return bad(res, 'kind หรือ id ไม่ถูกต้อง');
  const { d, errs } = await cleanItem(req.body); if (errs.length) return bad(res, ...errs);
  const n = (await pool.query('SELECT COALESCE(MAX(sort_no),-1)+1 AS n FROM items WHERE kind=$1', [kind])).rows[0].n;
  const ins = await pool.query('INSERT INTO items(kind,item_id,sort_no,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [kind, id, n, JSON.stringify(d)]);
  if (!ins.rowCount) return res.status(409).json({ error: 'id_exists' });
  await audit(req, 'item.create', kind + ':' + id, null, d); res.status(201).json({ ok: true });
});
r.put('/items/:kind/:id', async (req, res) => {
  const { d, errs } = await cleanItem(req.body); if (errs.length) return bad(res, ...errs);
  const u = await pool.query('UPDATE items SET data=$3, updated_at=now() WHERE kind=$1 AND item_id=$2 RETURNING 1', [req.params.kind, req.params.id, JSON.stringify(d)]);
  if (!u.rowCount) return res.status(404).json({ error: 'not_found' });
  await audit(req, 'item.update', req.params.kind + ':' + req.params.id, null, d); res.json({ ok: true });
});
r.delete('/items/:kind/:id', async (req, res) => {
  const d = await pool.query('DELETE FROM items WHERE kind=$1 AND item_id=$2', [req.params.kind, req.params.id]);
  if (!d.rowCount) return res.status(404).json({ error: 'not_found' });
  await audit(req, 'item.delete', req.params.kind + ':' + req.params.id); res.json({ ok: true });
});
r.post('/items-order', async (req, res) => {                  // { kind, ids:[ครบทุกตัวของ kind นั้น] }
  const { kind, ids } = req.body;
  if (!KINDS.includes(kind) || !Array.isArray(ids)) return bad(res, 'payload ไม่ถูกต้อง');
  const have = (await pool.query('SELECT item_id FROM items WHERE kind=$1', [kind])).rows.map((x) => x.item_id).sort();
  if (JSON.stringify([...ids].sort()) !== JSON.stringify(have)) return res.status(400).json({ error: 'ids_mismatch' });
  await pool.query('UPDATE items i SET sort_no=v.n FROM (SELECT x AS id,(ord-1)::int AS n FROM unnest($2::text[]) WITH ORDINALITY t(x,ord)) v WHERE i.kind=$1 AND i.item_id=v.id', [kind, ids]);
  res.json({ ok: true });
});

// ---- คะแนน / ภารกิจ / ตรา ----
// ตัวเลขกติกาและตัวตรวจอยู่ในโค้ดเกม (src/progress.js) ที่เดียว — เซิร์ฟเวอร์โหลดไฟล์เดียวกันมาใช้ จึงตรงกับเกมเสมอ (ต้อง deploy จากทั้ง repo)
let PGmod = null;
const progress = async () => (PGmod ||= await import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'src', 'progress.js')).href));
r.get('/scoring', async (req, res) => {
  const P = await progress();
  const { photo, ...rest } = P.SCORING;
  const ov = (await pool.query("SELECT data FROM settings WHERE key='scoring'")).rows[0];
  res.json({
    defaults: {
      points: { photo, ...rest }, levels: P.LEVELS.map((l) => ({ n: l.n, at: l.at, name: l.name })),
      missions: P.MISSIONS.map((m) => ({ id: m.id, icon: m.icon, name: m.name, goal: m.goal, group: m.g })),
      badges: P.BADGES.map((b) => ({ id: b.id, icon: b.icon, name: b.name, how: b.how })),
      claims: Object.entries(P.CLAIMS).map(([code, c]) => ({ code, name: c.name, items: c.items.map((x) => x.join(':')) })),
    },
    overrides: ov ? ov.data : {}, gameUrl: (process.env.GAME_URL || 'https://bulansilk.github.io/khao-yai-canoe-safari/'),
  });
});
r.put('/scoring', async (req, res) => {
  const P = await progress(), v = P.validateScoring(req.body);
  if (!v) return bad(res, 'ค่าที่ส่งมาไม่ถูกต้อง (ตัวเลขอยู่นอกช่วง ระดับไม่เรียงเพิ่ม หรือปิดภารกิจจนเหลือน้อยกว่า 5 ข้อ)');
  const empty = !Object.values(v).some((x) => x && Object.keys(x).length);
  if (empty) await pool.query("DELETE FROM settings WHERE key='scoring'");
  else await pool.query(`INSERT INTO settings(key,data) VALUES('scoring',$1) ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`, [JSON.stringify(v)]);
  await audit(req, 'scoring.update', 'scoring', null, v); res.json({ ok: true });
});

// ---- สวิตช์ฟีเจอร์ ----
let FTmod = null;
const featuresMod = async () => (FTmod ||= await import(pathToFileURL(path.join(__dirname, '..', '..', '..', 'src', 'features.js')).href));
r.get('/features', async (req, res) => {
  const F = await featuresMod(), ov = (await pool.query("SELECT data FROM settings WHERE key='features'")).rows[0];
  res.json({ defs: F.FEATURE_DEFS, overrides: ov ? ov.data : {} });
});
r.put('/features', async (req, res) => {
  const F = await featuresMod(), v = F.validateFeatures(req.body);
  if (!v) return bad(res, 'ค่าที่ส่งมาไม่ถูกต้อง');
  if (!Object.keys(v).length) await pool.query("DELETE FROM settings WHERE key='features'");
  else await pool.query(`INSERT INTO settings(key,data) VALUES('features',$1) ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`, [JSON.stringify(v)]);
  await audit(req, 'features.update', 'features', null, v); res.json({ ok: true });
});

// ---- โซน ----
r.get('/zones', async (req, res) => res.json((await pool.query(`SELECT z.zone_id AS id, z.name, z.sort_no, z.status, (SELECT COUNT(*) FROM checkpoints c WHERE c.zone_id=z.zone_id)::int AS checkpoints FROM zones z ORDER BY sort_no, zone_id`)).rows));
r.post('/zones', async (req, res) => {
  const { id, name } = req.body;
  if (!ID_RE.test(String(id)) || typeof name !== 'string' || !name.trim() || name.length > 60) return bad(res, 'id หรือชื่อโซนไม่ถูกต้อง');
  const n = (await pool.query('SELECT COALESCE(MAX(sort_no),0)+1 AS n FROM zones')).rows[0].n;
  const ins = await pool.query(`INSERT INTO zones(zone_id,name,sort_no,status) VALUES($1,$2,$3,'draft') ON CONFLICT DO NOTHING`, [id, name.trim(), n]);
  if (!ins.rowCount) return res.status(409).json({ error: 'id_exists' });
  await audit(req, 'zone.create', id, null, { name }); res.status(201).json({ ok: true });
});
r.put('/zones/:id', async (req, res) => {
  const { name, status } = req.body;
  if ((name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 60)) || (status !== undefined && !['draft', 'open', 'closed'].includes(status))) return bad(res, 'ข้อมูลโซนไม่ถูกต้อง');
  const u = await pool.query('UPDATE zones SET name=COALESCE($2,name), status=COALESCE($3,status), updated_at=now() WHERE zone_id=$1 RETURNING 1', [req.params.id, name && name.trim(), status]);
  if (!u.rowCount) return res.status(404).json({ error: 'not_found' });
  await audit(req, 'zone.update', req.params.id, null, { name, status }); res.json({ ok: true });
});
module.exports = r;
