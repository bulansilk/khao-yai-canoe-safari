// progress.js — ระบบคะแนน ระดับ ภารกิจ ตรา และการให้ไอเทม (ตรรกะล้วน ไม่แตะหน้าจอ — UI อยู่ที่ progressUI.js)
// กติกาทั้งหมดอยู่ในตัวเลขชุดเดียวด้านล่าง (SCORING / LEVELS / MISSIONS / BADGES / ITEM_RULES) ปรับที่นี่ที่เดียว
// เอกสารเหตุผลของแต่ละตัวเลข: docs/gameplay-scoring-rewards-plan.md
// ข้อมูลเก็บในมือถือ (localStorage 'kyc_progress') — ผู้เล่นไม่มีบัญชี · ทุกฟังก์ชันที่เปลี่ยนสถานะคืน "events" ให้ UI แสดง
import { collect, has, REWARDS, ZONE_ITEMS, STAMPS } from './collection.js';

const KEY = 'kyc_progress';
export const SPECIES_IDS = ['elephant', 'gaur', 'tiger', 'hornbill', 'deer', 'macaque', 'takong', 'gibbon'];
export const SECRET_IDS = ['tiger', 'gibbon'];
const BIG = ['elephant', 'gaur', 'tiger', 'deer'];

export const SCORING = {
  photo: { 1: 10, 2: 20, 3: 30 },     // แต้มต่อรูปตามดาว
  rareBonus: 50,                      // โบนัสภาพหายาก (★★★) — ค่าเดิมของเกม
  newSpecies: 30,                     // ค้นพบสัตว์ชนิดใหม่ครั้งแรก (แตะที่ตัวสัตว์ หรือถ่ายรูป อย่างใดอย่างหนึ่งก่อน)
  newSecret: 100,                     // ค้นพบสัตว์ลับครั้งแรก (แทน newSpecies)
  repeat: [1, 0.5, 0],                // ถ่ายชนิดเดิมซ้ำในทริปเดียว: ครั้งที่ 1 เต็ม · 2 ได้ครึ่ง · 3+ ไม่ได้แต้ม
  arrive: 10,                         // ถึงจุดเช็คพอยต์ครั้งแรกของทริป
  finish: 100,                        // จบทริป (ดูโชว์อำลาจบ)
  mission: 30, missionAll: 50,        // ภารกิจสำเร็จ 1 ข้อ / ครบทั้ง 5 ข้อ
  featherChance: 0.02,                // โอกาสได้ขนนกกกทองเมื่อได้ภาพหายาก
  tripMaxAgeH: 12,                    // ทริปที่ไม่ได้เล่นเกินนี้ถือว่าจบ เริ่มทริปใหม่
};
export const LEVELS = [
  { n: 1, at: 0, name: 'ลูกเรือฝึกหัด' }, { n: 2, at: 150, name: 'นักพายหน้าใหม่' }, { n: 3, at: 350, name: 'นักส่องสัตว์' },
  { n: 4, at: 600, name: 'นักสำรวจป่า' }, { n: 5, at: 900, name: 'เรนเจอร์เขาใหญ่' },
];

