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


  // ===== เฟส 3-4: ไฟล์ / สัตว์ / ไอเทม / โซน =====
  cookie = ''; await call('POST', '/api/admin/auth/login', { email: 'smoke-owner@x.test', password: 'smoke-password-1' });
  const fs = require('fs'), path = require('path');
  const up = async (kind, name, buf) => { const r = await fetch(base + `/api/admin/assets?kind=${kind}&name=${encodeURIComponent(name)}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream', 'x-requested-with': 'kyc-admin', cookie }, body: buf }); return { s: r.status, j: await r.json() }; };
  const glb = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'models', 'deer_cute.glb'));
  assert.equal((await up('model', 'x.glb', Buffer.from('not a glb at all, just text'))).s, 400, 'ไฟล์ปลอมต้องถูกปฏิเสธ');
  assert.equal((await up('model', 'x.exe', glb)).s, 400, 'นามสกุลผิดต้องถูกปฏิเสธ');
  assert.equal((await up('sound', 'x.mp3', glb)).s, 400, 'เสียงปลอมต้องถูกปฏิเสธ');
  assert.equal((await up('model', 'x.glb', Buffer.concat([glb, Buffer.from('x')]))).s, 400, 'GLB ขนาดไม่ตรง header ต้องถูกปฏิเสธ');
  const m1 = await up('model', 'Smoke Deer.glb', glb); assert.equal(m1.s, 201, JSON.stringify(m1.j)); assert(m1.j.info.triangles > 0);
  assert.equal((await up('model', 'Smoke Deer.glb', glb)).j.duplicate, true, 'อัปซ้ำ = ไม่สร้างใหม่');
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(200)]);
  const s1 = await up('sound', 'call.mp3', mp3); assert.equal(s1.s, 201);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]);
  const i1 = await up('image', 'stamp.png', png); assert.equal(i1.s, 201);
  const media = await fetch(base + '/media/' + m1.j.filename, { headers: { origin: 'https://bulansilk.github.io' } });
  assert.equal(media.status, 200); assert.equal(media.headers.get('access-control-allow-origin'), 'https://bulansilk.github.io'); assert((await media.arrayBuffer()).byteLength === glb.length);

  const an = (await call('GET', '/api/admin/animals')).j; assert(an.animals.find((a) => a.id === 'tiger').builtin && an.motions.includes('bouncy'));
  assert.equal((await call('PUT', '/api/admin/animals/deer', { styles: { cute: { height: 99 } } })).s, 400, 'สูงเกินต้องถูกปฏิเสธ');
  assert.equal((await call('PUT', '/api/admin/animals/deer', { styles: { cute: { motion: 'moonwalk' } } })).s, 400, 'ท่าที่ไม่มีต้องถูกปฏิเสธ');
  assert.equal((await call('PUT', '/api/admin/animals/deer', { styles: { cute: { file: '../../etc/passwd' } } })).s, 400, 'path แปลกต้องถูกปฏิเสธ');
  assert.equal((await call('PUT', '/api/admin/animals/deer', { styles: { cute: { height: 1.3, motion: 'calm' } } })).s, 200);
  const newA = { id: 'smoke_otter', name: 'นากทดสอบ', sounds: { call: 'asset:' + s1.j.filename }, styles: { cute: { file: 'asset:' + m1.j.filename, height: 0.6, motion: 'bouncy' }, real: { file: 'asset:' + m1.j.filename, height: 0.7, motion: 'calm' } } };
  assert.equal((await call('POST', '/api/admin/animals', { ...newA, styles: { cute: newA.styles.cute } })).s, 400, 'สัตว์ใหม่ต้องมีครบสองสไตล์');
  assert.equal((await call('POST', '/api/admin/animals', newA)).s, 201);
  assert.equal((await call('DELETE', '/api/admin/assets/' + m1.j.filename)).s, 409, 'ไฟล์ที่ใช้อยู่ห้ามลบ');

  assert.equal((await call('POST', '/api/admin/items', { kind: 'stamp', id: 'smoke_stamp', name: 'แสตมป์ทดสอบ', img: 'asset:' + i1.j.filename })).s, 201);
  assert.equal((await call('POST', '/api/admin/items', { kind: 'stamp', id: 'smoke_bad', name: 'x', img: 'asset:nope.png' })).s, 400);
  assert.equal((await call('POST', '/api/admin/zones', { id: 'smoke_zone', name: 'โซนทดสอบ' })).s, 201);
  assert.equal((await call('POST', '/api/admin/checkpoints', { id: 'smoke_zcp', name: 'จุดในโซนใหม่', lat: 14.45, lng: 101.39, scene: 'gibbon_secret', zone_id: 'smoke_zone' })).s, 201);

  r = await call('POST', '/api/admin/publish', { note: 'เฟส 3-4' }); assert.equal(r.s, 200, JSON.stringify(r.j));
  let cfg = (await call('GET', '/api/config')).j;
  assert(!cfg.checkpoints.some((c) => c.id === 'smoke_zcp'), 'โซนที่ยังเป็นฉบับร่างต้องไม่ถูกเผยแพร่');
  assert.equal(cfg.animals.deer.styles.cute.height, 1.3);
  assert(cfg.animals.smoke_otter.styles.cute.file.startsWith('http://localhost:' + process.env.PORT + '/media/'), 'asset: ต้องถูกแปลงเป็น URL เต็ม');
  assert(cfg.items.stamps.find((x) => x.id === 'smoke_stamp').img.includes('/media/'));
  assert.equal((await call('DELETE', '/api/admin/assets/' + m1.j.filename)).s, 409);
  await call('PUT', '/api/admin/zones/smoke_zone', { status: 'open' });
  assert.equal((await call('POST', '/api/admin/publish', {})).s, 200); cfg = (await call('GET', '/api/config')).j;
  assert(cfg.checkpoints.some((c) => c.id === 'smoke_zcp'), 'เปิดโซนแล้วจุดต้องปรากฏ');
  fs.writeFileSync(path.join(__dirname, 'last-config.json'), JSON.stringify(cfg));
  // ล้าง
  await pool.query("DELETE FROM checkpoints WHERE checkpoint_id LIKE 'smoke_%'"); await pool.query("DELETE FROM zones WHERE zone_id LIKE 'smoke_%'");
  await pool.query("DELETE FROM animals WHERE animal_id LIKE 'smoke_%' OR animal_id='deer'"); await pool.query("DELETE FROM items WHERE item_id LIKE 'smoke_%'");
  await pool.query("DELETE FROM config_versions WHERE true"); const up2 = await pool.query("DELETE FROM assets WHERE filename IN ($1,$2,$3) RETURNING filename", [m1.j.filename, s1.j.filename, i1.j.filename]);
  for (const x of up2.rows) { try { fs.unlinkSync(path.join(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'), x.filename)); } catch {} }


  // ===== คะแนน/ภารกิจ/ตรา =====
  cookie = ''; await call('POST', '/api/admin/auth/login', { email: 'smoke-owner@x.test', password: 'smoke-password-1' });
  let sc = (await call('GET', '/api/admin/scoring')).j;
  assert.equal(sc.defaults.levels.length, 5); assert(sc.defaults.missions.length >= 10); assert(sc.defaults.claims.some((c) => c.code === 'cafe'));
  assert.equal((await call('PUT', '/api/admin/scoring', { points: { rareBonus: -5 } })).s, 400, 'แต้มติดลบต้องถูกปฏิเสธ');
  assert.equal((await call('PUT', '/api/admin/scoring', { levels: [{ at: 0, name: 'a' }, { at: 50, name: 'b' }, { at: 50, name: 'c' }, { at: 90, name: 'd' }, { at: 99, name: 'e' }] })).s, 400, 'ระดับต้องเพิ่มขึ้นเรื่อยๆ');
  assert.equal((await call('PUT', '/api/admin/scoring', { missions: Object.fromEntries(sc.defaults.missions.slice(0, 12).map((m) => [m.id, { enabled: false }])) })).s, 400, 'ปิดภารกิจจนเหลือ <5 ข้อต้องถูกปฏิเสธ');
  const good = { points: { rareBonus: 70, photo: { 2: 25 }, repeat: [1, 0.4, 0] }, levels: [0, 120, 300, 500, 800].map((at, i) => ({ at, name: 'ระดับทดสอบ' + (i + 1) })), missions: { sp3: { goal: 2 }, evening: { enabled: false } }, badges: { dusk: { enabled: false } } };
  assert.equal((await call('PUT', '/api/admin/scoring', good)).s, 200);
  assert.equal((await call('GET', '/api/admin/scoring')).j.overrides.points.rareBonus, 70);
  assert.equal((await call('POST', '/api/admin/publish', { note: 'คะแนน' })).s, 200);
  const cfg2 = (await call('GET', '/api/config')).j; assert.equal(cfg2.scoring.points.rareBonus, 70); assert.equal(cfg2.scoring.levels[4].at, 800);
  fs.writeFileSync(path.join(__dirname, 'last-config.json'), JSON.stringify(cfg2));
  assert.equal((await call('PUT', '/api/admin/scoring', {})).s, 200, 'ส่งว่าง = ล้างกลับค่าเดิม'); assert.deepEqual((await call('GET', '/api/admin/scoring')).j.overrides, {});
  await pool.query("DELETE FROM config_versions WHERE true");

  // ล้างข้อมูลทดสอบ
  await pool.query("DELETE FROM checkpoints WHERE checkpoint_id LIKE 'smoke_%'");
  await pool.query("DELETE FROM admins WHERE email LIKE 'smoke-%'");
  console.log('ผ่านทั้งหมด ✓'); server.close(); await pool.end();
})().catch(async (e) => { console.error('ล้มเหลว:', e); try { await pool.query("DELETE FROM admins WHERE email LIKE 'smoke-%'"); } catch {} process.exit(1); });
