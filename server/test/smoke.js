// ทดสอบครบวงจรกับ DB ทดสอบ: ล็อกอิน → แก้จุด → ตรวจ → เผยแพร่ → เกมดึง config → ย้อนกลับ → สิทธิ์ editor
require('dotenv').config();
const assert = require('assert'); const bcrypt = require('bcryptjs'); const pool = require('../src/db');
const server = require('../src/index'); const base = 'http://localhost:' + process.env.PORT;
let cookie = '';
const call = async (m, p, body, hdr = {}) => {
  const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', 'x-requested-with': 'kyc-admin', cookie, ...hdr }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  let j = null; try { j = await r.json(); } catch {} return { s: r.status, j, r };
};
(async () => {
  if (!/test/.test(process.env.DATABASE_URL)) throw new Error('ทดสอบนี้ล้างข้อมูล — ใช้กับ DB ที่ชื่อมี test เท่านั้น');
  await pool.query('DELETE FROM config_versions');
  await pool.query("DELETE FROM checkpoints WHERE checkpoint_id LIKE 'smoke_%'"); await pool.query("DELETE FROM admins WHERE email LIKE 'smoke-%'");
  const h = await bcrypt.hash('smoke-password-1', 4);
  await pool.query("INSERT INTO admins(email,password_hash,role,name) VALUES('smoke-owner@x.test',$1,'owner','Owner'),('smoke-editor@x.test',$1,'editor','Editor')", [h]);
  assert.equal((await call('GET', '/api/admin/draft')).s, 401, 'ไม่ล็อกอินต้อง 401');
  assert.equal((await call('POST', '/api/admin/auth/login', { email: 'smoke-owner@x.test', password: 'wrong' })).s, 401);
  assert.equal((await call('POST', '/api/admin/auth/login', { email: 'smoke-owner@x.test', password: 'smoke-password-1' })).s, 200);
  assert.equal((await call('POST', '/api/admin/checkpoints', { id: 'x' }, { 'x-requested-with': '' })).s, 403, 'ไม่มี header CSRF ต้อง 403');

  const list = (await call('GET', '/api/admin/checkpoints')).j; assert(list.length >= 9, 'seed ต้องมีจุดครบ');
  let d = (await call('GET', '/api/admin/draft')).j; assert.equal(d.errors.length, 0, JSON.stringify(d.errors));
  assert.equal((await call('GET', '/api/config')).s, 404, 'ยังไม่เผยแพร่ = 404');

  // แก้พิกัด: ผิด (นอกไทย) ต้องถูกปฏิเสธ, ถูกต้องต้องผ่าน
  let r = await call('PUT', '/api/admin/checkpoints/wild_banana', { name: 'จุดกินกล้วยป่า', lat: 14.4, lng: 31.0, scene: 'elephant_banana' }); assert.equal(r.s, 400, 'พิกัดนอกไทยต้องถูกปฏิเสธ');
  r = await call('PUT', '/api/admin/checkpoints/wild_banana', { name: 'จุดกินกล้วยป่า', lat: 14.4311, lng: 101.3703, radius: 30, approachRadius: 120, scene: 'elephant_banana' }); assert.equal(r.s, 200);
  r = await call('PUT', '/api/admin/checkpoints/wild_banana', { name: 'x', lat: 14.4, lng: 101.3, scene: 'no_such_scene' }); assert.equal(r.s, 400, 'แม่แบบฉากที่ไม่มีต้องถูกปฏิเสธ');
  r = await call('POST', '/api/admin/checkpoints', { id: 'Bad ID', name: 'x' }); assert.equal(r.s, 400);
  r = await call('POST', '/api/admin/checkpoints', { id: 'smoke_new', name: 'จุดทดสอบใหม่', lat: 14.44, lng: 101.38, scene: 'tiger_secret' }); assert.equal(r.s, 201);
  assert.equal((await call('POST', '/api/admin/checkpoints', { id: 'smoke_new', name: 'ซ้ำ' })).s, 409);

  // ลำดับ: ต้องส่งครบทุกจุด
  const ids = (await call('GET', '/api/admin/checkpoints')).j.map((x) => x.id);
  assert.equal((await call('POST', '/api/admin/checkpoints-order', { ids: ids.slice(1) })).s, 400);
  assert.equal((await call('POST', '/api/admin/checkpoints-order', { ids: [...ids].reverse() })).s, 200);
  assert.equal((await call('GET', '/api/admin/checkpoints')).j[0].id, ids[ids.length - 1]);

  // เผยแพร่
  d = (await call('GET', '/api/admin/draft')).j; assert(d.changed && d.warnings.length > 0, 'มีจุดไม่มีพิกัด = เตือน');
  r = await call('POST', '/api/admin/publish', { note: 'ทดสอบ' }); assert.equal(r.s, 200, JSON.stringify(r.j)); const v1 = r.j.version;
  assert.equal((await call('POST', '/api/admin/publish', {})).s, 409, 'ไม่มีอะไรเปลี่ยน = ไม่เผยแพร่ซ้ำ');
  const pub = await call('GET', '/api/config', null, { origin: 'https://bulansilk.github.io' });
  assert.equal(pub.s, 200); assert.equal(pub.j.schema, 1); assert.equal(pub.j.version, v1);
  assert(pub.j.checkpoints.find((c) => c.id === 'wild_banana').lat === 14.4311);
  assert(pub.j.items && pub.j.items.stamps.length === 6, 'ไอเทมจาก seed');
  assert.equal(pub.r.headers.get('access-control-allow-origin'), 'https://bulansilk.github.io');
  assert.equal((await fetch(base + '/api/config', { headers: { 'if-none-match': pub.r.headers.get('etag') } })).status, 304);

  // ช่องแคบ: จุดถ่ายสัตว์ทับเขตช่องแคบ ต้องบล็อกเผยแพร่
  await call('POST', '/api/admin/checkpoints', { id: 'smoke_strait', name: 'ช่องแคบ', lat: 14.44, lng: 101.38, radius: 40, type: 'strait' });
  r = await call('POST', '/api/admin/publish', {}); assert.equal(r.s, 422, 'วงทับช่องแคบต้องบล็อก'); assert(r.j.errors.some((e) => e.includes('ช่องแคบ')));
  await call('DELETE', '/api/admin/checkpoints/smoke_strait');

  // ย้อนกลับ: ลบจุดใหม่ → เผยแพร่ v2 → ย้อนกลับไป v1 ได้ v3 ที่เนื้อหาเท่า v1
  await call('DELETE', '/api/admin/checkpoints/smoke_new');
  const v2 = (await call('POST', '/api/admin/publish', { note: 'ลบจุด' })).j.version; assert(v2 > v1);
  assert.equal((await call('GET', '/api/config')).j.checkpoints.some((c) => c.id === 'smoke_new'), false);
  const v3 = (await call('POST', `/api/admin/versions/${v1}/rollback`)).j.version; assert(v3 > v2);
  assert.equal((await call('GET', '/api/config')).j.checkpoints.some((c) => c.id === 'smoke_new'), true, 'ย้อนกลับแล้วต้องมีจุดกลับมา');

  // editor: แก้ฉบับร่างได้ แต่เผยแพร่/ย้อนกลับไม่ได้
  cookie = '';
  assert.equal((await call('POST', '/api/admin/auth/login', { email: 'smoke-editor@x.test', password: 'smoke-password-1' })).s, 200);
  assert.equal((await call('GET', '/api/admin/draft')).s, 200);
  assert.equal((await call('POST', '/api/admin/publish', {})).s, 403);
  assert.equal((await call('POST', `/api/admin/versions/${v1}/rollback`)).s, 403);

  // ล้างข้อมูลทดสอบ
  await pool.query("DELETE FROM checkpoints WHERE checkpoint_id LIKE 'smoke_%'");
  await pool.query("DELETE FROM admins WHERE email LIKE 'smoke-%'");
  console.log('ผ่านทั้งหมด ✓'); server.close(); await pool.end();
})().catch(async (e) => { console.error('ล้มเหลว:', e); try { await pool.query("DELETE FROM admins WHERE email LIKE 'smoke-%'"); } catch {} process.exit(1); });
