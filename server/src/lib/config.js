// ประกอบ "ฉบับร่าง" จากตาราง → snapshot config (schema 1 ตรงกับ src/config.js ฝั่งเกม) + ตรวจก่อนเผยแพร่
const pool = require('../db');

const ID_RE = /^[a-z0-9_]{1,40}$/;
// แม่แบบฉากที่โค้ดเกมรองรับ (เพิ่มเมื่อผมเขียนแม่แบบใหม่ในเกม)
const SCENES = ['elephant_banana', 'elephant_play', 'takong_log', 'tiger_secret', 'macaque_family', 'gibbon_secret', 'pier_finish', 'hobbit_house'];
const BUILTIN_ANIMALS = ['gaur', 'deer', 'hornbill', 'macaque', 'tiger', 'gibbon', 'takong', 'elephant', 'elephant_calf', 'wild_banana'];
const TYPES = ['strait', 'finale'];
// ป้ายที่มีใน public/sign-ar/targets.bin (ตรงกับ SIGN_IDS ใน src/signLock.js)
const SIGNS = ['elephant', 'gaur', 'tiger', 'hornbill', 'deer', 'macaque', 'takong', 'gibbon'];
const num = (v) => typeof v === 'number' && Number.isFinite(v);

function distanceM(a, b) {
  const R = 6371000, d = Math.PI / 180, dLat = (b.lat - a.lat) * d, dLng = (b.lng - a.lng) * d;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ตรวจจุดเดียว — คืนรายการข้อความผิดพลาด (ว่าง = ผ่าน)
function checkCheckpoint(c, id) {
  const e = [];
  if (!ID_RE.test(String(id))) e.push('id ต้องเป็น a-z 0-9 _ ไม่เกิน 40 ตัว');
  if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 80) e.push('ต้องมีชื่อจุด (ไม่เกิน 80 ตัวอักษร)');
  if ((c.lat == null) !== (c.lng == null)) e.push('lat/lng ต้องใส่คู่กัน');
  if (c.lat != null) {
    if (!num(c.lat) || !num(c.lng) || Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180) e.push('พิกัดไม่ถูกต้อง');
    // เกมนี้ใช้ที่เขาใหญ่เท่านั้น — พิกัดนอกประเทศไทยแทบแน่ใจว่าสลับ lat/lng หรือพิมพ์ผิด
    else if (c.lat < 5 || c.lat > 21 || c.lng < 97 || c.lng > 106) e.push('พิกัดอยู่นอกประเทศไทย — สลับ lat/lng หรือเปล่า?');
  }
  if (c.radius != null && (!num(c.radius) || c.radius < 5 || c.radius > 500)) e.push('radius ต้อง 5–500 ม.');
  if (c.approachRadius != null && (!num(c.approachRadius) || c.approachRadius < (c.radius || 30) || c.approachRadius > 1000)) e.push('approachRadius ต้อง ≥ radius และไม่เกิน 1000 ม.');
  if (c.scene != null && !SCENES.includes(c.scene)) e.push(`ไม่รู้จักแม่แบบฉาก "${c.scene}"`);
  if (c.type != null && !TYPES.includes(c.type)) e.push(`type ต้องเป็น ${TYPES.join('/')}`);
  if (c.approachMessage != null && (typeof c.approachMessage !== 'string' || c.approachMessage.length > 200)) e.push('approachMessage ยาวเกิน 200 ตัวอักษร');
  if (c.hours != null && !(Array.isArray(c.hours) && c.hours.length === 2 && c.hours.every((h) => Number.isInteger(h) && h >= 0 && h <= 24))) e.push('hours ต้องเป็น [เริ่ม, สิ้นสุด] ชั่วโมง 0–24');
  if (c.chance != null && (!num(c.chance) || c.chance < 0 || c.chance > 1)) e.push('chance ต้อง 0–1');
  if (c.sign != null) {
    const s = c.sign, within = (v, a, b) => v == null || (num(v) && v >= a && v <= b);
    if (typeof s !== 'object' || !SIGNS.includes(s.id)) e.push('ไม่รู้จักป้ายนี้');
    else if (!within(s.ox, -10, 10) || !within(s.oz, -10, 10) || !within(s.sc, 0.1, 10)) e.push('ตำแหน่งจากป้ายต้อง -10 ถึง 10 และตัวคูณขนาด 0.1–10');
  }
  return e;
}

