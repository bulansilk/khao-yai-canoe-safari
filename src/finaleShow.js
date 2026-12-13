// finaleShow.js — "โชว์อำลา" (Finale Show) ~40 วินาที เล่นอัตโนมัติเมื่อผู้เล่นเช็กอินจุดสุดท้าย/กลับถึงท่าเรือ (checkpoint type:'finale') กดข้ามได้
//   พื้นหลัง = public/scenes/finale_show_{cute,real}.jpg ตามสไตล์ที่เล่น · three.js วางโมเดล 3D โปร่งใสซ้อนบนภาพ (กล้องคงที่) · ใช้ animator เดิมของเกม
//   ไทม์ไลน์ (วินาที):  0–5 ฉากสว่างขึ้น หิ่งห้อยทยอยลอยขึ้น แฮ็คส์โก้บินลงเกาะกิ่งกลางบน (LandingFlight) + บอลลูนคำพูด
//                       5–25 สัตว์ออกมาทีละตัวตามลำดับที่พบจริง (guide.js: first) เดินเข้า → ท่าประจำตัว → ป้ายชื่อ · ตัวที่ยังไม่พบ = เงาดำ "ยังซ่อนอยู่… กลับมาตามหาอีกนะ"
//                       25–32 ลูกช้าง 2 ตัวพ่นน้ำไขว้เป็นซุ้ม (อนุภาคหยดน้ำ) + พลุรูปใบไม้
//                       32–40 แฮ็คส์โก้ "ยิ้มนะ!" นับ 3-2-1 → กล้องหน้า+ตัดตัวคน (photospot.selfie) วางกลางเวทีด้านล่าง → ถ่ายรูปหมู่ → เก็บ IndexedDB (ใช้ในโปสการ์ด/ใบประกาศ) → ไปหน้าสรุปทริป
//   ตำแหน่งสัตว์กำหนดเป็นพิกัดจอ (สัดส่วน) แล้วฉายรังสีลงพื้น y=0 → ขนาด/ความลึกตามมุมกล้อง · ประสิทธิภาพ: โหลดเฉพาะโมเดลของสัตว์ที่พบ (+ แฮ็คส์โก้ + ลูกช้าง) · เฟรมช้า → ลดอนุภาคครึ่งหนึ่ง
//   ต้องเรียกจากการแตะของผู้เล่น (ปุ่ม "เริ่มโชว์") เพื่อปลดล็อกเสียง/กล้องบน iOS
import * as THREE from 'three';
import { QuadrupedAnimator } from './drink.js';
import { AlertBehavior, EarPerk, fixAxis, limitHeadByHeight, setMuzzle } from './alert.js';
import { ElephantAnimator } from './elephant.js';
import { WingFlapper, LandingFlight } from './wings.js';
import { TigerScene } from './tiger.js';
import { MacaqueFamily } from './macaque.js';
import { TakongAnimator } from './takong.js';
import { GibbonRig } from './gibbon.js';
import { SPECIES as ALL_SPECIES, guideData } from './guide.js';
const SPECIES = ALL_SPECIES.filter((s) => !s.dyn);        // โชว์อำลามีท่าเต้นเฉพาะสัตว์ 8 ชนิดที่มากับเกม — สัตว์ใหม่จากแอดมินยังไม่ขึ้นเวที
import { selfie } from './photospot.js';
import { addPhoto } from './photodb.js';
import * as snd from './finaleAudio.js';

