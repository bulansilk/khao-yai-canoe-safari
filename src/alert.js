// alert.js — ท่า "เงยหัว หูตั้ง ระวังภัย" เป็นระยะ สำหรับสัตว์ที่ใช้ QuadrupedAnimator (src/drink.js) กินน้ำอยู่
// (เขียนโดย Claude — ไม่ได้แก้ไฟล์ drink.js ของ BL; ทำงานเหนือมันผ่านตัวแปรสาธารณะ/ภายในของ animator)
//
//   const anim = new QuadrupedAnimator(model, params);
//   fixAxis(anim, 'z');                              // (ถ้าจำเป็น) บังคับแกนลำตัว — เช่น กวางน่ารักหูกางกว้างกว่าตัว
//   const ears = new EarPerk(anim, { ... });         // ดัดหู: ตั้งขึ้น + สะบัด
//   const alert = new AlertBehavior(anim, ears, cfg);
//   // ทุกเฟรม (ก่อน anim.update): alert.update(dt, faceYawDeg);  anim.update(dt);
//
// หลักการ: หูถูกดัดที่ "ตำแหน่งตั้งต้น P ของ animator" ก่อน animator ดัดหัวทับ → หูตามหัวไปเองตอนก้ม/เงย
import * as THREE from 'three';

const smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const D2R = Math.PI / 180;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function rot(x, y, z, kx, ky, kz, th, out) {
  const c = Math.cos(th), s = Math.sin(th), d = (kx * x + ky * y + kz * z) * (1 - c);
  out[0] = x * c + (ky * z - kz * y) * s + kx * d;
  out[1] = y * c + (kz * x - kx * z) * s + ky * d;
  out[2] = z * c + (kx * y - ky * x) * s + kz * d;
}

// บังคับแกนลำตัว (animator เลือกแกนที่ยาวกว่าอัตโนมัติ — ผิดกับสัตว์ที่หู/เขากางกว้างกว่าตัว)
export function fixAxis(anim, axis) {
  const la = axis === 'x' ? 0 : 2;
  anim.lenAxis = la; anim.latAxis = 2 - la;
  const lo = anim.box.min.getComponent(la), L = anim.box.max.getComponent(la) - lo;
  let topLo = -Infinity, topHi = -Infinity;
  for (const pt of anim.parts) for (let i = 0; i < pt.n; i++) {
    const a = (pt.P[i * 3 + la] - lo) / L, y = pt.P[i * 3 + 1];
    if (a < 0.2 && y > topLo) topLo = y; if (a > 0.8 && y > topHi) topHi = y;
  }
  anim.autoFlip = topLo > topHi;
  anim.setParams({});
}

// หาปลายจมูกเอง (ใช้ปล่อยวงน้ำ/คำนวณความลึกที่ยืน): จุดที่อยู่หน้าสุดของหัว (น้ำหนักหัวเต็ม) ที่ต่ำกว่า yMax (สัดส่วนความสูง)
// animator เลือกจุดที่ต่ำกว่าระดับคอ ซึ่งกวางจมูกสูงกว่าคอจึงเลือกผิดเป็นใต้คาง
export function setMuzzle(anim, yMax) {
  const b = anim.box, la = anim.lenAxis, L = anim.size.getComponent(la), H = anim.size.y;
  const headLow = anim.autoFlip !== !!anim.p.flip, lo = b.min.getComponent(la), hi = b.max.getComponent(la);
  let best = -1, found = null;
  for (const pt of anim.parts) for (let i = 0; i < pt.n; i++) {
    if (pt.wH[i] < 0.99 || (pt.P[i * 3 + 1] - b.min.y) / H >= yMax) continue;
    const t = headLow ? (hi - pt.P[i * 3 + la]) / L : (pt.P[i * 3 + la] - lo) / L;
    if (t > best) { best = t; found = { part: pt, i }; }
  }
  if (found) anim.muzzle = found;
}

