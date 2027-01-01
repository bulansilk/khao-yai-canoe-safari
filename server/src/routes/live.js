// หน้า "ภาพรวมวันนี้" (ผู้ดูเข้าได้) + จัดการเรือ + จัดการผู้ใช้
const express = require('express'); const crypto = require('crypto'); const bcrypt = require('bcryptjs');
const pool = require('../db'); const { requireOwner, denyViewer } = require('../auth');
const { sweep } = require('./crew');
const r = express.Router();
const BKK = "'Asia/Bangkok'";
const audit = (req, a, t, af) => pool.query('INSERT INTO audit_log(admin_id,action,target,after) VALUES($1,$2,$3,$4)', [req.admin.adminId, a, t, af ? JSON.stringify(af) : null]);
const bad = (res, ...d) => res.status(400).json({ error: 'invalid', details: d });
const BOAT_RE = /^[A-Za-z0-9]{1,6}$/;
const newToken = () => crypto.randomBytes(16).toString('base64url');

// ---------- ภาพรวมวัน (ทุกบทบาทที่ล็อกอิน) ----------
r.get('/live', async (req, res) => {
  await sweep();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : (await pool.query(`SELECT (now() AT TIME ZONE ${BKK})::date::text AS d`)).rows[0].d;
  const range = `((($1::date)::timestamp AT TIME ZONE ${BKK})), ((($1::date + 1)::timestamp AT TIME ZONE ${BKK}))`;
  const isToday = date === (await pool.query(`SELECT (now() AT TIME ZONE ${BKK})::date::text AS d`)).rows[0].d;
  const [boats, runs, ev, cps, act, trips] = await Promise.all([
    pool.query('SELECT boat_id, name, capacity, active FROM boats ORDER BY boat_id'),
    pool.query(`SELECT run_id, boat_id, departed_at, returned_at, passengers FROM boat_runs WHERE departed_at < (($1::date + 1)::timestamp AT TIME ZONE ${BKK}) AND (returned_at IS NULL OR returned_at >= (($1::date)::timestamp AT TIME ZONE ${BKK})) ORDER BY departed_at`, [date]),
    pool.query(`SELECT boat, device, type, cp, at FROM telemetry_events WHERE at >= (($1::date)::timestamp AT TIME ZONE ${BKK}) AND at < (($1::date + 1)::timestamp AT TIME ZONE ${BKK}) ORDER BY at`, [date]),
    pool.query("SELECT checkpoint_id AS id, data->>'name' AS name FROM checkpoints WHERE enabled AND jsonb_typeof(data->'lat') = 'number' AND data->>'type' IS DISTINCT FROM 'strait' ORDER BY sort_no, checkpoint_id"),
    pool.query("SELECT COUNT(DISTINCT device)::int AS n FROM telemetry_events WHERE at > now() - interval '15 minutes'"),
    pool.query(`SELECT trip_id, started_at, returned_at, kayaks, people, closed_by FROM trips WHERE started_at >= (($1::date)::timestamp AT TIME ZONE ${BKK}) AND started_at < (($1::date + 1)::timestamp AT TIME ZONE ${BKK}) ORDER BY started_at`, [date]),
  ]);
  const cpName = Object.fromEntries(cps.rows.map((c) => [c.id, c.name]));
  const per = {}; const unassigned = { devices: new Set() };
  for (const e of ev.rows) {
    const k = e.boat || '_';
    const b = (per[k] ||= { devices: new Set(), reached: [], last: null, lastAt: null, finished: new Set() });
    b.devices.add(e.device); b.lastAt = e.at;
    if (e.type === 'arrive' && e.cp) { if (!b.reached.includes(e.cp)) b.reached.push(e.cp); b.last = e.cp; }
    if (e.type === 'finish') b.finished.add(e.device);
  }
  const rows = boats.rows.map((b) => {
    const rs = runs.rows.filter((x) => x.boat_id === b.boat_id), open = rs.find((x) => !x.returned_at);
    const p = per[b.boat_id] || { devices: new Set(), reached: [], last: null, lastAt: null, finished: new Set() };
    return {
      id: b.boat_id, name: b.name, capacity: b.capacity, active: b.active, state: open ? 'out' : 'pier',
      run: open ? { departedAt: open.departed_at, passengers: open.passengers } : null,
      runsToday: rs.length, passengersToday: rs.reduce((a, x) => a + x.passengers, 0),
      phones: p.devices.size, finished: p.finished.size, reached: p.reached, last: p.last ? { id: p.last, name: cpName[p.last] || p.last } : null, lastAt: p.lastAt,
    };
  }).filter((b) => b.active || b.runsToday || b.phones);
  const un = per._ || { devices: new Set(), reached: [] };
  const byCp = cps.rows.map((c) => ({ id: c.id, name: c.name, boats: rows.filter((b) => b.reached.includes(c.id)).length }));
  const out = rows.filter((b) => b.state === 'out');
  res.json({
    date, isToday, now: new Date().toISOString(),
    summary: {
      boatsOut: out.length + trips.rows.filter((t) => !t.returned_at).reduce((a, t) => a + t.kayaks, 0), boatsRanToday: rows.filter((b) => b.runsToday).length + trips.rows.reduce((a, t) => a + t.kayaks, 0), runsToday: rows.reduce((a, b) => a + b.runsToday, 0) + trips.rows.length,
      passengersOut: out.reduce((a, b) => a + b.run.passengers, 0) + trips.rows.filter((t) => !t.returned_at).reduce((a, t) => a + t.people, 0), passengersToday: rows.reduce((a, b) => a + b.passengersToday, 0) + trips.rows.reduce((a, t) => a + t.people, 0),
      phonesToday: new Set(ev.rows.map((e) => e.device)).size, phonesActive: isToday ? act.rows[0].n : null,
    },
    trips: trips.rows.map((t) => ({ id: t.trip_id, startedAt: t.started_at, returnedAt: t.returned_at, kayaks: t.kayaks, people: t.people, closedBy: t.closed_by })),
    checkpoints: cps.rows, boats: rows, byCheckpoint: byCp, unassigned: { phones: un.devices.size },
  });
});

