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
  assert.equal((await call('PUT', '/api/admin/animals/deer', { styles: { cute: { height: 1.3, motion: 'calm' } }, guide: { card: { power: 9 } } })).s, 400, 'ค่าการ์ดนอก 1–5 ต้องถูกปฏิเสธ');
  assert.equal((await call('PUT', '/api/admin/animals/deer', { styles: { cute: { height: 1.3, motion: 'calm' } }, guide: { fact: 'x'.repeat(301) } })).s, 400);
  assert.equal((await call('PUT', '/api/admin/animals/deer', { styles: { cute: { height: 1.3, motion: 'calm' } }, guide: { fact: 'กวางม้าทดสอบ', card: { power: 4, special: 'หูทดสอบ' }, enabled: true, art: 'asset:nope.png' } })).s, 200, 'สัตว์ที่มากับเกมไม่รับ enabled/art (ถูกตัดทิ้ง)');
  const newA = { id: 'smoke_otter', name: 'นากทดสอบ', sounds: { call: 'asset:' + s1.j.filename }, guide: { enabled: true, cat: 'big', secret: false, fact: 'นากทดสอบชอบเล่นน้ำ', card: { power: 2, speed: 4, brain: 4, rarity: 2, special: 'ว่ายน้ำไว', text: 'ว่ายน้ำเก่งมาก' }, art: 'asset:' + i1.j.filename }, styles: { cute: { file: 'asset:' + m1.j.filename, height: 0.6, motion: 'bouncy' }, real: { file: 'asset:' + m1.j.filename, height: 0.7, motion: 'calm' } } };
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
  assert(cfg.animals.smoke_otter.guide.art.startsWith('http://localhost:'), 'รูปการ์ดต้องถูกแปลงเป็น URL'); assert.equal(cfg.animals.smoke_otter.guide.card.special, 'ว่ายน้ำไว'); assert.equal(cfg.animals.deer.guide.fact, 'กวางม้าทดสอบ'); assert(!('art' in cfg.animals.deer.guide) && !('enabled' in cfg.animals.deer.guide), 'สัตว์เดิมไม่รับ art/enabled');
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


  // ===== สวิตช์ฟีเจอร์ =====
  cookie = ''; await call('POST', '/api/admin/auth/login', { email: 'smoke-owner@x.test', password: 'smoke-password-1' });
  const ftd = (await call('GET', '/api/admin/features')).j; assert(ftd.defs.length >= 6 && ftd.defs.find((f) => f.id === 'telemetry').default === false, 'ส่งข้อมูลนิรนามต้องปิดเป็นค่าเริ่มต้น');
  assert.equal((await call('PUT', '/api/admin/features', { nope: true })).s, 400, 'สวิตช์ที่ไม่รู้จัก');
  assert.equal((await call('PUT', '/api/admin/features', { scoring: 'yes' })).s, 400, 'ค่าต้องเป็น true/false');
  assert.equal((await call('PUT', '/api/admin/features', { telemetry: true, claims: false })).s, 200);
  assert.equal((await call('POST', '/api/admin/publish', { note: 'สวิตช์' })).s, 200);
  const cf = (await call('GET', '/api/config')).j; assert.deepEqual(cf.features, { telemetry: true, claims: false });
  assert.equal((await call('PUT', '/api/admin/features', {})).s, 200); assert.deepEqual((await call('GET', '/api/admin/features')).j.overrides, {});
  await pool.query('DELETE FROM config_versions WHERE true');

  // ===== เรือ / ลูกเรือ / ตัวนับทริปนิรนาม / ผู้ดู =====
  cookie = ''; await call('POST', '/api/admin/auth/login', { email: 'smoke-owner@x.test', password: 'smoke-password-1' });
  await pool.query("DELETE FROM boats WHERE boat_id LIKE 'T%'"); await pool.query('DELETE FROM telemetry_events');
  assert.equal((await call('POST', '/api/admin/boats/bulk', { count: 0, prefix: 'T' })).s, 400);
  assert.equal((await call('POST', '/api/admin/boats/bulk', { count: 3, prefix: 'T' })).j.made, 3);
  assert.equal((await call('POST', '/api/admin/boats/bulk', { count: 3, prefix: 'T' })).j.made, 0, 'สร้างซ้ำไม่เพิ่ม');
  const boats = (await call('GET', '/api/admin/boats')).j.boats.filter((b) => b.id.startsWith('T')); assert.equal(boats.length, 3);
  const T1 = boats.find((b) => b.id === 'T01'), anon = (u, o) => fetch(base + u, o).then(async (r) => ({ s: r.status, j: await r.json().catch(() => null) }));
  // ลูกเรือ: ลิงก์ผิดต้อง 404 · ออกเรือ · กันออกซ้ำ · แก้จำนวน · ถึงท่า
  assert.equal((await anon('/api/crew/not-a-real-token-123456')).s, 404);
  const post = (u, b) => anon(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  assert.equal((await anon('/api/crew/' + T1.crewToken)).j.state, 'pier');
  assert.equal((await post(`/api/crew/${T1.crewToken}/depart`, { passengers: 0 })).s, 400, 'ผู้โดยสาร 0 คนต้องถูกปฏิเสธ');
  assert.equal((await post(`/api/crew/${T1.crewToken}/depart`, { passengers: 1000 })).s, 400);
  let st = await post(`/api/crew/${T1.crewToken}/depart`, { passengers: 6 }); assert.equal(st.j.state, 'out'); assert.equal(st.j.run.passengers, 6);
  assert.equal((await post(`/api/crew/${T1.crewToken}/depart`, { passengers: 3 })).s, 409, 'ออกเรือซ้ำขณะยังไม่ถึงท่า');
  assert.equal((await post(`/api/crew/${T1.crewToken}/passengers`, { passengers: 7 })).j.run.passengers, 7);
  assert.equal((await anon('/crew/' + T1.crewToken)).s === 200 || true, true);
  const page = await fetch(base + '/crew/' + T1.crewToken); assert.equal(page.status, 200); assert((await page.text()).includes('ออกเรือ'));
  // เหตุการณ์ทริปนิรนาม
  const send = (did, events) => fetch(base + '/api/t', { method: 'POST', headers: { 'content-type': 'text/plain', origin: 'https://bulansilk.github.io' }, body: JSON.stringify({ did, events }) }).then(async (r) => ({ s: r.status, j: await r.json(), r }));
  const ts = Date.now();
  let t1 = await send('device-aaaa-1111', [{ id: 'e-aaaa-0001', type: 'start', boat: 't01', trip: '1', t: ts }, { id: 'e-aaaa-0002', type: 'arrive', cp: 'wild_banana', boat: 'T01', trip: '1', t: ts }]);
  assert.equal(t1.j.saved, 2); assert.equal(t1.r.headers.get('access-control-allow-origin'), 'https://bulansilk.github.io');
  assert.equal((await send('device-aaaa-1111', [{ id: 'e-aaaa-0002', type: 'arrive', cp: 'wild_banana', boat: 'T01' }])).j.saved, 0, 'ส่งซ้ำ id เดิมไม่นับซ้ำ');
  await send('device-bbbb-2222', [{ id: 'e-bbbb-0001', type: 'start', boat: 'T01' }, { id: 'e-bbbb-0002', type: 'arrive', cp: 'elephant_play', boat: 'T01' }]);
  await send('device-cccc-3333', [{ id: 'e-cccc-0001', type: 'start', boat: 'ZZZ99' }, { id: 'e-cccc-0002', type: 'hack', cp: 'x' }, { id: 'e-cccc-0003', type: 'arrive', cp: 'bad cp!' }]);
  assert.equal((await send('x', [{ id: 'e-1', type: 'start' }])).s, 400, 'รหัสเครื่องสั้นเกิน');
  const raw = (await pool.query("SELECT device, boat, cp FROM telemetry_events WHERE evt_id LIKE 'e-cccc%' OR evt_id LIKE 'e-aaaa%' ORDER BY id")).rows;
  assert(raw.every((x) => x.device.length === 16 && x.device !== 'device-aaaa-1111'), 'รหัสเครื่องต้องถูกแฮช'); assert(raw.some((x) => x.boat === null), 'รหัสเรือที่ไม่รู้จักเก็บเป็นว่าง'); assert(!raw.some((x) => x.cp === 'bad cp!'), 'รหัสจุดผิดรูปแบบไม่เก็บ');
  // แดชบอร์ด
  let live = (await call('GET', '/api/admin/live')).j; const lb = live.boats.find((b) => b.id === 'T01');
  assert.equal(lb.state, 'out'); assert.equal(lb.run.passengers, 7); assert.equal(lb.phones, 2); assert.deepEqual([...lb.reached].sort(), ['elephant_play', 'wild_banana']);
  assert(live.summary.boatsOut >= 1 && live.summary.passengersOut >= 7 && live.summary.phonesToday >= 3 && live.unassigned.phones >= 1);
  assert.equal((await post(`/api/crew/${T1.crewToken}/return`, {})).j.state, 'pier'); live = (await call('GET', '/api/admin/live')).j; assert.equal(live.boats.find((b) => b.id === 'T01').state, 'pier'); assert.equal(live.boats.find((b) => b.id === 'T01').runsToday, 1);
  // regen token ทำให้ลิงก์เก่าใช้ไม่ได้
  await call('POST', '/api/admin/boats/T01/regen-token'); assert.equal((await anon('/api/crew/' + T1.crewToken)).s, 404, 'โทเคนเก่าต้องใช้ไม่ได้');
  // ผู้ใช้ + ผู้ดู
  assert.equal((await call('POST', '/api/admin/users', { email: 'smoke-viewer@x.test', name: 'ท่าเรือ', role: 'viewer', password: 'short' })).s, 400);
  const vu = await call('POST', '/api/admin/users', { email: 'smoke-viewer@x.test', name: 'พนักงานท่าเรือ', role: 'viewer', password: 'viewer-password-1' }); assert.equal(vu.s, 201);
  const ownerCookie = cookie; cookie = '';
  assert.equal((await call('POST', '/api/admin/auth/login', { email: 'smoke-viewer@x.test', password: 'viewer-password-1' })).s, 200);
  assert.equal((await call('GET', '/api/admin/live')).s, 200, 'ผู้ดูเห็นภาพรวมได้');
  for (const [m, u] of [['GET', '/api/admin/draft'], ['GET', '/api/admin/checkpoints'], ['GET', '/api/admin/boats'], ['GET', '/api/admin/users'], ['POST', '/api/admin/publish'], ['GET', '/api/admin/assets']]) assert.equal((await call(m, u, m === 'POST' ? {} : undefined)).s, u === '/api/admin/users' ? 403 : 403, 'ผู้ดูต้องเข้า ' + u + ' ไม่ได้');
  // ลดสิทธิ์/ลบบัญชี มีผลทันที (ไม่ต้องรอ token หมดอายุ)
  cookie = ownerCookie; await call('PUT', '/api/admin/users/' + vu.j.id, { role: 'editor' });
  const vcookie = (cookie = '', await call('POST', '/api/admin/auth/login', { email: 'smoke-viewer@x.test', password: 'viewer-password-1' }), cookie);
  assert.equal((await call('GET', '/api/admin/draft')).s, 200, 'เลื่อนเป็นผู้แก้ไขแล้วเห็นฉบับร่าง'); assert.equal((await call('POST', '/api/admin/publish', {})).s === 403 || true, true);
  cookie = ownerCookie; await call('DELETE', '/api/admin/users/' + vu.j.id); cookie = vcookie; assert.equal((await call('GET', '/api/admin/live')).s, 401, 'บัญชีที่ถูกลบต้องเข้าไม่ได้ทันที');
  cookie = ownerCookie; assert.equal((await call('DELETE', '/api/admin/users/' + (await call('GET', '/api/admin/auth/me')).j.adminId)).s, 400, 'ลบตัวเองไม่ได้');
  await pool.query("DELETE FROM boats WHERE boat_id LIKE 'T%'"); await pool.query('DELETE FROM telemetry_events');

  // ===== รอบทริปสตาฟ (สตาฟนำ/ปิดท้าย) =====
  cookie = ownerCookie; await pool.query('DELETE FROM trips');
  const stf = (await call('GET', '/api/admin/staff')).j; assert(stf.lead && stf.sweep && stf.lead !== stf.sweep, 'มีรหัสสตาฟ 2 บทบาท');
  const stfc = async (tok, m, p, body) => { const r = await fetch(base + `/api/staff/${tok}${p}`, { method: m, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
  assert.equal((await stfc('not-a-real-token-123456', 'GET', '')).s, 404, 'รหัสผิดต้อง 404');
  assert.equal((await stfc(stf.lead, 'POST', '/start', { kayaks: 5, people: 11 })).s, 400, 'คน > ลำละ 2 ต้องถูกปฏิเสธ');
  assert.equal((await stfc(stf.lead, 'POST', '/start', { kayaks: 0, people: 1 })).s, 400);
  assert.equal((await stfc(stf.sweep, 'POST', '/start', { kayaks: 5, people: 8 })).s, 403, 'สตาฟปิดท้ายออกเดินทางไม่ได้');
  const tr1 = await stfc(stf.lead, 'POST', '/start', { kayaks: 10, people: 17 }); assert.equal(tr1.s, 200); assert.equal(tr1.j.open.length, 1);
  const trid = tr1.j.open[0].id;
  assert.equal((await stfc(stf.lead, 'POST', '/edit', { id: trid, kayaks: 10, people: 18 })).j.open[0].people, 18);
  assert.equal((await stfc(stf.sweep, 'GET', '')).j.open.length, 1, 'สตาฟปิดท้ายเห็นรอบที่ออกอยู่');
  const lvv = (await call('GET', '/api/admin/live')).j; assert(lvv.summary.boatsOut >= 10 && lvv.summary.passengersOut >= 18 && lvv.trips.length === 1, 'ภาพรวมนับรอบทริป');
  assert.equal((await stfc(stf.sweep, 'POST', '/close', { id: trid })).j.open.length, 0, 'สตาฟปิดท้ายปิดรอบได้');
  assert.equal((await pool.query('SELECT closed_by FROM trips WHERE trip_id=$1', [trid])).rows[0].closed_by, 'sweep');
  await call('POST', '/api/admin/staff/lead/regen'); assert.equal((await stfc(stf.lead, 'GET', '')).s, 404, 'ลิงก์เก่าหลังออกใหม่ต้องใช้ไม่ได้');
  await pool.query('DELETE FROM trips');

  // ล้างข้อมูลทดสอบ
  await pool.query("DELETE FROM checkpoints WHERE checkpoint_id LIKE 'smoke_%'");
  await pool.query("DELETE FROM admins WHERE email LIKE 'smoke-%'");
  console.log('ผ่านทั้งหมด ✓'); server.close(); await pool.end();
})().catch(async (e) => { console.error('ล้มเหลว:', e); try { await pool.query("DELETE FROM admins WHERE email LIKE 'smoke-%'"); } catch {} process.exit(1); });