// กรองน้ำหนักหัวตามความสูง: animator ถ่วงน้ำหนักหัวตามตำแหน่งยาวอย่างเดียว ถ้าขาหน้าอยู่ช่วงเดียวกับหลังหัว (กวางน่ารัก) ขาจะถูกดัดตามหัว
// → คูณน้ำหนักด้วยตัวกรอง: จุดที่ต่ำกว่า yMin (สัดส่วนความสูง) ไม่ตามหัว  (ต้องเรียกหลัง fixAxis / setParams ทุกครั้ง เพราะ setParams คำนวณน้ำหนักใหม่)
export function limitHeadByHeight(anim, yMin, soft = 0.04) {
  const b = anim.box, H = anim.size.y;
  for (const pt of anim.parts) for (let i = 0; i < pt.n; i++) pt.wH[i] *= smooth(yMin - soft, yMin + soft, (pt.P[i * 3 + 1] - b.min.y) / H);
}

// ดัดหู: perk 0..1 (ตั้งขึ้น/หันไปข้างหน้า) + twitch (องศา ±) ต่อข้าง
//   cfg: tMin/tMax (หูอยู่ที่ t ช่วงนี้), latMin/latMax (สัดส่วนของครึ่งความกว้างลำตัวด้านข้าง), yMin/yMax (สัดส่วนความสูง),
//        roll (องศาที่หูตั้งขึ้น), swivel (องศาที่หูหันไปข้างหน้า), ramp (สัดส่วนความยาวหูที่ใช้เป็นช่วงโค้งฐานหู)
export class EarPerk {
  constructor(anim, cfg = {}) {
    this.anim = anim; this.cfg = { tMin: 0.6, tMax: 1.01, latMin: 0.4, latMax: 1, yMin: 0.6, yMax: 1, roll: 40, swivel: 15, ramp: 0.35, ...cfg };
    const b = anim.box, la = anim.lenAxis, lt = anim.latAxis, L = anim.size.getComponent(la), H = anim.size.y;
    const headLow = anim.autoFlip !== !!anim.p.flip, lo = b.min.getComponent(la), hi = b.max.getComponent(la);
    const tOf = (c) => (headLow ? (hi - c) / L : (c - lo) / L);
    const latC = (b.min.getComponent(lt) + b.max.getComponent(lt)) / 2, halfW = (b.max.getComponent(lt) - b.min.getComponent(lt)) / 2;
    this.F = anim.F; this.U = [0, 1, 0]; this.Lat = [0, 0, 0]; this.Lat[lt] = 1;
    const c = this.cfg; this.parts = []; const sides = { '-1': [], '1': [] };
    for (const pt of anim.parts) {
      const idx = [], side = [];
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3, lat = pt.P[j + lt] - latC, al = Math.abs(lat) / halfW, y = (pt.P[j + 1] - b.min.y) / H;
        if (tOf(pt.P[j + la]) >= c.tMin && tOf(pt.P[j + la]) <= c.tMax && al >= c.latMin && al <= c.latMax && y >= c.yMin && y <= c.yMax) { idx.push(i); side.push(lat >= 0 ? 1 : -1); sides[lat >= 0 ? '1' : '-1'].push([pt.P[j], pt.P[j + 1], pt.P[j + 2], Math.abs(lat)]); }
      }
      this.parts.push({ pt, idx: Int32Array.from(idx), side: Int8Array.from(side), P0: pt.P.slice(), N0: pt.N.slice() });
    }
    // จุดหมุนของหูแต่ละข้าง = จุดเฉลี่ยของส่วนที่ใกล้กึ่งกลางหัวที่สุด (โคนหู); ความยาวหู = ระยะไกลสุดจากโคน
    this.pivot = {}; this.earLen = {};
    for (const s of ['-1', '1']) {
      const arr = sides[s]; if (!arr.length) { this.pivot[s] = [0, 0, 0]; this.earLen[s] = 1; continue; }
      const sorted = arr.slice().sort((a, b2) => a[3] - b2[3]), k = Math.max(1, Math.floor(arr.length * 0.12)), pv = [0, 0, 0];
      for (let i = 0; i < k; i++) { pv[0] += sorted[i][0] / k; pv[1] += sorted[i][1] / k; pv[2] += sorted[i][2] / k; }
      this.pivot[s] = pv; this.earLen[s] = Math.max(...arr.map((p) => Math.hypot(p[0] - pv[0], p[1] - pv[1], p[2] - pv[2]))) || 1;
    }
    this.count = sides['-1'].length + sides['1'].length;
    this._o = [0, 0, 0];
  }

  // สี debug: หู = แดง (ใช้ตรวจว่าเลือกถูกส่วนไหม)
  debugColor() {
    for (const e of this.parts) {
      const col = e.pt.mesh.geometry.attributes.color.array; col.fill(1);
      for (const i of e.idx) { col[i * 3] = 1; col[i * 3 + 1] = 0.15; col[i * 3 + 2] = 0.15; }
      e.pt.mesh.geometry.attributes.color.needsUpdate = true;
      for (const m of e.pt.mats) { m.map = null; m.color.set(0xffffff); m.vertexColors = true; m.needsUpdate = true; }   // ปิดพื้นผิว ให้เห็นเฉพาะสีขาว/แดง
    }
  }

  // perk: 0..1 ; twitchL/R (องศา) ; เรียกก่อน anim.update()
  apply(perk, twL = 0, twR = 0) {
    const c = this.cfg, F = this.F, U = this.U, o = this._o;
    for (const e of this.parts) {
      const { pt, idx, side, P0, N0 } = e;
      for (let n = 0; n < idx.length; n++) {
        const i = idx[n], j = i * 3, s = side[n], key = s > 0 ? '1' : '-1', pv = this.pivot[key];
        const d = [s * this.Lat[0], s * this.Lat[1], s * this.Lat[2]];                 // ทิศปลายหูออกด้านข้าง
        const rollSign = Math.sign(dot(cross(F, d), U)) || 1, yawSign = Math.sign(dot(cross(U, d), F)) || 1;
        const w = smooth(0, this.earLen[key] * c.ramp, Math.hypot(P0[j] - pv[0], P0[j + 1] - pv[1], P0[j + 2] - pv[2]));   // โค้งนุ่มที่ฐานหู
        const roll = (c.roll * perk + (s > 0 ? twL : twR)) * D2R * rollSign * w, yaw = c.swivel * perk * D2R * yawSign * w;
        rot(P0[j] - pv[0], P0[j + 1] - pv[1], P0[j + 2] - pv[2], F[0], F[1], F[2], roll, o);
        rot(o[0], o[1], o[2], U[0], U[1], U[2], yaw, o);
        pt.P[j] = o[0] + pv[0]; pt.P[j + 1] = o[1] + pv[1]; pt.P[j + 2] = o[2] + pv[2];
        rot(N0[j], N0[j + 1], N0[j + 2], F[0], F[1], F[2], roll, o); rot(o[0], o[1], o[2], U[0], U[1], U[2], yaw, o);
        pt.N[j] = o[0]; pt.N[j + 1] = o[1]; pt.N[j + 2] = o[2];
      }
    }
  }
}