// ---------- ภารกิจประจำทริป (สุ่ม 5 จากกลุ่มต่างกัน) ----------
// t = ฟังก์ชันวัดความคืบหน้า (trip, state) → ตัวเลข · goal = เป้า · g = กลุ่ม (ไม่สุ่มกลุ่มเดียวกันซ้ำ)
const distinct = (o) => Object.keys(o).length;
export const MISSIONS = [
  { id: 'sp3', g: 'shots', icon: '📸', name: 'ถ่ายสัตว์ให้ได้ 3 ชนิด', goal: 3, t: (t) => distinct(t.shots) },
  { id: 'sp5', g: 'shots', icon: '📸', name: 'ถ่ายสัตว์ให้ได้ 5 ชนิด', goal: 5, t: (t) => distinct(t.shots) },
  { id: 'star2x3', g: 'quality', icon: '⭐', name: 'ถ่ายให้ได้ ★★ ขึ้นไป 3 รูป', goal: 3, t: (t) => t.good },
  { id: 'rare1', g: 'rare', icon: '✨', name: 'ถ่ายภาพหายากให้ได้ 1 ใบ', goal: 1, t: (t) => t.rare },
  { id: 'star3x2', g: 'rare', icon: '🏅', name: 'ได้ภาพ ★★★ 2 ใบ', goal: 2, t: (t) => t.star3 },
  { id: 'secret', g: 'secret', icon: '🔮', name: 'ตามหาสัตว์ลับ (เสือหรือชะนี)', goal: 1, t: (t) => t.secret },
  { id: 'arrive4', g: 'travel', icon: '🛶', name: 'พายไปถึง 4 จุด', goal: 4, t: (t) => t.arrivals.length },
  { id: 'arrive7', g: 'travel', icon: '🛶', name: 'พายไปถึง 7 จุด', goal: 7, t: (t) => t.arrivals.length },
  { id: 'finish', g: 'finish', icon: '🏁', name: 'พายถึงจุดสิ้นสุดและดูโชว์อำลา', goal: 1, t: (t) => (t.finished ? 1 : 0) },
  { id: 'tap3', g: 'social', icon: '👋', name: 'ทักทายสัตว์ 3 ตัว (แตะที่ตัวสัตว์)', goal: 3, t: (t) => distinct(t.taps) },
  { id: 'big2', g: 'kind', icon: '🐘', name: 'ถ่ายสัตว์ตัวใหญ่ 2 ชนิด (ช้าง กระทิง เสือ กวาง)', goal: 2, t: (t) => Object.keys(t.shots).filter((k) => BIG.includes(k)).length },
  { id: 'monkeys', g: 'kind', icon: '🐒', name: 'ถ่ายลิงกังหรือชะนี', goal: 1, t: (t) => ['macaque', 'gibbon'].filter((k) => t.shots[k]).length },
  { id: 'morning', g: 'time', icon: '🌅', name: 'ถ่ายรูปก่อน 10 โมงเช้า 2 รูป', goal: 2, t: (t) => t.morning },
  { id: 'evening', g: 'time', icon: '🌇', name: 'ถ่ายรูปหลัง 4 โมงเย็น 1 รูป', goal: 1, t: (t) => t.evening },
  { id: 'hornbill', g: 'kind', icon: '🦜', name: 'ถ่ายนกกก (แฮ็คส์โก้)', goal: 1, t: (t) => (t.shots.hornbill ? 1 : 0) },
  { id: 'newbook', g: 'book', icon: '📖', name: 'เจอสัตว์ใหม่ที่ยังไม่เคยอยู่ในสมุด 2 ชนิด', goal: 2, t: (t) => t.discovered.length },
];

// ---------- ตราสัญลักษณ์ ----------
export const BADGES = [
  { id: 'first', icon: '📸', name: 'ก้าวแรก', how: 'ถ่ายรูปสัตว์ใบแรก', ok: (s) => s.stats.photos >= 1 },
  { id: 'keen', icon: '✨', name: 'ตาไว', how: 'ได้ภาพหายาก 1 ใบ', ok: (s) => s.stats.rare >= 1 },
  { id: 'pro', icon: '🏅', name: 'ช่างภาพสัตว์ป่า', how: 'ได้ภาพ ★★★ รวม 3 ใบ', ok: (s) => s.stats.star3 >= 3 },
  { id: 'big5', icon: '🐘', name: 'Big 5 เขาใหญ่', how: 'ถ่ายกระทิง ช้าง เสือ กวาง ชะนีครบ', ok: (s) => ['gaur', 'elephant', 'tiger', 'deer', 'gibbon'].every((k) => s.shotSpecies[k]) },
  { id: 'book', icon: '📖', name: 'สมุดครบเล่ม', how: 'เจอสัตว์ครบทุกชนิด', ok: (s) => SPECIES_IDS.every((k) => s.seen[k]) },
  { id: 'dawn', icon: '🌅', name: 'นักล่าแสงเช้า', how: 'ถ่ายรูป 3 ใบก่อน 9 โมง', ok: (s) => s.stats.dawn >= 3 },
  { id: 'dusk', icon: '🌇', name: 'เจ้าแห่งยามเย็น', how: 'ถ่ายรูปหลัง 5 โมงเย็น', ok: (s) => s.stats.dusk >= 1 },
  { id: 'secret', icon: '🔮', name: 'ผู้พบความลับ', how: 'เจอเสือหรือชะนี', ok: (s) => SECRET_IDS.some((k) => s.seen[k]) },
  { id: 'secret2', icon: '💎', name: 'ผู้พบความลับตัวจริง', how: 'เจอทั้งเสือและชะนี', ok: (s) => SECRET_IDS.every((k) => s.seen[k]) },
  { id: 'calm', icon: '🧭', name: 'ผู้ใจเย็น', how: 'ไปถึง 6 จุดในทริปเดียว', ok: (s) => !!(s.trip && s.trip.arrivals.length >= 6) || s.stats.bestArrivals >= 6 },
  { id: 'hello', icon: '👋', name: 'นักทักทาย', how: 'แตะดูการ์ดสัตว์ครบทุกชนิด', ok: (s) => SPECIES_IDS.every((k) => s.tapped[k]) },
  { id: 'done', icon: '🏁', name: 'จบทริป', how: 'ดูโชว์อำลาจนจบ', ok: (s) => s.stats.finished >= 1 },
];

