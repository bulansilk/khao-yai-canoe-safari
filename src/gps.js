// GPS geofence + เสียงแจ้งเตือน (iPhone Safari สั่นเครื่องผ่านเว็บไม่ได้ จึงใช้เสียง+ภาพ)

import { configCheckpoints } from './config.js';
import { feature } from './features.js';
const TEST_KEY = 'kyc_test_point';
const EXIT_MARGIN = 20; // ต้องออกนอกวงเกิน radius+10 ม. ถึงจะแจ้งใหม่ได้ (กัน GPS กระเพื่อม)

// เปิดลิงก์ ?test=lat,lng ครั้งเดียว -> เก็บในมือถือ แล้วลบออกจาก URL (พิกัดส่วนตัวไม่ขึ้น GitHub)
export function readTestPointFromUrl() {
  const params = new URLSearchParams(location.search);
  const ts = params.get('testscene');
  if (ts === 'clear') localStorage.removeItem('kyc_test_scene'); else if (ts) localStorage.setItem('kyc_test_scene', ts);
  const q = params.get('test');
  if (q === 'clear') {
    localStorage.removeItem(TEST_KEY);
  } else if (q) {
    const [lat, lng] = q.split(',').map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      localStorage.setItem(TEST_KEY, JSON.stringify({ lat, lng }));
    }
  }
  if (q || ts) history.replaceState(null, '', location.pathname);
}

export function saveTestPoint(lat, lng) {
  localStorage.setItem(TEST_KEY, JSON.stringify({ lat, lng }));
}

export function getPositionOnce() {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      reject,
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    )
  );
}

// จุดทดสอบจะแสดงอะไรตอนถึงจุด: ?testscene=elephant_banana|elephant_play (จำในมือถือ) ไม่ตั้ง = กระทิง
function testTarget() {
  const sc = localStorage.getItem('kyc_test_scene');
  // ตะกอง: ปิดการหนีเพราะเข้าใกล้ (fleeRadius 0) — ยืนที่จุดทดสอบจะได้ไม่หนีทันที
  if (sc && sc.startsWith('animal:')) return { animal: sc.slice(7), fleeRadius: 0 };   // เช่น ?testscene=animal:deer
  return sc ? { scene: sc, fleeRadius: 0 } : { animal: 'gaur' };
}

export async function loadCheckpoints(baseUrl) {
  let list = [];
  try {
    const fromCfg = configCheckpoints();                       // config ที่แอดมินเผยแพร่ (ถ้ามี) แทนที่ไฟล์ฝัง
    const r = fromCfg ? { json: async () => ({ checkpoints: fromCfg }) } : await fetch(baseUrl + 'data/checkpoints.json', { cache: 'no-cache' });
    // จุดที่ยังไม่มีพิกัดจริง (lat/lng เป็น null) เป็นแค่แม่แบบ — ข้ามไป ไม่งั้นระยะจะคำนวณเป็น NaN
    list = dropOverlapping(((await r.json()).checkpoints || []).filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng)))
      .filter((c) => feature('finale') || !(c.scene === 'pier_finish' || c.type === 'finale'));      // สวิตช์ "จุดสิ้นสุด/โชว์อำลา" ปิด = ไม่มีจุดนี้ให้เข้า
  } catch (e) { console.warn('โหลด checkpoints.json ไม่ได้', e); }
  try {
    const t = JSON.parse(localStorage.getItem(TEST_KEY) || 'null');
    if (t) list.push({ id: 'test', name: 'จุดทดสอบ', lat: t.lat, lng: t.lng, radius: 30, approachRadius: 100, approachMessage: 'ชู่!! เงียบๆ นะ ใกล้ถึงจุดแล้ว มีเพื่อนตัวใหญ่กำลังมา', type: 'test', ...testTarget() });
  } catch { /* ignore */ }
  return list;
}

// ความปลอดภัย: จุดถ่ายสัตว์ (animal/scene) ต้องอยู่ก่อนถึงช่องแคบ (type 'strait') — ถ้าวงของจุดถ่ายทับเขตช่องแคบ ตัดจุดนั้นทิ้ง
// (ไม่ให้ผู้เล่นเปิดกล้องถ่ายสัตว์ในช่องแคบ) พร้อมเตือนใน console
export function dropOverlapping(list) {
  const zones = list.filter((c) => c.type === 'strait');
  return list.filter((c) => {
    if (c.type === 'strait' || !(c.animal || c.scene || c.sign)) return true;
    const bad = zones.find((z) => distanceM(c, z) < (c.radius || 30) + (z.radius || 40));
    if (bad) console.warn(`[checkpoints] ตัดจุด "${c.name}" ออก: วงถ่ายภาพทับเขตช่องแคบ "${bad.name}" (ต้องอยู่ก่อนถึงช่องแคบ)`);
    return !bad;
  });
}