const BASE = import.meta.env.BASE_URL;
const TL = { intro: 5, animals: 25, calves: 32, formation: 31.2, reveal: 31.8, smile: 32.5, count: 33.5, shoot: 36.5, end: 40 };      // วินาที
const SLOTS = [[0.2, 0.82], [0.8, 0.82], [0.4, 0.82], [0.6, 0.82], [0.24, 0.7], [0.76, 0.7], [0.42, 0.7], [0.58, 0.7]];   // ตำแหน่งเท้าบนจอ (x,y สัดส่วน) ตามลำดับที่สัตว์มาถึง
// แถวปิดท้ายก่อนถ่ายรูป: สัตว์ทั้ง 8 ตัวเรียงสองข้างของเวที เว้นกลางจอล่างไว้ให้ผู้เล่น (ตัวคนกินพื้นที่ x ≈ 0.28–0.72) — พิกัดเท้าบนจอ (สัดส่วน)
const FORM = { elephant: [0.1, 0.8], gaur: [0.25, 0.8], tiger: [0.14, 0.67], takong: [0.29, 0.67], deer: [0.75, 0.8], macaque: [0.9, 0.8], hornbill: [0.71, 0.67], gibbon: [0.86, 0.67] };
const ORDER_GAP = 2.35, WALK = 1.5, SHOW_FP = 0.5;                                                          // เว้นระหว่างตัว / เวลาเดินเข้า / ความกว้างเป้าหมายต่อตัว (หน่วยโลก)
const NAMES = Object.fromEntries(SPECIES.map((s) => [s.id, s.name]));
// ท่าเต้นตามจังหวะเพลง (snd.beat): hop = กระโดดสูงแค่ไหน (เทียบความสูงตัว) · sway = โยกซ้ายขวาสลับทุกบีต (rad) · squash = บีบตัวตอนลงพื้น · wiggle = เอียงหน้าหลัง
const DANCE = {
  elephant: { hop: 0.5, sway: 0.1, squash: 0.05 }, calf: { hop: 1.1, sway: 0.14, squash: 0.07 }, gaur: { hop: 0.6, sway: 0.07, squash: 0.05 },
  deer: { hop: 1.6, sway: 0.1, squash: 0.06 }, tiger: { hop: 0.5, sway: 0.05, squash: 0.03 }, macaque: { hop: 1.5, sway: 0.16, squash: 0.08 },
  takong: { hop: 0.7, sway: 0.05, squash: 0.08, wiggle: 0.3 }, hornbill: { hop: 1.5, sway: 0.15, squash: 0.08 }, gibbon: { hop: 0, sway: 0, squash: 0.03 },
};
function dance(a, bt) {
  const d = DANCE[a.id] || DANCE.deer, hop = Math.abs(Math.sin(bt.phase * Math.PI)), idx = bt.index + bt.phase, amp = 0.65 + 0.35 * Math.min(1, bt.level * 2.5);
  const kk = a.k * (a.kf || 1), hh = (a.hgt || 1) * kk;                              // ความสูงตัวในโลก (kf = ตัวคูณย่อในแถวปิดท้าย)
  a.holder.position.y = (a.P ? a.P.y : 0) + hop * d.hop * hh * 0.16 * amp;
  a.holder.rotation.z = Math.sin(idx * Math.PI) * d.sway * amp;                     // โยกสลับข้างทุกบีต
  if (d.wiggle) a.holder.rotation.x = Math.sin(idx * Math.PI * 2) * d.wiggle * 0.25;
  const sq = d.squash * (1 - hop) * amp;                                             // ตอนติดพื้น (hop ≈ 0) บีบตัวลง
  a.holder.scale.set(kk * (1 + sq), kk * (1 - sq * 1.3), kk * (1 + sq));
}
const BEATLEN = () => 60 / snd.bpm();
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
// easing ตามสไตล์: cute = easeOutBack (เด้งนิดๆ ตอนถึงที่) · real = easeInOutSine (นุ่มนวล)
const easeOutBack = (x) => { x = clamp(x, 0, 1); const c1 = 1.2, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const easeInOutSine = (x) => -(Math.cos(Math.PI * clamp(x, 0, 1)) - 1) / 2;
const ease = (x) => (S && S.style === 'real' ? easeInOutSine(x) : easeOutBack(x));
const DT_MAX = 1 / 30;                                                  // จำกัดก้าวเวลาต่อเฟรม (เฟรมกระตุกไม่ให้ท่าทางกระโดด)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let S = null;                                                          // สถานะของโชว์ที่กำลังเล่น
export const isFinaleRunning = () => !!S;

// ---------- ตัวช่วย ----------
function softSprite(color = '255,240,160') {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31); gr.addColorStop(0, `rgba(${color},1)`); gr.addColorStop(0.4, `rgba(${color},.45)`); gr.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function setFade(root, o) {
  root.traverse((m) => { if (!m.isMesh) return; for (const x of [].concat(m.material)) { x.transparent = o < 1; x.opacity = o; x.depthWrite = o >= 1; x.needsUpdate = true; } });
}
function cloneMats(root) { root.traverse((m) => { if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone(); }); }

// ---------- ประกอบหน้า ----------
function buildDom(style, found) {
  const el = document.createElement('section'); el.id = 'finaleShow'; el.className = 'page fshow'; el.dataset.style = style;
  el.innerHTML = `<div class="fsBg" style="background-image:url(${BASE}scenes/finale_show_${style}.jpg)"></div><canvas class="fsGl"></canvas><canvas class="fsFx"></canvas>
    <div class="fsLabels"></div><div class="fsBalloon" hidden></div><div class="fsBanner" hidden><b>แล้วพบกันใหม่ทริปหน้า</b><small>ขอบคุณที่มาสำรวจเขาใหญ่ด้วยกัน</small></div><div class="fsCount" hidden></div><div class="fsFlash" hidden></div><div class="fsFade"></div>
    <button class="fsSkip" hidden>ข้าม</button><div class="fsLoad" hidden><b>กำลังเตรียมโชว์…</b><i><u></u></i></div>
    <div class="fsResult" hidden><img alt="รูปหมู่"><p>รูปหมู่ของเรา</p></div>
    <div class="fsStart"><div class="fsCard"><b>โชว์อำลา</b>
      <p>สัตว์ที่คุณเจอตลอดทริปจะมาร่ำลาบนเวที (เจอแล้ว ${found} จาก ${SPECIES.length} ชนิด) แล้วปิดท้ายด้วยรูปหมู่กับแฮ็คส์โก้</p>
      <p class="fsPriv">ภาพของคุณประมวลผลในมือถือเท่านั้น ไม่ถูกส่งไปที่ไหน</p>
      <p class="fsSnd">มีเสียงประกอบ — ปิดโหมดเงียบที่สวิตช์ข้างเครื่องและเพิ่มเสียงก่อนนะ</p>
      <button class="plank green" data-go="cam"><span>เริ่มโชว์ + ถ่ายรูปหมู่</span></button>
      <button class="plank orange" data-go="nocam"><span>เริ่มโชว์ (ไม่ถ่ายรูป)</span></button>
      <button class="plank wood" data-go="demo"><span>ดูตัวอย่าง: สัตว์มาครบทุกตัว</span></button>
      <p class="fsHint">สัตว์ที่ยังไม่เคยถ่ายรูปได้จะเป็นเงาดำ — ปุ่ม "ดูตัวอย่าง" ให้ทุกตัวออกมาเต้นให้ดู (ไม่ถ่ายรูปหมู่)</p>
      <button class="fsLink" data-go="later">ไว้ทีหลัง</button></div></div>`;
  document.body.append(el); return el;
}

// ---------- ตัวสร้างสัตว์ ----------
// actor = { holder, k, setHeading(yaw), update(dt, t), pose(), selfWalk?: bool, dispose() }
async function loadClone(ctx, key, variant) {
  const m = await ctx.loadModel(key, S.style, variant);
  const inst = m.clone(true); ctx.deinterleave(inst); return { m, inst };
}
const showScale = (m) => { const fp = m.userData.footprint || { x: 1, z: 1 }; return clamp(Math.pow(SHOW_FP / Math.max(fp.x, fp.z, 0.2), 0.85), 0.1, 0.75); };

async function buildActor(ctx, id) {
  const st = S.style, def = ctx.ANIMALS[id] && ctx.ANIMALS[id].styles[st];
  const holder = new THREE.Group();
  const actor = { id, holder, face: 0, update() {}, pose() {}, dispose() {} };
  actor.setHeading = (yaw) => { holder.rotation.y = yaw - actor.face; };
  if (id === 'gaur' || id === 'deer') {
    const { m, inst } = await loadClone(ctx, id);
    const dd = def.drink || {}; const anim = new QuadrupedAnimator(inst, dd.params || {});
    if (dd.axis) fixAxis(anim, dd.axis); if (dd.headMinY != null) limitHeadByHeight(anim, dd.headMinY); if (dd.muzzleYMax != null) setMuzzle(anim, dd.muzzleYMax);
    const ears = new EarPerk(anim, dd.ears || {});
    const beh = dd.alert ? new AlertBehavior(anim, ears, dd.alert) : null;
    holder.add(inst); actor.k = showScale(m); actor.face = Math.atan2(anim.F[0], anim.F[2]); actor.fp = m.userData.footprint;
    let nextLook = rnd(1.5, 4), lookCur = 0, lookTgt = 0, nextFlick = rnd(1.5, 4); actor.look = 0; actor.flick = 0;
    actor.update = (dt) => {
      anim.update(dt); if (beh && !actor.dancing) beh.update(dt, 0);
      nextLook -= dt; if (nextLook <= 0) { nextLook = rnd(3, 6); lookTgt = Math.random() < 0.3 ? 0 : rnd(-22, 22); }       // หันหัวมองรอบตัวสุ่มทุก 3–6 วินาที
      lookCur += (lookTgt - lookCur) * Math.min(1, dt * 2.2); actor.look = lookCur;
      nextFlick -= dt; if (nextFlick <= 0) { nextFlick = rnd(2, 5); actor.flick = 0.35; } else if (actor.flick > 0) actor.flick -= dt;      // สะบัดหูเป็นครั้งคราว (กวาง)
    };
    actor.pose = () => { if (beh) beh.trigger(); };
    // เต้น: กระทิง = โขกหัวลงทุกบีต (ท่าก้มกินน้ำ) หันหัวช้าๆ · กวาง = ส่ายหัวซ้ายขวาสลับ เงยหัวเล็กน้อย หูกระดิกตามบีต (หยุด animator อัตโนมัติ แล้วคุมท่าเอง)
    actor.choreo = (bt) => {
      actor.dancing = true; anim.auto = false; const idx = bt.index + bt.phase, mp = anim.p.maxPitch || 30;
      if (id === 'gaur') { anim.pose.pitch = mp * 0.6 * Math.pow(1 - bt.phase, 2.5); anim.pose.yaw = 10 * Math.sin(idx * Math.PI * 0.5) + actor.look * 0.6; }
      else { anim.pose.pitch = -9 * Math.sin(bt.phase * Math.PI) + mp * 0.25 * Math.pow(1 - bt.phase, 3); anim.pose.yaw = 24 * Math.sin(idx * Math.PI) + actor.look * 0.6; ears.apply(Math.min(1, 0.35 + 0.65 * Math.pow(1 - bt.phase, 2) + (actor.flick > 0 ? 0.5 * Math.sin((actor.flick / 0.35) * Math.PI) : 0)), 0, 0); }
      anim.pose.tail = (anim.p.tailSwing || 20) * Math.sin(idx * Math.PI * 2);
    };
  } else if (id === 'elephant' || id === 'calf') {
    const key = id === 'calf' ? 'elephant_calf' : 'elephant', d2 = ctx.ANIMALS[key].styles[st];
    const { m, inst } = await loadClone(ctx, key);
    const ele = new ElephantAnimator(inst, (d2.ele || {}).params || {}); ele.setMode('manual');
    const fix = new THREE.Group(); fix.rotation.y = -Math.atan2(ele.F[0], ele.F[2]); fix.add(inst); holder.add(fix);
    actor.k = showScale(m) * (id === 'calf' ? 0.85 : 1); actor.fp = m.userData.footprint; actor.ele = ele;
    ele.onSpray = (tip, dir, k) => S.emitDrops(actor, tip, dir, k || 1);
    actor.update = (dt) => ele.update(dt);
    actor.pose = () => ele.setMode('water');
    actor.choreo = (bt, t, dt, newBeat) => { if (newBeat && (id === 'elephant' || t > TL.animals + 2) && t < TL.formation + 1) S.ripples.add(holder.position, actor.k * 0.9); };      // เล่นน้ำ: วงน้ำกระเพื่อมที่ตีนทุกบีต
  } else if (id === 'tiger') {
    const [w, sl, al] = await Promise.all([loadClone(ctx, 'tiger'), loadClone(ctx, 'tiger', 'sleep'), loadClone(ctx, 'tiger', 'alert')]);
    const wrap = (c) => { const g = new THREE.Group(); g.add(c.inst); return g; };
    const side = 1; const ts = new TigerScene(wrap(w), wrap(sl), wrap(al), { from: new THREE.Vector3(side * 1.6, 0, -2.4), to: new THREE.Vector3(0, 0, 0), params: (def.tiger || {}).params || {} });
    holder.add(ts.group); actor.k = showScale(w.m) * 0.9; actor.fp = w.m.userData.footprint; actor.selfWalk = true; actor.tiger = ts;
    ts.setParams({ stepRate: snd.bpm() / 60 / 2, walkSpeed: 1.0 });                                  // ก้าวหนึ่งรอบ = 2 บีต (เท้าลงพื้นทุกบีต)
    actor.update = (dt) => { if (S.t >= actor.t0) { if (ts.state === 'idle') ts.start(); holder.updateMatrixWorld(true); ts.update(dt); } };
    actor.pose = () => {};
    let cur = 0, pass = 0;                                                            // เดินถึงที่แล้วไม่นอน: เดินสลับซ้าย-ขวาข้ามเวที (เหมือนเดินแบบ)
    actor.choreo = () => {
      if (ts.state === 'settle' || ts.state === 'sleep') {
        const d = 0.55 / actor.k, next = pass === 0 ? d : (cur > 0 ? -d : d);
        ts.from.set(cur, 0, 0); ts.to.set(next, 0, 0); cur = next; pass++; ts.start();
      }
    };
  } else if (id === 'macaque') {
    const { m, inst } = await loadClone(ctx, 'macaque'); const anim = new MacaqueFamily(inst, (def.macaque || {}).params || {});
    holder.add(inst); actor.k = showScale(m); actor.fp = m.userData.footprint; actor.update = (dt) => anim.update(dt);
  } else if (id === 'takong') {
    const { m, inst } = await loadClone(ctx, 'takong'); const anim = new TakongAnimator(inst, (def.takong || {}).params || {});
    holder.add(inst); actor.k = showScale(m); actor.fp = m.userData.footprint; actor.update = (dt) => anim.update(dt);
    actor.choreo = (bt, t) => {                                                        // เดินโชว์: ไป-กลับข้ามเวที ตรงปลายทางหันหน้าเข้ากล้อง (โพส) แล้วหมุนกลับ
      if (!actor.P) return; const tau = t - (actor.t0 + WALK); if (tau < 0) return;
      const w = Math.PI / (8 * BEATLEN()), c = Math.cos(w * tau);
      actor.holder.position.x = actor.P.x + 0.45 * Math.sin(w * tau); actor.setHeading((Math.PI / 2) * clamp(c * 2.2, -1, 1));
    };
  } else if (id === 'gibbon') {
    const { m, inst } = await loadClone(ctx, 'gibbon'); const rig = new GibbonRig(inst, { params: (def.gibbon || {}).params || {} });
    holder.add(rig.group); actor.k = 0.28; actor.fp = m.userData.footprint; actor.selfWalk = true; actor.rig = rig;
    actor.branch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2 * 2.2 * 0.28 + 0.9, 8), new THREE.MeshLambertMaterial({ color: 0x6b4a2a })); actor.branch.rotation.z = Math.PI / 2;
    let phase = 'wait', dir = 1, x = -2.2, anchor = 0; const UMAX = 2.2;
    rig.p.period = BEATLEN() * 2;                                                      // โหนหนึ่งช่วง (ต่อมือ) = 2 บีต
    actor.update = (dt) => {                                                           // โหนมือต่อมือไป-กลับตามกิ่ง ถึงปลายกิ่งแล้วหันกลับ
      if (S.t < actor.t0) return;
      if (phase === 'wait') { rig.u = 0; anchor = 0; x = -UMAX; dir = 1; rig.startTravel(); phase = 'travel'; }
      const ux = x + dir * (rig.u - anchor);
      if (((dir > 0 && ux > UMAX) || (dir < 0 && ux < -UMAX)) && rig.phase < 0.08) { x = ux; anchor = rig.u; dir = -dir; }
      rig.group.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2; rig.group.position.x = x + dir * (rig.u - anchor); rig.update(dt, null);
    };
  } else if (id === 'hornbill') {
    const { m, inst } = await loadClone(ctx, 'hornbill'); cloneMats(inst); holder.add(inst); actor.k = showScale(m) * 0.8; actor.fp = m.userData.footprint;
    actor.update = (dt, t) => { const tt = t - actor.t0 - WALK; inst.position.y = tt > 0 && tt < 2 ? Math.abs(Math.sin(tt * 6)) * 0.12 * (1 - tt / 2) : 0; };
  } else return null;
  actor.rv = (id === 'tiger' || id === 'gibbon') ? 1 : rnd(0.85, 1.15);      // ความเร็วขยับ ±15% (เสือ/ชะนีผูกกับบีตโดยตรง ไม่สุ่ม) — ไม่ให้ทุกตัวขยับพร้อมกันเป๊ะ
  actor.rp = rnd(-0.07, 0.07);                                              // เลื่อนเฟสท่าเต้นเล็กน้อย
  holder.scale.setScalar(actor.k || 0.3);
  actor.hgt = (def && (def.height || def.length)) || (id === 'calf' ? 1.1 : 1);
  return actor;
}