// ---------- ไอเทม/แสตมป์ที่ได้ (เฉพาะที่มีเหตุการณ์ในเกมตอนนี้) ----------
// kind: 'reward' | 'zone' | 'stamp' ตรงกับ collection.js · ok = เงื่อนไข (เช็คทุกครั้งที่มีเหตุการณ์ ได้ครั้งเดียว)
export const ITEM_RULES = [
  { kind: 'reward', id: 'binoculars', ok: (s) => s.stats.photos >= 1 },
  { kind: 'reward', id: 'hat', ok: (s) => s.stats.trips >= 1 },
  { kind: 'reward', id: 'paddle', ok: (s) => !!(s.trip && s.trip.arrivals.length >= 3) || s.stats.bestArrivals >= 3 },
  { kind: 'reward', id: 'lantern', ok: (s) => s.stats.dusk >= 1 },
  { kind: 'reward', id: 'tent', ok: (s) => Object.keys(s.shotSpecies).length >= 5 },
  { kind: 'reward', id: 'journal', ok: (s) => Object.keys(s.seen).length >= 4 },
  { kind: 'reward', id: 'medal', ok: (s) => s.stats.star3 >= 3 },
  { kind: 'reward', id: 'hornbill_trophy', ok: (s) => s.stats.rare >= 5 },
  { kind: 'zone', id: 'paddle', ok: (s) => s.stats.finished >= 1 },
  { kind: 'zone', id: 'feather', ok: (s) => Object.keys(s.rareSpecies).length >= 7 || !!s.featherLuck },
  { kind: 'stamp', id: 'canoe', ok: (s) => s.stats.finished >= 1 },
];

// ---------- ที่เก็บ ----------
const fresh = () => ({
  v: 1, points: 0, seen: {}, tapped: {}, shotSpecies: {}, rareSpecies: {}, badges: {}, featherLuck: false,
  stats: { photos: 0, rare: 0, star3: 0, dawn: 0, dusk: 0, finished: 0, trips: 0, bestArrivals: 0 }, trip: null,
});
let state = null;
function load() {
  if (state) return state;
  try { const s = JSON.parse(localStorage.getItem(KEY)); state = s && s.v === 1 ? { ...fresh(), ...s, stats: { ...fresh().stats, ...s.stats } } : fresh(); } catch { state = fresh(); }
  return state;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* เต็ม/โหมดส่วนตัว — ข้าม */ } syncStats(); }
// ให้หน้าสรุปทริป (trip.js อ่าน kyc_stats.points) ใช้แต้มชุดเดียวกัน
function syncStats() {
  try { const o = JSON.parse(localStorage.getItem('kyc_stats') || 'null') || { photos: 0, rare: 0, points: 0 }; o.points = state.points; localStorage.setItem('kyc_stats', JSON.stringify(o)); } catch { /* ข้าม */ }
}
export const resetProgress = () => { state = fresh(); save(); };
export const getState = () => load();

// เวลาไทย (เวลาเกมอิงเขาใหญ่เสมอ ไม่พึ่งเขตเวลาของมือถือ)
export function bkkHour(d = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hour12: false }).format(d)) % 24;
}

export const levelOf = (pts) => { let l = LEVELS[0]; for (const x of LEVELS) if (pts >= x.at) l = x; return l; };
export function levelInfo() {
  const s = load(), l = levelOf(s.points), next = LEVELS.find((x) => x.n === l.n + 1) || null;
  return { level: l, next, points: s.points, pct: next ? Math.min(1, (s.points - l.at) / (next.at - l.at)) : 1 };
}
export const hasSeen = (id) => !!load().seen[id];
export const seenIds = () => Object.keys(load().seen);