// asset:<ไฟล์> (อ้างถึงไฟล์ที่อัปโหลด) → URL เต็มของเซิร์ฟเวอร์นี้ ตอนประกอบ snapshot (ย้ายโดเมนทีหลังก็แค่เปลี่ยน PUBLIC_BASE_URL แล้วเผยแพร่ใหม่)
const mediaBase = () => (process.env.PUBLIC_BASE_URL || 'http://localhost:' + (process.env.PORT || 4000)).replace(/\/+$/, '') + '/media/';
function resolveAssets(v) {
  if (typeof v === 'string') return v.startsWith('asset:') ? mediaBase() + v.slice(6) : v;
  if (Array.isArray(v)) return v.map(resolveAssets);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveAssets(x)]));
  return v;
}
async function buildDraft() {
  const [cps, ans, its] = await Promise.all([
    pool.query(`SELECT c.checkpoint_id, c.data, c.zone_id FROM checkpoints c LEFT JOIN zones z USING(zone_id)
                WHERE c.enabled AND (z.zone_id IS NULL OR z.status = 'open') ORDER BY COALESCE(z.sort_no, 0), c.sort_no, c.checkpoint_id`),
    pool.query('SELECT animal_id, data FROM animals ORDER BY animal_id'),
    pool.query('SELECT kind, item_id, data FROM items ORDER BY kind, sort_no, item_id'),
  ]);
  const cfg = { schema: 1 };
  cfg.checkpoints = cps.rows.map((r) => ({ ...r.data, id: r.checkpoint_id }));
  const sc = (await pool.query("SELECT data FROM settings WHERE key='scoring'")).rows[0];
  if (sc) cfg.scoring = sc.data;
  const ft = (await pool.query("SELECT data FROM settings WHERE key='features'")).rows[0];
  if (ft) cfg.features = ft.data;
  const animals = {};
  for (const r of ans.rows) if (r.data && Object.keys(r.data).length) animals[r.animal_id] = r.data;
  if (Object.keys(animals).length) cfg.animals = animals;
  if (its.rows.length) {
    const key = { reward: 'rewards', zoneItem: 'zoneItems', stamp: 'stamps' };
    cfg.items = {};
    for (const r of its.rows) (cfg.items[key[r.kind]] ||= []).push({ ...r.data, id: r.item_id });
  }
  return resolveAssets(cfg);
}

// ตรวจทั้งก้อนก่อนเผยแพร่: errors = บล็อก, warnings = เตือนแต่เผยแพร่ได้
function checkDraft(cfg) {
  const errors = [], warnings = [];
  const seen = new Set();
  for (const c of cfg.checkpoints || []) {
    if (seen.has(c.id)) errors.push(`จุด id ซ้ำ: ${c.id}`);
    seen.add(c.id);
    for (const m of checkCheckpoint(c, c.id)) errors.push(`จุด "${c.name || c.id}": ${m}`);
    if (c.lat == null) warnings.push(`จุด "${c.name || c.id}" ยังไม่มีพิกัด — เกมจะข้ามจุดนี้`);
    if (c.animal && !BUILTIN_ANIMALS.includes(c.animal) && !(cfg.animals && cfg.animals[c.animal])) errors.push(`จุด "${c.name || c.id}": ไม่รู้จักสัตว์ "${c.animal}"`);
  }
  // กฎความปลอดภัยเดียวกับเกม: วงถ่ายสัตว์ห้ามทับเขตช่องแคบ (เกมจะตัดจุดนั้นทิ้งเงียบๆ)
  const located = (cfg.checkpoints || []).filter((c) => num(c.lat) && num(c.lng));
  for (const z of located.filter((c) => c.type === 'strait')) {
    for (const c of located) {
      if (c.type === 'strait' || !(c.animal || c.scene || c.sign)) continue;
      if (distanceM(c, z) < (c.radius || 30) + (z.radius || 40)) errors.push(`จุด "${c.name}" วงถ่ายภาพทับเขตช่องแคบ "${z.name}" — เกมจะตัดจุดนี้ทิ้ง (ต้องอยู่ก่อนถึงช่องแคบ)`);
    }
  }
  // จุดสองจุดที่วงทับกันมาก (ผู้เล่นยืนที่เดียวแล้วเด้งสองฉาก)
  for (let i = 0; i < located.length; i++) for (let j = i + 1; j < located.length; j++) {
    const a = located[i], b = located[j];
    if (distanceM(a, b) < Math.min(a.radius || 30, b.radius || 30)) warnings.push(`จุด "${a.name}" กับ "${b.name}" อยู่ซ้อนกัน`);
  }
  const usesMedia = JSON.stringify(cfg).includes('/media/');
  if (usesMedia && process.env.NODE_ENV === 'production' && !process.env.PUBLIC_BASE_URL) errors.push('ต้องตั้ง PUBLIC_BASE_URL บนเซิร์ฟเวอร์ ก่อนเผยแพร่ไฟล์ที่อัปโหลด');
  return { errors, warnings };
}

module.exports = { buildDraft, checkDraft, checkCheckpoint, SCENES, SIGNS, BUILTIN_ANIMALS, ID_RE };