function setupBranch(ctx, a, P) {
  const rigH = (ctx.ANIMALS.gibbon.styles[S.style].height || 1.1), pivotLocal = a.rig.L + 0.74 * rigH + 0.05 / a.k;               // ความสูงจุดจับกิ่งเหนือพื้น (หน่วยในตัว holder ที่ย่อด้วย k)
  a.branch.position.set(P.x, P.y + pivotLocal * a.k, P.z); S.scene.add(a.branch); a.branch.visible = false; a.rig.group.position.set(0, pivotLocal, 0);
}
// ---------- เริ่มโชว์ ----------
export async function startFinaleShow(ctx) {
  if (S) return;
  const style = ctx.getStyle() === 'real' ? 'real' : 'cute';
  const data = guideData();
  const foundIds = SPECIES.filter((s) => data[s.id]).sort((a, b) => (data[a.id].first || data[a.id].time) - (data[b.id].first || data[b.id].time)).map((s) => s.id);
  const hiddenIds = SPECIES.filter((s) => !data[s.id]).map((s) => s.id);
  try { if (localStorage.getItem('kyc_debug')) window.__fs = () => S; } catch { /* ข้าม */ }      // ตัวช่วยทดสอบ (เฉพาะโหมดทดสอบ)
  S = { style, ctx, t: 0, running: false, ended: false, raf: 0, low: false, frames: 0, actors: [], extras: [], balloons: {}, foundIds, hiddenIds };
  const el = buildDom(style, foundIds.length); S.el = el;
  const q = (s) => el.querySelector(s);
  S.q = q;
  await new Promise((res) => {
    el.querySelector('.fsStart').addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.go === 'later') { cleanup(false); res(); return; }
      S.wantCam = b.dataset.go === 'cam'; S.demo = b.dataset.go === 'demo'; q('.fsStart').hidden = true; q('.fsLoad').hidden = false;
      snd.unlock(); window.dispatchEvent(new CustomEvent('kyc:selfie', { detail: 'open' }));      // ปล่อยกล้องหลัง/พักเกม (iPhone เปิดสองกล้องพร้อมกันไม่ได้)
      try { await begin(ctx); } catch (err) { console.error(err); cleanup(true); }
      res();
    });
  });
}