// ---------- ตัวช่วยสร้าง events ----------
function giveItem(ev, kind, id) {
  if (has(kind, id) || !collect(kind, id)) return;
  const list = kind === 'reward' ? REWARDS : kind === 'zone' ? ZONE_ITEMS : STAMPS, def = list.find((x) => x.id === id);
  if (def) ev.push({ type: 'item', kind, id, name: def.name, img: def.img });
}
function addPoints(ev, n, label) {
  if (!(n > 0)) return;
  const s = load(), before = levelOf(s.points); s.points += n;
  ev.push({ type: 'points', amount: n, label });
  const after = levelOf(s.points);
  if (after.n > before.n) ev.push({ type: 'levelup', level: after.n, name: after.name });
}
function evaluate(ev) {            // ตรวจภารกิจ ตรา ไอเทม หลังเหตุการณ์ใดๆ (ทำซ้ำจนนิ่งเพราะแต้มจากภารกิจอาจปลดล็อกอย่างอื่น)
  const s = load();
  for (let i = 0; i < 3; i++) {
    let changed = false;
    const t = s.trip;
    if (t && !t.missionsAll) {
      for (const m of t.missions) {
        if (m.done) continue;
        const def = MISSIONS.find((x) => x.id === m.id);
        if (def && def.t(t, s) >= def.goal) { m.done = true; changed = true; addPoints(ev, SCORING.mission, 'ภารกิจสำเร็จ'); ev.push({ type: 'mission', id: m.id, name: def.name, icon: def.icon }); }
      }
      if (t.missions.length && t.missions.every((m) => m.done)) { t.missionsAll = true; changed = true; addPoints(ev, SCORING.missionAll, 'ภารกิจครบทุกข้อ'); ev.push({ type: 'missionsAll' }); }
    }
    for (const b of BADGES) if (!s.badges[b.id] && b.ok(s)) { s.badges[b.id] = Date.now(); changed = true; ev.push({ type: 'badge', id: b.id, name: b.name, icon: b.icon }); }
    for (const r of ITEM_RULES) if (!has(r.kind, r.id) && r.ok(s)) { giveItem(ev, r.kind, r.id); changed = true; }
    if (!changed) break;
  }
}

// ---------- ทริป ----------
function pickMissions() {
  const pool = [...MISSIONS].sort(() => Math.random() - 0.5), out = [], groups = new Set();
  for (const m of pool) { if (out.length >= 5) break; if (!groups.has(m.g)) { groups.add(m.g); out.push(m); } }
  for (const m of pool) { if (out.length >= 5) break; if (!out.includes(m)) out.push(m); }
  return out.map((m) => ({ id: m.id, done: false }));
}
const newTrip = () => ({ id: Date.now(), start: Date.now(), last: Date.now(), arrivals: [], shots: {}, taps: {}, discovered: [], good: 0, rare: 0, star3: 0, secret: 0, morning: 0, evening: 0, finished: false, missionsAll: false, missions: pickMissions() });

// เริ่มทริป (เรียกตอนกด "เริ่มผจญภัย") — ถ้ามีทริปที่ยังไม่จบและยังไม่เก่าเกินไป ใช้ต่อ
export function startTrip() {
  const s = load(), ev = [], t = s.trip;
  const old = t && (Date.now() - t.last) / 3.6e6 > SCORING.tripMaxAgeH;
  if (!t || t.finished || old) {
    if (t && !t.finished) s.stats.bestArrivals = Math.max(s.stats.bestArrivals, t.arrivals.length);
    s.trip = newTrip(); s.stats.trips++;
  }
  s.trip.last = Date.now();
  evaluate(ev); save(); return { trip: s.trip, events: ev };
}
export const currentTrip = () => load().trip;
export function missionList() {
  const s = load(), t = s.trip; if (!t) return [];
  return t.missions.map((m) => { const d = MISSIONS.find((x) => x.id === m.id); return { id: m.id, icon: d.icon, name: d.name, goal: d.goal, value: Math.min(d.goal, d.t(t, s)), done: m.done }; });
}
const ensureTrip = () => { const s = load(); if (!s.trip || s.trip.finished) { s.trip = newTrip(); s.stats.trips++; } s.trip.last = Date.now(); return s.trip; };

export function onArrive(cpId) {
  if (!cpId || cpId === 'test') return [];
  const s = load(), t = ensureTrip(), ev = [];
  if (!t.arrivals.includes(cpId)) { t.arrivals.push(cpId); s.stats.bestArrivals = Math.max(s.stats.bestArrivals, t.arrivals.length); addPoints(ev, SCORING.arrive, 'ถึงจุดใหม่'); }
  evaluate(ev); save(); return ev;
}