export function distanceM(a, b) {
  const R = 6371000, d = Math.PI / 180;
  const dLat = (b.lat - a.lat) * d, dLng = (b.lng - a.lng) * d;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ต้องสร้างตอนกดปุ่มของผู้ใช้ (iOS ถึงจะยอมเล่นเสียง)
export function createAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = AC ? new AC() : null;
  const bufCache = new Map();
  if (ctx) ctx.resume();
  return {
    // เสียงเตือน "ใกล้ถึงแล้ว" เบากว่าตอนถึงจุด (2 โน้ตต่ำ)
    soft() {
      if (!ctx) return;
      [[523, 0], [659, 0.22]].forEach(([f, t]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const t0 = ctx.currentTime + t;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
        o.connect(g).connect(ctx.destination);
        o.start(t0); o.stop(t0 + 0.4);
      });
    },
    // เล่นไฟล์เสียง (เช่น เสียงสัตว์) ถ้าไม่มีไฟล์หรือเล่นไม่ได้ ก็เงียบ ไม่ขึ้น error
    async play(url) {
      if (!ctx || !url) return;
      try {
        let buf = bufCache.get(url);
        if (!buf) {
          const r = await fetch(url);
          if (!r.ok) return;
          buf = await ctx.decodeAudioData(await r.arrayBuffer());
          bufCache.set(url, buf);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start();
      } catch { /* เงียบ */ }
    },
    chime() {
      if (!ctx) return;
      [[880, 0], [1320, 0.18], [880, 0.36], [1320, 0.54]].forEach(([f, t]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const t0 = ctx.currentTime + t;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        o.connect(g).connect(ctx.destination);
        o.start(t0); o.stop(t0 + 0.18);
      });
    },
  };
}

// onStatus({state:'nopoints'|'waiting'|'denied'|'ok', nearest, dist, acc, inside})
// onEnter(checkpoint)
export function startGps(checkpoints, { onStatus, onEnter, onApproach, onExit }) {
  if (!checkpoints.length) { onStatus({ state: 'nopoints' }); return null; }
  if (!navigator.geolocation) { onStatus({ state: 'denied' }); return null; }
  onStatus({ state: 'waiting' });
  const inside = new Set();
  const approached = new Set();
  let last = null; const recent = [];                                  // fix ก่อนหน้า ไว้คำนวณความเร็วเอง เมื่อเครื่องไม่ส่ง coords.speed
  return navigator.geolocation.watchPosition(
    (pos) => {
      const raw = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      let speed = Number.isFinite(pos.coords.speed) ? pos.coords.speed : null;       // เมตร/วินาที
      if (speed == null && last) { const dt = (pos.timestamp - last.t) / 1000; if (dt >= 1) speed = distanceM(last, raw) / dt; }      // ความเร็วคิดจากพิกัดดิบ (ตอบสนองเร็ว)
      last = { lat: raw.lat, lng: raw.lng, t: pos.timestamp };
      // ตัวกรองตำแหน่ง: ค่าเฉลี่ยเคลื่อนที่ 5 ค่าล่าสุด กันตำแหน่งกระโดดจากสัญญาณ GPS ไม่นิ่ง (สัตว์โผล่-หายสลับกัน) · ออกจากจุดต้องห่างเกินรัศมี + 20 ม. (hysteresis)
      recent.push(raw); if (recent.length > 5) recent.shift();
      const me = { lat: recent.reduce((a, p) => a + p.lat, 0) / recent.length, lng: recent.reduce((a, p) => a + p.lng, 0) / recent.length };
      let nearest = null, best = Infinity; const dists = {};
      for (const c of checkpoints) {
        const d = distanceM(me, c); dists[c.id] = d;
        if (d < best) { best = d; nearest = c; }
        const r = c.radius || (c.sign ? 25 : 30);      // จุดล็อกด้วยป้ายใช้รัศมี 25 ม.
        const ar = c.approachRadius || 120; // ระยะ "ใกล้ถึงแล้ว"
        if (!approached.has(c.id) && d <= ar) { approached.add(c.id); if (d > r && onApproach) onApproach(c); }
        else if (approached.has(c.id) && d > ar + 20) approached.delete(c.id);
        if (!inside.has(c.id) && d <= r) { inside.add(c.id); onEnter(c); }
        else if (inside.has(c.id) && d > r + EXIT_MARGIN) { inside.delete(c.id); if (onExit) onExit(c); }
      }
      onStatus({ state: 'ok', nearest, dist: best, acc: pos.coords.accuracy, inside: inside.has(nearest.id), dists, speed });
    },
    () => onStatus({ state: 'denied' }),
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }
  );
}