async function begin(ctx) {
  const { el, q, style } = S;
  if (S.demo) { S.foundIds = SPECIES.map((s) => s.id); S.hiddenIds = []; }                // โหมดตัวอย่าง: สัตว์ครบทุกตัวออกมาเต้น (ไม่ผูกกับสมุดภาคสนาม)
  const camP = S.wantCam ? selfie.start(style) : Promise.resolve(false);
  // --- three.js ---
  const gl = q('.fsGl'), fx = q('.fsFx');
  const renderer = new THREE.WebGLRenderer({ canvas: gl, alpha: true, antialias: true, preserveDrawingBuffer: false });
  S.pr = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setClearColor(0x000000, 0); renderer.setPixelRatio(S.pr);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 0.5, 0.1, 60);
  camera.position.set(0, 1.8, 7.5); camera.lookAt(0, 0.6, 0); camera.updateMatrixWorld(true);      // ต้องอัปเดตเมทริกซ์เอง ไม่งั้น Raycaster ใช้กล้องที่ยังไม่ขยับ → ตำแหน่งบนพื้นผิด
  scene.add(new THREE.HemisphereLight(0xfff0d8, style === 'real' ? 0x1a2236 : 0x6a5a7a, style === 'real' ? 1.5 : 1.9));
  const sun = new THREE.DirectionalLight(style === 'real' ? 0xffd9a0 : 0xffe2b8, style === 'real' ? 1.6 : 2.0); sun.position.set(2, 4, 4); scene.add(sun);
  Object.assign(S, { renderer, scene, camera, gl, fx, fxg: fx.getContext('2d') });
  const resize = () => {
    const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    renderer.setPixelRatio(S.pr); fx.width = Math.round(w * S.pr); fx.height = Math.round(h * S.pr);
  };
  resize(); window.addEventListener('resize', resize); S.resize = resize;
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  S.groundAt = (sx, sy) => { ray.setFromCamera(new THREE.Vector2(sx * 2 - 1, 1 - sy * 2), camera); const p = new THREE.Vector3(); return ray.ray.intersectPlane(plane, p) ? p : new THREE.Vector3(0, 0, 0); };
  S.screenOf = (v) => { const p = v.clone().project(camera); return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 }; };

  // --- โหลดโมเดล (เฉพาะที่ต้องใช้) ---
  const need = [...S.foundIds];
  const loadings = [
    ...need.map(async (id) => { try { const a = await buildActor(ctx, id); if (a) return a; } catch (e) { console.error('actor', id, e); } S.hiddenIds.push(id); S.foundIds = S.foundIds.filter((x) => x !== id); return null; }),
  ];
  const calvesP = Promise.all([buildActor(ctx, 'calf'), buildActor(ctx, 'calf')]).catch((e) => { console.error('calves', e); return []; });
  const mascotP = (async () => {
    try {
      const [flyM, perchM, flockM] = await Promise.all([ctx.loadModel('hornbill', style, 'fly'), ctx.loadModel('hornbill', style), ctx.loadModel('hornbill', style, 'flock')]);
      return { flyM, perchM, flockM };
    } catch (e) { console.error('mascot', e); return null; }
  })();
  const bar = q('.fsLoad u'); let done = 0; const total = loadings.length + 3;
  const tick = () => { done++; bar.style.width = (done / total * 100) + '%'; };
  const actors = (await Promise.all(loadings.map((p) => p.then((r) => { tick(); return r; })))).filter(Boolean);
  const calves = (await calvesP).filter(Boolean); tick(); const mascotModels = await mascotP; tick();
  const hasCam = await camP; tick();
  S.hasCam = hasCam;
  if (S.wantCam && !hasCam) S.camMsg = true;

  // --- สัตว์ที่พบตามลำดับที่ค้นพบ + ตัวที่ยังไม่พบ ---
  const order = [...S.foundIds, ...S.hiddenIds].slice(0, 8);
  order.forEach((id, i) => {
    const slot = SLOTS[i % SLOTS.length], P = S.groundAt(slot[0], slot[1]), tStart = TL.intro + i * ORDER_GAP;
    const a = actors.find((x) => x.id === id);
    const lab = document.createElement('div'); lab.className = 'fsLabel'; lab.hidden = true; lab.style.left = slot[0] * 100 + '%'; lab.style.top = (slot[1] + 0.012) * 100 + '%';
    q('.fsLabels').append(lab);
    if (a) {
      a.t0 = tStart; a.slot = slot; a.P = P; a.side = P.x < 0 ? -1 : 1; a.lab = lab; lab.innerHTML = `<span>${NAMES[id]}</span>`;
      a.holder.position.copy(P); a.holder.visible = false; scene.add(a.holder); S.actors.push(a);
      if (a.selfWalk && a.tiger) { /* เสือเดินเข้าเอง: ตั้งจุดเริ่มเป็นด้านข้าง/ไกลเข้าหาตำแหน่ง */ a.tiger.from.set(a.side * 0.8 / a.k, 0, -1.0 / a.k); }
      if (a.rig) setupBranch(ctx, a, P);
      const sh = ctx.createShadow(); const fp = a.fp || { x: 1, z: 1 }; const r = Math.max(fp.x, fp.z) * a.k * 0.55; sh.scale.set(r, r, 1); sh.position.copy(P); sh.position.y = 0.01; sh.visible = false; scene.add(sh); a.shadow = sh;
    } else {                                                                      // ยังไม่พบ → เงาดำ (ภาพเงาสำเร็จรูป ไม่ต้องโหลดโมเดล)
      lab.className = 'fsLabel hid'; lab.innerHTML = '<span>ยังซ่อนอยู่… กลับมาตามหาอีกนะ</span>';
      const sil = document.createElement('img'); sil.className = 'fsSil'; sil.src = `${BASE}ui/animals/${id}_sil.png`; sil.alt = ''; sil.hidden = true;
      sil.style.left = slot[0] * 100 + '%'; sil.style.top = slot[1] * 100 + '%'; q('.fsLabels').append(sil);
      S.extras.push({ kind: 'sil', id, t0: tStart, sil, lab });
    }
  });
  S.order = order;
  S.late = {};                                                                        // ตัวที่ยังไม่พบ: โหลดโมเดลเบื้องหลังระหว่างโชว์ เพื่อ "เฉลย" เป็นสัตว์จริงตอนจัดแถวปิดท้าย (เงาดำยังอยู่จนกว่าจะโหลดเสร็จ)
  for (const id of S.hiddenIds.slice(0, 8)) {
    buildActor(ctx, id).then((a) => {
      if (!S || !a) return;
      a.holder.visible = false; scene.add(a.holder);
      const sh = ctx.createShadow(), fp = a.fp || { x: 1, z: 1 }, r = Math.max(fp.x, fp.z) * a.k * 0.55; sh.scale.set(r, r, 1); sh.visible = false; scene.add(sh); a.shadow = sh;
      S.late[id] = a;
    }).catch((e) => console.error('late actor', id, e));
  }

  // --- ลูกช้าง + ท่อน้ำ ---
  S.calves = calves; S.drops = makeDrops(scene);
  calves.forEach((c, i) => {
    const sx = i === 0 ? 0.27 : 0.73, P = S.groundAt(sx, 0.86); c.P = P; c.side = i === 0 ? -1 : 1; c.t0 = TL.animals; c.holder.position.copy(P).add(new THREE.Vector3(c.side * 2.2, 0, 0)); c.holder.visible = false;
    scene.add(c.holder); c.setHeading(c.side < 0 ? Math.PI / 2 : -Math.PI / 2);
  });
  S.emitDrops = (actor, tip, dir, k) => {
    if (actor.id === 'elephant') {                                                // ช้างแม่เล่นน้ำ: พ่นเป็นน้ำพุโค้งขึ้นฟ้า
      if (S.t < TL.intro) return;
      if (S.t - (S.lastSplash || -9) > 0.45) { S.lastSplash = S.t; snd.splash(); }       // เสียงน้ำพ่น (จำกัดความถี่)
      S.drops.emit(tip, tip.clone().addScaledVector(dir, 2.4 * actor.k).add(new THREE.Vector3(0, 0.12 + 0.5 * actor.k, 0)), Math.max(2, Math.round(4 * k * (S.low ? 0.5 : 1)))); return;
    }
    if (actor.id !== 'calf' || S.t < TL.animals + 2.2 || S.t > TL.calves - 0.5) return;
    const other = S.calves.find((c) => c !== actor); if (!other) return;
    const target = other.holder.position.clone().lerp(actor.holder.position, 0.55); target.y = actor.holder.position.y + 1.1 * actor.k * 2.0;   // จุดตัดกลางซุ้ม
    S.drops.emit(tip, target, Math.max(2, Math.round(5 * k * (S.low ? 0.5 : 1))));
  };
  S.ripples = makeRipples(scene);
  S.atZ0 = (sx, sy) => { ray.setFromCamera(new THREE.Vector2(sx * 2 - 1, 1 - sy * 2), camera); const o = ray.ray.origin, d = ray.ray.direction, tz = -o.z / d.z; return new THREE.Vector3(o.x + d.x * tz, o.y + d.y * tz, 0); };

  // --- หิ่งห้อย ---
  S.flies = makeFireflies(scene, S.low); S.flyN = 0;

  // --- แฮ็คส์โก้ (มาสคอต) ---
  S.mascot = mascotModels ? makeMascot(ctx, mascotModels) : null;
  S.flock = mascotModels ? makeFlock(ctx, mascotModels.flockM) : null;                    // นกกกบินวนเหนือเวที กระพือปีกตามบีต

  // --- ปุ่ม/เริ่มวิ่ง ---
  q('.fsSkip').hidden = false; q('.fsSkip').addEventListener('click', () => endShow(true));
  q('.fsLoad').hidden = true; el.classList.add('run');
  snd.preload(['music', 'elephant', 'gaur', 'deer', 'tiger', 'hornbill', 'macaque', 'takong', 'gibbon', 'firework', 'shutter']).finally(() => snd.startMusic());
  S.running = true; S.t0 = performance.now(); S.last = S.t0;
  if (S.camMsg) toast('เปิดกล้องหน้าไม่ได้ ข้ามรูปหมู่ไปนะ');
  else setTimeout(() => { if (S && S.running && snd.state() !== 'running') toast('ยังไม่มีเสียง: ปิดโหมดเงียบที่สวิตช์ข้างเครื่อง แล้วเพิ่มระดับเสียง'); }, 1200);
  S.raf = requestAnimationFrame(loop);
}
function toast(msg) { const b = S.q('.fsBalloon'); b.textContent = msg; b.hidden = false; b.style.left = '50%'; b.style.top = '30%'; S.toastUntil = 3; }