// ---------- เรือ (owner/editor) ----------
r.get('/boats', denyViewer, async (req, res) => {
  const rows = (await pool.query('SELECT boat_id, name, capacity, active, crew_token FROM boats ORDER BY boat_id')).rows;
  res.json({
    boats: rows.map((b) => ({ id: b.boat_id, name: b.name, capacity: b.capacity, active: b.active, crewToken: b.crew_token })),
    gameUrl: process.env.GAME_URL || 'https://bulansilk.github.io/khao-yai-canoe-safari/', serverUrl: (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
  });
});
r.post('/boats/bulk', denyViewer, async (req, res) => {          // สร้าง B01..Bnn รวดเดียว (ข้ามที่มีแล้ว)
  const n = Number(req.body.count), prefix = String(req.body.prefix || 'B').toUpperCase();
  if (!Number.isInteger(n) || n < 1 || n > 40 || !/^[A-Z]{1,2}$/.test(prefix)) return bad(res, 'จำนวนต้อง 1–40 และตัวนำหน้า 1–2 ตัวอักษร');
  let made = 0;
  for (let i = 1; i <= n; i++) {
    const id = prefix + String(i).padStart(2, '0');
    made += (await pool.query('INSERT INTO boats(boat_id,name,crew_token) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [id, 'เรือ ' + id, newToken()])).rowCount;
  }
  await audit(req, 'boat.bulk', prefix, { count: n, made }); res.json({ made });
});
r.put('/boats/:id', denyViewer, async (req, res) => {
  const { name, capacity, active } = req.body;
  if ((name != null && (typeof name !== 'string' || name.length > 40)) || (capacity != null && !(Number.isInteger(capacity) && capacity >= 1 && capacity <= 60)) || (active != null && typeof active !== 'boolean')) return bad(res, 'ข้อมูลเรือไม่ถูกต้อง');
  const u = await pool.query('UPDATE boats SET name=COALESCE($2,name), capacity=COALESCE($3,capacity), active=COALESCE($4,active) WHERE boat_id=$1 RETURNING 1', [req.params.id, name, capacity, active]);
  if (!u.rowCount) return res.status(404).json({ error: 'not_found' });
  await audit(req, 'boat.update', req.params.id, { name, capacity, active }); res.json({ ok: true });
});
r.post('/boats/:id/regen-token', denyViewer, async (req, res) => {   // ลิงก์ลูกเรือหลุด/เปลี่ยนคน → ออกลิงก์ใหม่ ของเก่าใช้ไม่ได้ทันที
  const u = await pool.query('UPDATE boats SET crew_token=$2 WHERE boat_id=$1 RETURNING 1', [req.params.id, newToken()]);
  if (!u.rowCount) return res.status(404).json({ error: 'not_found' });
  await audit(req, 'boat.regen', req.params.id); res.json({ ok: true });
});
// แก้ไขรอบเรือย้อนหลัง (ลูกเรือลืมกด/กรอกผิด) — เจ้าของ/ผู้แก้ไขเท่านั้น
r.post('/boats/:id/close-run', denyViewer, async (req, res) => {
  const u = await pool.query("UPDATE boat_runs SET returned_at=now(), closed_by='admin' WHERE boat_id=$1 AND returned_at IS NULL RETURNING 1", [req.params.id]);
  await audit(req, 'boat.closeRun', req.params.id); res.json({ closed: u.rowCount });
});

// ---------- บัตรสตาฟ (สตาฟนำ / ปิดท้าย) ----------
r.get('/staff', denyViewer, async (req, res) => {
  const rows = (await pool.query('SELECT role, token FROM staff_tokens')).rows;
  res.json({ lead: (rows.find((x) => x.role === 'lead') || {}).token || null, sweep: (rows.find((x) => x.role === 'sweep') || {}).token || null });
});
r.post('/staff/:role/regen', denyViewer, async (req, res) => {             // บัตรหาย/เปลี่ยนคน → ออกลิงก์ใหม่ ของเก่าใช้ไม่ได้ทันที
  if (!['lead', 'sweep'].includes(req.params.role)) return bad(res, 'บทบาทไม่ถูกต้อง');
  await pool.query('INSERT INTO staff_tokens(role, token) VALUES($1,$2) ON CONFLICT (role) DO UPDATE SET token=EXCLUDED.token, updated_at=now()', [req.params.role, newToken()]);
  await audit(req, 'staff.regen', req.params.role); res.json({ ok: true });
});
r.post('/trips/:id/close', denyViewer, async (req, res) => {              // แก้ย้อนหลัง: สตาฟลืมกดถึงท่า
  const u = await pool.query("UPDATE trips SET returned_at=now(), closed_by='admin' WHERE trip_id=$1 AND returned_at IS NULL RETURNING 1", [Number(req.params.id)]);
  await audit(req, 'trip.close', req.params.id); res.json({ closed: u.rowCount });
});

// ---------- ผู้ใช้แอดมิน (owner) ----------
r.get('/users', requireOwner, async (req, res) => res.json((await pool.query('SELECT admin_id AS id, email, name, role, created_at FROM admins ORDER BY admin_id')).rows));
r.post('/users', requireOwner, async (req, res) => {
  const { email, name, role, password } = req.body;
  if (typeof email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !['owner', 'editor', 'viewer'].includes(role) || typeof password !== 'string' || password.length < 10 || (name != null && String(name).length > 60)) return bad(res, 'อีเมล/บทบาทไม่ถูกต้อง หรือรหัสผ่านสั้นกว่า 10 ตัว');
  const ins = await pool.query('INSERT INTO admins(email,password_hash,role,name) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING admin_id', [email.trim().toLowerCase(), await bcrypt.hash(password, 10), role, String(name || '').trim()]);
  if (!ins.rowCount) return res.status(409).json({ error: 'email_exists' });
  await audit(req, 'user.create', email, { role }); res.status(201).json({ id: ins.rows[0].admin_id });
});
r.put('/users/:id', requireOwner, async (req, res) => {
  const id = Number(req.params.id), { role, name, password } = req.body;
  if ((role != null && !['owner', 'editor', 'viewer'].includes(role)) || (password != null && (typeof password !== 'string' || password.length < 10)) || (name != null && String(name).length > 60)) return bad(res, 'ข้อมูลไม่ถูกต้อง (รหัสผ่านต้อง ≥10 ตัว)');
  if (role && role !== 'owner' && id === req.admin.adminId) return bad(res, 'ลดสิทธิ์ตัวเองไม่ได้ (กันไม่เหลือเจ้าของ)');
  const hash = password ? await bcrypt.hash(password, 10) : null;
  const u = await pool.query('UPDATE admins SET role=COALESCE($2,role), name=COALESCE($3,name), password_hash=COALESCE($4,password_hash) WHERE admin_id=$1 RETURNING 1', [id, role, name, hash]);
  if (!u.rowCount) return res.status(404).json({ error: 'not_found' });
  await audit(req, 'user.update', String(id), { role, passwordChanged: !!password }); res.json({ ok: true });
});
r.delete('/users/:id', requireOwner, async (req, res) => {
  const id = Number(req.params.id); if (id === req.admin.adminId) return bad(res, 'ลบบัญชีตัวเองไม่ได้');
  const d = await pool.query('DELETE FROM admins WHERE admin_id=$1', [id]);
  if (!d.rowCount) return res.status(404).json({ error: 'not_found' });
  await audit(req, 'user.delete', String(id)); res.json({ ok: true });
});
module.exports = r;