// ท่าระวังภัยเป็นระยะ: ระหว่างกินน้ำ → หยุด เงยหัวขึ้น หูตั้ง กวาดสายตา แล้วมองมาที่กล้อง → ก้มกลับไปกินน้ำต่อ
export class AlertBehavior {
  constructor(anim, ears, cfg = {}) {
    this.anim = anim; this.ears = ears;
    this.cfg = { interval: [7, 13], hold: [3.2, 4.6], upPitch: 16, scanYaw: 30, lookLast: 1.5, firstAfter: [3, 5], ...cfg };
    this.state = 'wait'; this.t = 0; this.dur = rnd(...this.cfg.firstAfter); this.perk = 0; this._time = 0;
    this._from = { pitch: 0, yaw: 0 }; this.faceYaw = 0; this.flickT = rnd(1.5, 3.5); this.flick = { l: 0, r: 0, tl: 0, tr: 0 };
    this.alerts = 0;
  }
  // ช่วงที่กวางจ้องกล้อง (ภาพหายาก): ยกหัวเสร็จแล้ว และอยู่ช่วงท้ายของ hold
  get facing() { return this.state === 'hold' && this.t >= this.dur - this.cfg.lookLast; }
  trigger() { if (this.state === 'wait') this.dur = 0; }     // บังคับให้ระวังภัยเดี๋ยวนี้ (ใช้ทดสอบ)
  get alerting() { return this.state === 'raise' || this.state === 'hold' || this.state === 'lower'; }