// ---------- หิ่งห้อย / หยดน้ำ ----------
function makeFireflies(scene, low) {
  const N = low ? 24 : 54, pos = new Float32Array(N * 3), bornAt = new Float32Array(N), base = [];
  for (let i = 0; i < N; i++) { base.push([rnd(-1.4, 1.4), rnd(0.1, 2.2), rnd(-2.5, 1.2)]); bornAt[i] = (i / N) * 4.5; pos.set(base[i], i * 3); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ size: 0.16, map: softSprite(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  return { pts, pos, bornAt, base, N, update(t) {
    mat.opacity = clamp(t / 1.5, 0, 1) * 0.95;
    for (let i = 0; i < N; i++) {
      const age = t - bornAt[i]; const b = base[i];
      if (age < 0) { pos[i * 3 + 1] = -50; continue; }                       // ยังไม่ผุด
      pos[i * 3] = b[0] + Math.sin(t * 0.6 + i) * 0.12; pos[i * 3 + 1] = b[1] + ((age * 0.12) % 2.4) + Math.sin(t * 1.3 + i * 2) * 0.05; pos[i * 3 + 2] = b[2];
    }
    geo.attributes.position.needsUpdate = true;
  } };
}
function makeDrops(scene) {
  const CAP = 360, pos = new Float32Array(CAP * 3), vel = new Float32Array(CAP * 3), life = new Float32Array(CAP); let nxt = 0;
  for (let i = 0; i < CAP; i++) pos[i * 3 + 1] = -50;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.09, map: softSprite('220,240,255'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); pts.frustumCulled = false; scene.add(pts);
  const G = 6, T = 0.85;
  return {
    emit(tip, target, n) {
      for (let i = 0; i < n; i++) {
        const j = nxt; nxt = (nxt + 1) % CAP; const tt = T * rnd(0.9, 1.1);
        pos[j * 3] = tip.x; pos[j * 3 + 1] = tip.y; pos[j * 3 + 2] = tip.z;
        vel[j * 3] = (target.x - tip.x) / tt + rnd(-0.05, 0.05); vel[j * 3 + 1] = (target.y - tip.y) / tt + 0.5 * G * tt + rnd(-0.05, 0.1); vel[j * 3 + 2] = (target.z - tip.z) / tt + rnd(-0.05, 0.05);
        life[j] = tt + 0.25;
      }
    },
    update(dt) {
      for (let j = 0; j < CAP; j++) {
        if (life[j] <= 0) { pos[j * 3 + 1] = -50; continue; }
        life[j] -= dt; vel[j * 3 + 1] -= G * dt; pos[j * 3] += vel[j * 3] * dt; pos[j * 3 + 1] += vel[j * 3 + 1] * dt; pos[j * 3 + 2] += vel[j * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

// ---------- มาสคอต ----------
function makeMascot(ctx, { flyM, perchM }) {
  const style = S.style, def = ctx.ANIMALS.hornbill.styles[style], K = 0.55, scene = S.scene;
  const perchP = new THREE.Vector3();                                           // จุดเกาะ: ด้านบนของจอ (จุดตัดระนาบ z=0) — ภาพน่ารักมีนกวาดอยู่กลางกิ่งแล้ว จึงเกาะฝั่งซ้ายของกิ่งไม่ให้ซ้อนกัน
  const px = style === 'cute' ? 0.3 : 0.5, py = style === 'cute' ? 0.215 : 0.2;
  const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(px * 2 - 1, 1 - py * 2), S.camera);
  const o = ray.ray.origin, d = ray.ray.direction, tz = -o.z / d.z; perchP.set(o.x + d.x * tz, o.y + d.y * tz, 0);
  if (style === 'real') {                                                       // ฉากสมจริง (ท่าไม้ยามค่ำ) ไม่มีกิ่งไม้ในภาพ → สร้างกิ่ง+กลุ่มใบด้วยโค้ดให้แฮ็คส์โก้เกาะ
    const bark = new THREE.MeshLambertMaterial({ color: 0x4a3322 }), leaf = new THREE.MeshLambertMaterial({ color: 0x2f5a2a, flatShading: true });
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.05, 2.8, 8), bark); br.rotation.z = Math.PI / 2 + 0.04; br.position.set(perchP.x - 0.3, perchP.y - 0.03, 0); scene.add(br);
    for (const [dx, dy, r] of [[-1.5, 0.02, 0.2], [-1.0, 0.1, 0.14], [0.6, 0.04, 0.16], [1.0, 0.0, 0.22]]) { const lf2 = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaf); lf2.position.set(perchP.x + dx, perchP.y + dy, 0); lf2.scale.y = 0.7; scene.add(lf2); }
  }
  const inst = flyM.clone(true); ctx.deinterleave(inst);
  const wings = new WingFlapper(inst, (def.fly && def.fly.wings && def.fly.wings.params) || {});
  const fix = new THREE.Group(); fix.quaternion.copy(wings.forwardFix()); fix.add(inst);
  const flyGroup = new THREE.Group(), flyPitch = new THREE.Group(), flyBob = new THREE.Group(); flyBob.add(fix); flyPitch.add(flyBob); flyGroup.add(flyPitch); flyGroup.scale.setScalar(K); scene.add(flyGroup);
  const perch = perchM.clone(true); cloneMats(perch); const perchHolder = new THREE.Group(); perchHolder.add(perch); perchHolder.scale.setScalar(K); perchHolder.position.copy(perchP); perchHolder.rotation.y = 0; perchHolder.visible = false; scene.add(perchHolder);
  const land = perchP.clone().add(new THREE.Vector3(0, def.height * 0.5 * K, 0)), start = new THREE.Vector3(-3.2, perchP.y + 1.4, -1.5);
  const lf = new LandingFlight(start, land, { duration: 4.2, curve: 0.6 });
  const dummy = new THREE.Object3D(); let landedAt = -1;
  return {
    perchP, update(dt, t) {
      if (t < 0.3) { flyGroup.visible = false; return; }
      if (!lf.landed) {
        flyGroup.visible = true; const s = lf.update(dt); wings.mode = s.mode; wings.freqMul = s.freq || 1; wings.update(dt);
        flyGroup.position.copy(s.pos); dummy.position.copy(s.pos); dummy.lookAt(s.pos.clone().add(s.dir));
        const face = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)); flyGroup.quaternion.copy(dummy.quaternion).slerp(face, sm((s.t - 0.82) / 0.18));
        flyPitch.rotation.x = -s.pitch * Math.PI / 180; flyBob.position.y = wings.bob * inst.scale.x;
        if (s.landed) { landedAt = t; perchHolder.visible = true; }
      }
      if (landedAt >= 0) { const k = clamp((t - landedAt) / 0.4, 0, 1); setFade(flyGroup, 1 - k); setFade(perch, k); if (k >= 1) { flyGroup.visible = false; setFade(perch, 1); } perchHolder.position.y = perchP.y + Math.max(0, Math.sin(Math.min(1, (t - landedAt) / 0.45) * Math.PI)) * 0.04; }
      if (landedAt >= 0 && t > landedAt + 1 && S.bt) {                              // เกาะกิ่งแล้วโยกตัว/พองตามบีต
        const b = S.bt, hop = Math.abs(Math.sin(b.phase * Math.PI)), idx = b.index + b.phase;
        perchHolder.rotation.z = Math.sin(idx * Math.PI) * 0.14; perchHolder.scale.set(K * (1 + 0.05 * (1 - hop)), K * (1 - 0.06 * (1 - hop) + 0.04 * hop), K * (1 + 0.05 * (1 - hop)));
      }
    },
    dispose() { /* โมเดลเป็นสำเนา — ล้างด้วยการ dispose scene ตอนจบ */ },
  };
}

// ---------- วงน้ำกระเพื่อม (ช้างเล่นน้ำ) ----------
function makeRipples(scene) {
  const list = [], geo = new THREE.RingGeometry(0.82, 1, 40);
  return {
    add(pos, k) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xd6f2ff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.position.set(pos.x, 0.02, pos.z); scene.add(m); list.push({ m, age: 0, k });
      while (list.length > 12) { const o = list.shift(); scene.remove(o.m); o.m.material.dispose(); }
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const r = list[i]; r.age += dt; r.m.scale.setScalar(r.k * (0.4 + r.age * 1.7)); r.m.material.opacity = Math.max(0, 0.6 - r.age * 0.7);
        if (r.age > 0.9) { scene.remove(r.m); r.m.material.dispose(); list.splice(i, 1); }
      }
    },
  };
}