// ค้นพบสัตว์ครั้งแรก (แตะที่ตัวสัตว์ หรือถ่ายรูปก่อน) — คืน true ถ้าเพิ่งค้นพบ
function discover(id, ev) {
  const s = load(); if (s.seen[id]) return false;
  s.seen[id] = Date.now(); const t = ensureTrip(); t.discovered.push(id);
  if (SECRET_IDS.includes(id)) { t.secret++; addPoints(ev, SCORING.newSecret, 'ค้นพบสัตว์ลับ!'); } else addPoints(ev, SCORING.newSpecies, 'ค้นพบสัตว์ใหม่');
  return true;
}
// แตะที่ตัวสัตว์: ทักทาย + ค้นพบ (ครั้งแรกได้แต้ม) — events ใช้แสดงบนการ์ดพลัง
export function onTap(id) {
  if (!SPECIES_IDS.includes(id)) return { events: [], first: false };
  const s = load(), t = ensureTrip(), ev = [];
  const first = discover(id, ev);
  s.tapped[id] = s.tapped[id] || Date.now(); t.taps[id] = (t.taps[id] || 0) + 1;
  evaluate(ev); save(); return { events: ev, first };
}
// กดชัตเตอร์: shots = [{ id, stars, rare }] ของสัตว์ในภาพที่นับเป็นรูปได้ · hour = ชั่วโมงเวลาไทย
export function onShots(shots, hour = bkkHour()) {
  const s = load(), t = ensureTrip(), ev = [];
  s.stats.photos += shots.length ? 1 : 0;
  for (const sh of shots) {
    if (!SPECIES_IDS.includes(sh.id)) continue;
    const n = t.shots[sh.id] || 0, mult = SCORING.repeat[Math.min(n, SCORING.repeat.length - 1)];
    discover(sh.id, ev);
    t.shots[sh.id] = n + 1; s.shotSpecies[sh.id] = (s.shotSpecies[sh.id] || 0) + 1;
    const base = (SCORING.photo[sh.stars] || 0) + (sh.rare ? SCORING.rareBonus : 0);
    if (mult > 0) addPoints(ev, Math.round(base * mult), sh.rare ? 'ภาพหายาก!' : `ถ่ายได้ ${'★'.repeat(sh.stars)}`);
    else ev.push({ type: 'note', text: 'ถ่ายตัวนี้ซ้ำหลายรูปแล้ว ลองหาตัวอื่นดูนะ' });
    if (sh.stars >= 2) t.good++;
    if (sh.stars >= 3) { t.star3++; s.stats.star3++; }
    if (sh.rare) { t.rare++; s.stats.rare++; s.rareSpecies[sh.id] = 1; if (Math.random() < SCORING.featherChance) s.featherLuck = true; }
    if (hour < 10) t.morning++;
    if (hour >= 16) t.evening++;
    if (hour < 9) s.stats.dawn++;
    if (hour >= 17) s.stats.dusk++;
  }
  evaluate(ev); save(); return ev;
}
// ดูโชว์อำลาจบ
export function onFinish() {
  const s = load(), ev = [];
  const t = s.trip || ensureTrip();          // ทริปที่จบไปแล้วไม่ให้เริ่มทริปใหม่เพียงเพราะดูโชว์ซ้ำ
  if (!t.finished) {
    t.finished = true; s.stats.finished++; s.stats.bestArrivals = Math.max(s.stats.bestArrivals, t.arrivals.length);
    addPoints(ev, SCORING.finish, 'จบทริป!');
  }
  evaluate(ev); save(); return ev;
}

// ---------- ล็อกชัตเตอร์เมื่อเรือเคลื่อนที่เร็ว (ความปลอดภัย: ต้องหยุดพายก่อนถ่าย) ----------
// เร็วกว่า 3 กม./ชม. ติดกัน 2 ครั้ง (GPS แม่นพอ) = ล็อก · ช้ากว่า 2 กม./ชม. ติดกัน 2 ครั้ง = ปลดล็อก · ไม่มีสัญญาณ GPS ใหม่เกิน 10 วินาที = ปลดล็อก (เรือหยุดแล้ว GPS มักไม่ส่งค่าใหม่)
export const SPEED = { lockMs: 3 / 3.6, unlockMs: 2 / 3.6, maxAcc: 40, staleMs: 10000 };
const sp = { locked: false, hits: 0, calm: 0, t: 0, kmh: 0 };
export function feedSpeed(speedMs, acc) {
  if (!Number.isFinite(speedMs) || (Number.isFinite(acc) && acc > SPEED.maxAcc)) return sp.locked;
  sp.t = Date.now(); sp.kmh = speedMs * 3.6;
  if (speedMs > SPEED.lockMs) { sp.hits++; sp.calm = 0; if (sp.hits >= 2) sp.locked = true; }
  else if (speedMs < SPEED.unlockMs) { sp.calm++; sp.hits = 0; if (sp.calm >= 2) sp.locked = false; }
  return sp.locked;
}
export const speedLocked = () => sp.locked && Date.now() - sp.t < SPEED.staleMs;
export const speedKmh = () => sp.kmh;
