// ทดสอบตรรกะคะแนน: node test/progress.test.mjs
import assert from 'node:assert/strict';
const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
const P = await import('../src/progress.js'); const C = await import('../src/collection.js');

let { trip, events } = P.startTrip();
assert.equal(trip.missions.length, 5, 'ภารกิจ 5 ข้อ');
assert.equal(new Set(trip.missions.map((m) => P.MISSIONS.find((x) => x.id === m.id).g)).size, 5, 'คนละกลุ่มกันทั้ง 5');
assert(C.has('reward', 'hat'), 'เริ่มทริปแรก ได้หมวก');
assert.equal(P.startTrip().trip.id, trip.id, 'เรียกซ้ำ = ทริปเดิม');

// แตะสัตว์: ครั้งแรกได้แต้มค้นพบ ครั้งที่สองไม่ได้
let r = P.onTap('deer'); assert.equal(r.first, true); assert.equal(r.events.find((e) => e.type === 'points').amount, 30);
r = P.onTap('deer'); assert.equal(r.first, false); assert.equal(r.events.filter((e) => e.type === 'points').length, 0);
r = P.onTap('tiger'); assert.equal(r.events.find((e) => e.type === 'points').amount, 100, 'สัตว์ลับ 100');
assert(P.hasSeen('tiger') && C.has !== undefined);
assert.equal(P.onTap('dragon').first, false, 'ไม่รู้จัก = ไม่ทำอะไร');

// ถ่ายรูป: ★★ กวางที่ค้นพบแล้ว = 20 · ซ้ำครั้งที่ 2 ครึ่งเดียว · ครั้งที่ 3 ไม่ได้แต้ม
const pts = (ev) => ev.filter((e) => e.type === 'points' && !/ภารกิจ|ระดับ/.test(e.label)).reduce((a, e) => a + e.amount, 0);   // ไม่นับโบนัสภารกิจที่บังเอิญสำเร็จในจังหวะเดียวกัน
let ev = P.onShots([{ id: 'deer', stars: 2, rare: false }], 12); assert.equal(pts(ev), 20); assert(C.has('reward', 'binoculars'));
ev = P.onShots([{ id: 'deer', stars: 2, rare: false }], 12); assert.equal(pts(ev), 10);
ev = P.onShots([{ id: 'deer', stars: 2, rare: false }], 12); assert.equal(pts(ev), 0); assert(ev.some((e) => e.type === 'note'));
// ภาพหายาก: 30 + 50 = 80 (ชนิดใหม่ + ค้นพบ 30)
ev = P.onShots([{ id: 'elephant', stars: 3, rare: true }], 12); assert.equal(pts(ev) >= 80 + 30, true, JSON.stringify(ev));
// ยามเย็น: ตะเกียง + ตรา dusk
ev = P.onShots([{ id: 'macaque', stars: 1, rare: false }], 18); assert(C.has('reward', 'lantern')); assert(ev.some((e) => e.type === 'badge' && e.id === 'dusk'));

// ระดับ: คะแนนขึ้นแล้วระดับต้องไม่ถอย และ levelup ต้องแจ้งเมื่อข้ามเส้น
const before = P.levelInfo().level.n; P.resetProgress(); for (const k of Object.keys(mem)) if (k !== 'kyc_progress' && k !== 'kyc_stats') delete mem[k];
assert.equal(P.levelInfo().level.n, 1);
P.startTrip(); let lv = null;
for (const id of ['elephant', 'gaur', 'hornbill', 'macaque', 'takong', 'deer']) { const e = P.onTap(id).events; const l = e.find((x) => x.type === 'levelup'); if (l) lv = l; }
assert(P.levelInfo().points >= 150 && lv && lv.level === 2, 'ค้นพบ 6 ชนิด = 180 แต้ม ขึ้นระดับ 2 ' + JSON.stringify(lv));
// ถึงจุด + จบทริป
for (const c of ['a', 'b', 'c']) P.onArrive(c); assert(C.has('reward', 'paddle'), 'ถึง 3 จุดได้ไม้พาย');
assert.equal(P.onArrive('test').length, 0, 'จุดทดสอบไม่นับ'); assert.equal(P.onArrive('a').filter((e) => e.type === 'points').length, 0, 'จุดเดิมไม่ซ้ำ');
const f1 = P.onFinish(); assert(f1.some((e) => e.type === 'points' && e.amount === 100)); assert(C.has('stamp', 'canoe') && C.has('zone', 'paddle'));
const tid = P.currentTrip().id; const f2 = P.onFinish(); assert.equal(pts(f2), 0, 'จบซ้ำไม่ได้แต้ม'); assert.equal(P.currentTrip().id, tid, 'ดูโชว์ซ้ำไม่เริ่มทริปใหม่');
// kyc_stats.points ซิงก์กับแต้มจริง
assert.equal(JSON.parse(mem.kyc_stats).points, P.levelInfo().points);
// ภารกิจ: ทำให้ครบทั้งหมดแล้วโบนัสต้องออกครั้งเดียว
P.resetProgress(); for (const k of Object.keys(mem)) if (k !== 'kyc_progress' && k !== 'kyc_stats') delete mem[k];
P.startTrip(); let allCount = 0, done = 0;
const tally = (e) => { done += e.filter((x) => x.type === 'mission').length; allCount += e.filter((x) => x.type === 'missionsAll').length; };
for (let i = 0; i < 4; i++) for (const id of ['elephant', 'gaur', 'tiger', 'hornbill', 'deer', 'macaque', 'takong', 'gibbon']) { tally(P.onTap(id).events); tally(P.onShots([{ id, stars: 3, rare: true }], i % 2 ? 18 : 8)); }
for (const c of 'abcdefgh') tally(P.onArrive(c));
tally(P.onFinish());
assert.equal(done, 5, 'ภารกิจสำเร็จครบ 5 ข้อ ข้อละครั้ง'); assert.equal(allCount, 1, 'โบนัสครบทุกข้อครั้งเดียว');
assert(P.getState().badges.big5 && P.getState().badges.book && P.getState().badges.secret2 && P.getState().badges.done, 'ตราสำคัญได้ครบ');
console.log('progress: ผ่านทั้งหมด ✓ แต้มทริปเก่ง =', P.levelInfo().points, 'ระดับ', P.levelInfo().level.name);