// ---------- นกกกบินวนเหนือเวที (กระพือปีก 1 ครั้งต่อบีต) ----------
function makeFlock(ctx, flyM) {
  const style = S.style, def = ctx.ANIMALS.hornbill.styles[style], K = 0.75, N = S.low ? 2 : 3, birds = [], wp = (def.flock && def.flock.wings && def.flock.wings.params) || {};
  const c = S.atZ0(0.5, 0.3), dummy = new THREE.Object3D();
  for (let i = 0; i < N; i++) {
    const inst = flyM.clone(true); ctx.deinterleave(inst);
    const wings = new WingFlapper(inst, wp), fix = new THREE.Group(); fix.quaternion.copy(wings.forwardFix()); fix.add(inst);
    const g = new THREE.Group(), pitch = new THREE.Group(), bob = new THREE.Group(); bob.add(fix); pitch.add(bob); g.add(pitch); g.scale.setScalar(0.001); g.visible = false; S.scene.add(g);
    birds.push({ wings, g, pitch, bob, inst, ph: i * 2.1 });
  }
  const at = (th) => new THREE.Vector3(c.x + Math.cos(th) * 1.05, c.y + Math.sin(th * 2) * 0.3, c.z + Math.sin(th) * 1.3 - 0.2);
  return {
    update(dt, t, bt) {
      const on = t > TL.intro + 3 && t < TL.end - 3, fade = sm((t - TL.intro - 3) / 1.5) * (1 - sm((t - (TL.end - 5)) / 2));
      for (const b of birds) {
        b.g.visible = on && fade > 0.01; if (!b.g.visible) continue;
        const th = t * 0.5 + b.ph, p = at(th), q = at(th + 0.06);
        b.g.position.copy(p); dummy.position.copy(p); dummy.lookAt(q); b.g.quaternion.copy(dummy.quaternion);
        b.pitch.rotation.z = -0.4 * Math.cos(th);                                          // เอียงปีกตามทางโค้ง
        b.wings.mode = 'flap'; b.wings.freqMul = (snd.bpm() / 60) / 2.4; b.wings.update(dt); b.bob.position.y = b.wings.bob * b.inst.scale.x;
        b.g.scale.setScalar(K * fade);
      }
    },
  };
}

// ---------- พลุใบไม้ (2D) ----------
function leafPath(g, s) { g.beginPath(); g.moveTo(0, -s); g.quadraticCurveTo(s * 0.8, -s * 0.2, 0, s); g.quadraticCurveTo(-s * 0.8, -s * 0.2, 0, -s); g.closePath(); }
function fireLeaves() {
  const w = S.fx.width, h = S.fx.height, cx = w * rnd(0.2, 0.8), cy = h * rnd(0.08, 0.3), n = S.low ? 14 : 28, hue = [[110, 70, 55], [48, 95, 60], [140, 60, 50]][Math.floor(Math.random() * 3)];
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + rnd(-0.1, 0.1), sp = rnd(0.12, 0.28) * w; S.leaves.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: a, vr: rnd(-4, 4), life: 1, s: rnd(0.014, 0.026) * w, hue }); }
  snd.firework();
}