  update(dt, faceYawDeg = 0) {
    const a = this.anim, c = this.cfg, p = a.pose; this._time += dt; this.t += dt; this.faceYaw = faceYawDeg;
    switch (this.state) {
      case 'wait':
        if (this.t >= this.dur) { this.state = 'raise'; this.t = 0; this.dur = 0.5; a.auto = false; this._from = { pitch: p.pitch, yaw: p.yaw }; this.alerts++; }
        break;
      case 'raise': {
        const k = ease(Math.min(1, this.t / this.dur));
        p.pitch = lerp(this._from.pitch, -c.upPitch, k); p.yaw = lerp(this._from.yaw, 0, k); this.perk = smooth(0, 1, this.t / (this.dur * 0.8));
        if (this.t >= this.dur) { this.state = 'hold'; this.t = 0; this.dur = rnd(...c.hold); }
        break; }
      case 'hold': {
        // กวาดสายตาซ้าย-ขวาก่อน แล้วหยุดจ้องกล้องช่วงท้าย
        const scanEnd = this.dur - c.lookLast, kLook = smooth(scanEnd - 0.5, scanEnd, this.t);
        const scan = c.scanYaw * Math.sin((this.t / Math.max(0.5, scanEnd)) * Math.PI * 2);
        p.yaw = lerp(scan, this.faceYaw, kLook); p.pitch = -c.upPitch + 2 * Math.sin(this._time * 1.3);
        if (this.t >= this.dur) { this.state = 'lower'; this.t = 0; this.dur = 0.8; this._from = { pitch: p.pitch, yaw: p.yaw }; }
        break; }
      case 'lower': {
        const k = ease(Math.min(1, this.t / this.dur));
        p.pitch = lerp(this._from.pitch, 0, k); p.yaw = lerp(this._from.yaw, 0, k); this.perk = 1 - smooth(0, 1, this.t / (this.dur * 0.9));
        if (this.t >= this.dur) {                       // กลับไปกินน้ำ: ท่าเริ่มที่ pitch 0 ตรงกับสถานะ idle ของ animator ไม่กระตุก
          a.auto = true; Object.assign(a._seq, { state: 'idle', t: 0, dur: rnd(0.6, 1.2) });
          this.state = 'wait'; this.t = 0; this.dur = rnd(...c.interval); this.perk = 0;
        }
        break; }
    }
    if (this.alerting) p.tail = a.p.tailSwing * 0.5 * Math.sin(this._time * 3.0);   // เดิน auto หยุด หางต้องขยับเอง
    // หูสะบัดเบาๆ (ทั้งตอนกินน้ำ — ปัดแมลง — และตอนระวังภัย)
    this.flickT -= dt;
    if (this.flickT <= 0) { this.flickT = rnd(1.2, this.alerting ? 2 : 4.5); const side = Math.random() < 0.5; this.flick[side ? 'tl' : 'tr'] = rnd(10, 20) * (Math.random() < 0.5 ? -1 : 1) * (this.alerting ? 0.7 : 1); }
    this.flick.l += (this.flick.tl - this.flick.l) * Math.min(1, dt * 18); this.flick.r += (this.flick.tr - this.flick.r) * Math.min(1, dt * 18);
    this.flick.tl *= Math.pow(0.05, dt); this.flick.tr *= Math.pow(0.05, dt);
    this.ears.apply(this.perk, this.flick.l, this.flick.r);
  }
}