// ---------- วงจรเฟรม ----------
function labelAt(a, t) {
  if (!a.lab) return;
  const arrived = t >= a.t0 + WALK + 0.1; a.lab.hidden = !arrived;
}
function loop(now) {
  if (!S || !S.running) return;
  S.raf = requestAnimationFrame(loop);
  const dt = Math.min(DT_MAX, (now - S.last) / 1000); S.last = now; const t = (now - S.t0) / 1000; S.t = t;
  S.frames++;
  if (!S.fpsDone && now - S.t0 >= 2000) {                                   // วัด fps 2 วินาทีแรก: ต่ำกว่า 45 → ลดภาระ (pixelRatio 1, อนุภาคครึ่งหนึ่ง, ไม่เปิดเงาจริง)
    S.fpsDone = true; S.fps = S.frames / ((now - S.t0) / 1000);
    if (S.fps < 45) { S.low = true; S.pr = 1; S.resize(); const f = S.flies; if (f) f.pts.geometry.setDrawRange(0, Math.floor(f.N / 2)); }
  }
  const q = S.q;
  // ฉากสว่างขึ้น
  q('.fsFade').style.opacity = String(1 - sm(t / 4));
  const bt = snd.beat(); S.bt = bt;
  const newBeat = bt.index !== S.lastIdx; S.lastIdx = bt.index;
  S.flies.update(t); S.drops.update(dt); S.flies.pts.material.size = 0.16 * (1 + 0.45 * Math.abs(Math.sin(bt.phase * Math.PI)));      // หิ่งห้อยพองตามบีต
  if (S.mascot) S.mascot.update(dt, t);
  if (S.flock) S.flock.update(dt, t, bt);
  S.ripples.update(dt);
  // บอลลูนมาสคอต
  const bal = q('.fsBalloon'), mp = S.mascot && S.mascot.perchP;
  const say = t > 4.2 && t < 8.6 ? 'เก่งมากเลย นักสำรวจ!' : (t > TL.smile && t < TL.count + 0.3 ? 'ยิ้มนะ!' : '');
  if (say) { if (bal.textContent !== say || bal.hidden) { bal.textContent = say; bal.hidden = false; snd.pop(); } if (mp) { const sp = S.screenOf(mp.clone().add(new THREE.Vector3(0, 0.25, 0))); bal.style.left = sp.x * 100 + '%'; bal.style.top = (sp.y - 0.015) * 100 + '%'; } }
  else if (!bal.hidden && !(S.toastUntil && t < S.toastUntil)) bal.hidden = true;
  // จัดแถวปิดท้าย (31.2 วิ): สัตว์ทุกตัวค่อยๆ เดินไปยืนสองข้างเวที + ตัวที่ยังไม่พบ "เฉลย" เป็นสัตว์จริงเดินเข้ามา + ข้อความอำลา
  if (t >= TL.formation && !S.formed) {
    S.formed = true;
    for (const a of S.actors) {
      const f = FORM[a.id]; if (!f || !a.P) continue;
      a.P0 = a.P.clone(); a.FP = S.groundAt(f[0], f[1]); a.tw0 = t; a.slot = f; a.side = a.FP.x < 0 ? -1 : 1;
      if (a.lab) { a.lab.style.left = f[0] * 100 + '%'; a.lab.style.top = (f[1] + 0.012) * 100 + '%'; }          // ป้ายชื่อเลื่อนตามไปที่ใหม่ (CSS transition)
    }
  }
  if (t >= TL.reveal) {
    for (const e of S.extras) {
      if (e.kind !== 'sil' || e.revealed) continue; const a = S.late && S.late[e.id]; if (!a) continue;
      e.revealed = true; const f = FORM[e.id] || [0.5, 0.7];
      a.P = S.groundAt(f[0], f[1]); a.FP = a.P.clone(); a.P0 = a.P.clone(); a.tw0 = -1; a.kf = 0.72; a.side = a.P.x < 0 ? -1 : 1; a.slot = f; a.t0 = t; a.lab = e.lab;
      e.lab.className = 'fsLabel'; e.lab.innerHTML = `<span>${NAMES[e.id]}</span>`; e.lab.style.left = f[0] * 100 + '%'; e.lab.style.top = (f[1] + 0.012) * 100 + '%'; e.lab.hidden = true; e.sil.hidden = true; e.done = true;
      a.holder.position.copy(a.P); a.holder.visible = false;
      if (a.tiger) a.tiger.from.set(a.side * 0.8 / a.k, 0, -1.0 / a.k);
      if (a.rig) setupBranch(S.ctx, a, a.P);
      S.actors.push(a);
    }
  }
  const bn = q('.fsBanner'), showBn = t >= TL.formation + 0.4 && t < TL.shoot + 0.3; if (bn.hidden === showBn) { bn.hidden = !showBn; if (showBn) { bn.classList.remove('in'); void bn.offsetWidth; bn.classList.add('in'); } }
  // สัตว์
  for (const a of S.actors) {
    if (a.FP && a.tw0 >= 0) { const e = ease((t - a.tw0) / 1.8); a.P.lerpVectors(a.P0, a.FP, e); a.kf = 1 - 0.28 * e; if (a.shadow) a.shadow.scale.setScalar(a.shadow.scale.x); }   // เดินไปยืนในแถวปิดท้าย + ย่อตัวลง
    const k = clamp((t - a.t0) / WALK, 0, 1);
    if (t >= a.t0 && !a.started) { a.started = true; a.holder.visible = true; if (a.shadow) a.shadow.visible = true; if (a.branch) a.branch.visible = true; snd.voice(a.id); }
    if (a.started) {
      if (!a.selfWalk) {
        const e = ease(k), from = a.P.clone().add(new THREE.Vector3(a.side * 2.4, 0, 0));
        a.holder.position.lerpVectors(from, a.P, e); a.holder.position.y = Math.abs(Math.sin(k * 11)) * 0.03 * Math.max(0, 1 - e);
        a.setHeading(k < 1 ? (a.side < 0 ? Math.PI / 2 : -Math.PI / 2) * (1 - sm((k - 0.7) / 0.3)) + (-a.side * 0.5) * sm((k - 0.7) / 0.3) : -a.side * 0.5 * (1 - photoLook(a, t)));
        if (k >= 1 && !a.posed) { a.posed = true; a.pose(); }
      }
      if (a.selfWalk && a.FP) { a.holder.position.set(a.P.x, a.holder.position.y, a.P.z); if (a.branch) a.branch.position.set(a.P.x, a.branch.position.y, a.P.z); }   // เสือ/ชะนีเดินเองในตัว holder ไม่ผ่านโค้ดเดินเข้า → ตามตำแหน่งแถวเอง
      if (a.shadow) a.shadow.position.set(a.holder.position.x, 0.01, a.holder.position.z);
      a.update(dt * (a.rv || 1), t);
      if (a.posed || (a.selfWalk && t > a.t0 + 1.0)) { const b2 = a._bt || (a._bt = {}); Object.assign(b2, bt); b2.phase = (bt.phase + (a.rp || 0) + 1) % 1; dance(a, b2); if (a.choreo) a.choreo(bt, t, dt, newBeat); }      // ถึงที่แล้ว → เต้นตามเพลง + ท่าประจำตัว
    }
    labelAt(a, t);
  }
  for (const e of S.extras) { if (e.kind === 'sil' && !e.done) { const on = t >= e.t0; e.sil.hidden = !on; e.sil.style.opacity = String(sm((t - e.t0) / 0.8) * 0.85); const lab = t >= e.t0 + 0.6 && t < e.t0 + 3.4; e.lab.hidden = !lab; if (lab) { e.lab.hidden = false; } } }
  // ลูกช้าง
  for (const c of S.calves) {
    const k = clamp((t - c.t0) / 1.4, 0, 1);
    if (t >= c.t0 && !c.started) { c.started = true; c.holder.visible = true; snd.voice('elephant'); }
    if (c.started) {
      const e = ease(k), from = c.P.clone().add(new THREE.Vector3(c.side * 2.4, 0, 0)); c.holder.position.lerpVectors(from, c.P, e); c.holder.position.y = Math.abs(Math.sin(k * 10)) * 0.03 * Math.max(0, 1 - e);
      c.setHeading(k < 1 ? (c.side < 0 ? Math.PI / 2 : -Math.PI / 2) : (c.side < 0 ? 0.9 : -0.9));
      if (t > TL.animals + 2 && !c.posed) { c.posed = true; c.pose(); }
      if (t > TL.calves - 0.2 && c.ele.mode === 'water') c.ele.setMode('manual');
      c.update(dt * (c.rv || 1));
      if (k >= 1) { dance(c, bt); if (c.choreo) c.choreo(bt, t, dt, newBeat); }
      if (t >= TL.formation + 0.2) { const fk = 1 - sm((t - TL.formation - 0.2) / 0.6); c.holder.scale.multiplyScalar(fk); if (fk <= 0.01) c.holder.visible = false; }     // ลูกช้างลาออกจากเวที เปิดที่ให้แถวปิดท้าย
    }
  }
  // พลุใบไม้ (25–32) + ตัวคน/เฟรมถ่าย (32–40) บน canvas 2D
  const g = S.fxg, W = S.fx.width, H = S.fx.height; g.clearRect(0, 0, W, H);
  if (newBeat && bt.index % 2 === 0 && t >= TL.animals + 2.5 && t < TL.calves + 0.3) fireLeaves();               // พลุใบไม้ระเบิดทุก 2 บีต
  S.leaves = S.leaves || [];
  for (let i = S.leaves.length - 1; i >= 0; i--) {
    const l = S.leaves[i]; l.life -= dt * 0.7; if (l.life <= 0) { S.leaves.splice(i, 1); continue; }
    l.vy += dt * W * 0.2; l.vx *= 0.985; l.vy *= 0.985; l.x += l.vx * dt; l.y += l.vy * dt; l.rot += l.vr * dt;
    g.save(); g.translate(l.x, l.y); g.rotate(l.rot); g.globalAlpha = clamp(l.life * 1.4, 0, 1); g.fillStyle = `hsl(${l.hue[0]},${l.hue[1]}%,${l.hue[2]}%)`; leafPath(g, l.s); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -l.s * 0.85); g.lineTo(0, l.s * 0.85); g.stroke(); g.restore();
  }
  const phaseD = t >= TL.smile && S.hasCam && !S.shot;
  if (phaseD) { selfie.step(); selfie.draw(g, W, H, { base: 0.97, scale: 0.62 }); }
  // นับถอยหลัง
  const cd = q('.fsCount');
  if (t >= TL.count && t < TL.shoot) { const n = 3 - Math.floor((t - TL.count) / ((TL.shoot - TL.count) / 3)); if (cd.textContent !== String(n)) { cd.textContent = String(n); cd.classList.remove('tick'); void cd.offsetWidth; cd.classList.add('tick'); } cd.hidden = false; }
  else cd.hidden = true;
  if (t >= TL.shoot - 1.1 && !S.photoM) photoMoment(t);
  if (t >= TL.shoot && !S.shot) { S.shot = true; shoot(); }
  S.renderer.render(S.scene, S.camera);
  if (t >= TL.end && !S.ending && !S.shooting) endShow(false);
}

// ---------- ช่วงถ่ายรูป (photoMoment) ----------
// ก่อนชัตเตอร์ ~1.1 วินาที: สัตว์ไล่หันหน้ามองกล้องทีละตัว (ห่างกันตัวละ 120 มิลลิวินาที) ค้างไว้ 1.5 วินาที — หันจากแนวแถวเดิม (~29°) เข้าหากล้อง ไม่เกิน 35°
function photoMoment(t) {
  S.photoM = true; snd.pop();
  S.actors.forEach((a, i) => { a.lookT = t + i * 0.12; });
}
function photoLook(a, t) {
  if (a.lookT == null) return 0;
  const u = t - a.lookT;
  return sm(u / 0.35) * (1 - sm((u - 1.5) / 0.35));
}

// ---------- ถ่ายรูปหมู่ ----------
async function shoot() {
  if (!S.hasCam) return;
  S.shooting = true;
  try {
    const gl = S.gl, W = 1080, H = Math.round(1080 * gl.clientHeight / gl.clientWidth), out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d');
    // พื้นหลัง cover → three (เฟรมเดียวกับที่เห็น) → ตัวคน
    const bg = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = `${BASE}scenes/finale_show_${S.style}.jpg`; });
    if (bg) { const k = Math.max(W / bg.naturalWidth, H / bg.naturalHeight), dw = bg.naturalWidth * k, dh = bg.naturalHeight * k; g.drawImage(bg, (W - dw) / 2, (H - dh) / 2, dw, dh); }
    S.renderer.render(S.scene, S.camera); g.drawImage(gl, 0, 0, W, H);
    selfie.step(); selfie.draw(g, W, H, { base: 0.97, scale: 0.62 });
    snd.shutter(); const fl = S.q('.fsFlash'); fl.hidden = false; fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    if (blob) {
      await addPhoto(blob, { scene: 'finale', style: S.style });
      window.dispatchEvent(new CustomEvent('kyc:groupphoto'));      // ระบบคะแนน: ถ่ายรูปหมู่ได้ +แต้ม
      const url = URL.createObjectURL(blob); S.resultUrl = url; const r = S.q('.fsResult'); r.querySelector('img').src = url; r.hidden = false;
    }
  } catch (e) { console.error('group photo', e); }
  S.shooting = false; S.shotAt = S.t;
  await sleep(3200); if (S) endShow(false);
}

// ---------- จบ ----------
function cleanup(restore) {
  if (!S) return; const s = S; S = null;
  cancelAnimationFrame(s.raf); s.running = false;
  try { window.removeEventListener('resize', s.resize); } catch { /* ข้าม */ }
  try { selfie.stop(); } catch { /* ข้าม */ }
  snd.stopMusic();
  try {
    s.scene && s.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); });
    s.renderer && s.renderer.dispose();
  } catch { /* ข้าม */ }
  try { s.ctx.releaseCache(['elephant:', 'elephant_calf:', 'gaur:', 'deer:', 'tiger:', 'macaque:', 'takong:', 'gibbon:']); } catch { /* ข้าม */ }   // ไม่ปล่อย hornbill: (นกนำทางของเกมยังใช้อยู่)
  if (s.resultUrl) setTimeout(() => URL.revokeObjectURL(s.resultUrl), 500);
  s.el.remove();
  window.dispatchEvent(new CustomEvent('kyc:selfie', { detail: 'close' }));      // เปิดกล้องหลังของเกมคืน
  if (restore) { /* ไม่มีการเปลี่ยนหน้า */ }
}
function endShow(skipped) {
  if (!S || S.ending) return; S.ending = true;
  cleanup(false);
  window.dispatchEvent(new CustomEvent('kyc:trip', { detail: 'pageSummary' }));           // จบโชว์ → หน้าสรุปทริป
}
export function stopFinaleShow() { if (S) cleanup(false); }
export const __finaleDebug = () => S;
