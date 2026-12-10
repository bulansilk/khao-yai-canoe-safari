// gibbon.js — ชะนีห้อยโหน (brachiation) แบบ procedural ไม่ใช้กระดูก: ดัด vertex ของโมเดลชิ้นเดียว (gibbon_{cute,real}.glb ท่ายืนแขนห้อย)
//   GibbonDeformer : แยกแขนซ้าย/ขวา ขา หัว ด้วยน้ำหนักจากตำแหน่ง vertex แล้วหมุนรอบจุดไหล่/สะโพก/คอ (หมุนรอบแกนข้างลำตัว)
//   GibbonRig      : จลนศาสตร์ห้อยโหน — แขนข้างที่จับกิ่งตรงเหนือหัว ลำตัวแกว่งเป็นลูกตุ้มรอบมือ มืออีกข้างเอื้อมไปจับกิ่งข้างหน้า
//                    แล้วสลับมือ (hand-over-hand) ; หยุดห้อยแกว่งอยู่กับที่ได้ (hang) แล้วหันมองกล้อง
// โมเดลต้อง normalize แล้ว (เท้า y=0, กึ่งกลาง x/z=0, หน้า +Z) — ctx.loadModel ทำให้อยู่แล้ว ; พารามิเตอร์ทั้งหมดเป็นสัดส่วนของความสูงตัว (H)
import * as THREE from 'three';

export const GIBBON_DEFAULTS = {
  shoulderY: 0.74,     // ความสูงจุดไหล่ (สัดส่วน H)
  shoulderX: 0.09,     // ระยะไหล่จากแกนกลางตัว
  armIn: 0.12,        // เริ่มนับเป็น "แขน" เมื่อห่างแกนกลางเกินค่านี้ที่ระดับไหล่
  armSlope: 0.06,      // ขอบแขนเฉียงออกเมื่อต่ำลง (x ที่เริ่มเป็นแขน เพิ่มขึ้น slope × (shoulderY − y))
  armBlend: 0.03,      // ความกว้างช่วงไล่น้ำหนักแขน↔ลำตัว
  hipY: 0.40,          // จุดหมุนขา (สัดส่วน H)
  legBlend: 0.07,
  neckY: 0.80,         // หัวเริ่มที่ความสูงนี้ขึ้นไป
  neckBlend: 0.05,
  armLen: 0,           // 0 = วัดจากโมเดล (ไหล่→ปลายมือ)
  swing: 0.5,          // แอมพลิจูดลูกตุ้ม (rad) ต่อรอบที่ travel
  period: 0.95,        // วินาทีต่อหนึ่งรอบ (ต่อหนึ่งมือ)
  hangSwing: 0.22,     // แอมพลิจูดตอน hang (แกว่งอยู่กับที่)
  hangPeriod: 2.2,
  lean: 0.45,          // ลำตัวเอียงตามลูกตุ้มกี่ส่วน (ที่เหลือ = แขนเอียงเทียบลำตัว)
  legTrail: 0.55,      // ขาแกว่งตามหลังลูกตุ้ม
  legTuck: 0.28,       // งอสะโพกพับขาไว้ (rad)
  headLevel: 0.6,      // หัวชดเชยการเอียงลำตัวกี่ส่วน (ให้หน้ายังมองตรง)
  lookMax: 0.9,        // หมุนหัวมองกล้องได้สูงสุด (rad)
};

const smooth = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export class GibbonDeformer {
  constructor(root, params = {}) {
    this.p = { ...GIBBON_DEFAULTS, ...params };
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), box = new THREE.Box3(), v = new THREE.Vector3();
    this.root = root; this.parts = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry = o.geometry.clone(); const g = o.geometry;
      for (const name of Object.keys(g.attributes)) {          // GLB จาก Meshy เก็บ attribute แบบ interleaved → แปลงเป็นแบบธรรมดา (ต้องใช้ setUsage / เขียนค่าตรงๆ)
        const at = g.attributes[name]; if (!at.isInterleavedBufferAttribute) continue;
        const k = at.itemSize, arr = new at.array.constructor(at.count * k);
        for (let i = 0; i < at.count; i++) { arr[i * k] = at.getX(i); if (k > 1) arr[i * k + 1] = at.getY(i); if (k > 2) arr[i * k + 2] = at.getZ(i); if (k > 3) arr[i * k + 3] = at.getW(i); }
        g.setAttribute(name, new THREE.BufferAttribute(arr, k, at.normalized));
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), n = g.attributes.position.count;
      const P = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m); P.set([v.x, v.y, v.z], i * 3); box.expandByPoint(v); }
      g.attributes.position.setUsage(THREE.DynamicDrawUsage);
      this.parts.push({ mesh: o, mInv: m.clone().invert(), P, n, wL: new Float32Array(n), wR: new Float32Array(n), wLeg: new Float32Array(n), wHead: new Float32Array(n) });
    });
    this.box = box; this.H = box.max.y - box.min.y; this.y0 = box.min.y;
    this.cx = (box.min.x + box.max.x) / 2; this.cz = (box.min.z + box.max.z) / 2;   // แกนกลางตัว (x) และระนาบหมุนของแขน/ขา/หัว (z)
    this._weights();
  }
  _weights() {
    const { H, y0, p } = this, sy = y0 + p.shoulderY * H;
    let lowest = Infinity;
    for (const pt of this.parts) {
      for (let i = 0; i < pt.n; i++) {
        const x = pt.P[i * 3] - this.cx, y = pt.P[i * 3 + 1], ny = (y - y0) / H;
        const edge = (p.armIn + p.armSlope * Math.max(0, p.shoulderY - ny)) * H;       // ขอบนอกของลำตัวที่ระดับนี้
        const below = smooth(p.shoulderY + 0.05, p.shoulderY - 0.02, ny);              // เหนือไหล่ = หัว/คอ ไม่นับเป็นแขน
        const arm = smooth(edge, edge + p.armBlend * H, Math.abs(x)) * below;
        pt.wL[i] = x < 0 ? arm : 0; pt.wR[i] = x >= 0 ? arm : 0;                       // +X ของโมเดลหันหน้า +Z = ซ้ายของตัว (ชื่อไม่สำคัญ: ใช้คู่สลับกัน)
        pt.wLeg[i] = smooth(p.hipY, p.hipY - p.legBlend, ny) * (1 - arm);
        pt.wHead[i] = smooth(p.neckY, p.neckY + p.neckBlend, ny) * (1 - arm);
        if (arm > 0.9 && y < lowest) lowest = y;
      }
    }
    this.sy = sy; this.L = p.armLen ? p.armLen * H : Math.max(0.2 * H, sy - lowest);   // ความยาวแขน (ไหล่→ปลายมือ)
  }
  // pose: { armL, armR (rad: 0 = ห้อยลง, +ไปข้างหน้า, π = ชี้ขึ้นเหนือหัว), leg (rad งอสะโพกไปข้างหน้า), headPitch, headYaw }
  apply(pose) {
    const { sy, p, H, y0, cx, cz } = this, hy = y0 + p.hipY * H, ny = y0 + p.neckY * H;
    const aL = -(pose.armL || 0), aR = -(pose.armR || 0), lg = -(pose.leg || 0), hp = -(pose.headPitch || 0), hw = pose.headYaw || 0;
    const cL = Math.cos(aL), sL = Math.sin(aL), cR = Math.cos(aR), sR = Math.sin(aR), cG = Math.cos(lg), sG = Math.sin(lg), cH = Math.cos(hp), sH = Math.sin(hp), cY = Math.cos(hw), sY = Math.sin(hw);
    const v = new THREE.Vector3();
    for (const pt of this.parts) {
      const a = pt.mesh.geometry.attributes.position.array;
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3; let x = pt.P[j] - cx, y = pt.P[j + 1], z = pt.P[j + 2] - cz;
        const wl = pt.wL[i], wr = pt.wR[i], wg = pt.wLeg[i], wh = pt.wHead[i];
        if (wh > 0 && (hp || hw)) {                          // หัว: ก้มเงยรอบแกนข้าง แล้วหันซ้ายขวารอบแกนตั้ง ที่คอ
          let dy = y - ny, dz = z;
          let y2 = dy * cH - dz * sH, z2 = dy * sH + dz * cH;
          let x2 = x * cY + z2 * sY; z2 = -x * sY + z2 * cY;
          x += (x2 - x) * wh; y += (y2 + ny - y) * wh; z += (z2 - z) * wh;
        }
        if (wg > 0 && lg) {                                  // ขา: หมุนรอบสะโพกพร้อมกันสองข้าง
          const dy = y - hy, y2 = dy * cG - z * sG, z2 = dy * sG + z * cG;
          y += (y2 + hy - y) * wg; z += (z2 - z) * wg;
        }
        if (wl > 0 || wr > 0) {                              // แขน: หมุนรอบแกน X ที่ไหล่ (ซ้าย/ขวามุมต่างกันได้)
          const w = wl + wr, ang = wl > 0 ? aL : aR, c = wl > 0 ? cL : cR, s = wl > 0 ? sL : sR;
          const dy = y - sy, y2 = dy * c - z * s, z2 = dy * s + z * c;
          y += (y2 + sy - y) * w; z += (z2 - z) * w; void ang;
        }
        v.set(x + cx, y, z + cz).applyMatrix4(pt.mInv); a[j] = v.x; a[j + 1] = v.y; a[j + 2] = v.z;
      }
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.computeVertexNormals(); pt.mesh.geometry.computeBoundingSphere();
    }
  }
}

// ---- จลนศาสตร์ห้อยโหน: พิกัดระนาบข้างลำตัว (u = ไปข้างหน้า, v = ขึ้น), G = จุดจับกิ่ง (ลูกตุ้มแขวนที่ G) ----
export class GibbonRig {
  constructor(model, opts = {}) {
    this.p = { ...GIBBON_DEFAULTS, ...(opts.params || {}) };
    this.d = new GibbonDeformer(model, opts.params);
    this.group = new THREE.Group();                // ตำแหน่ง = จุดจับกิ่งในโลก, หันหน้า (+Z) ตามทิศเดิน
    this.body = new THREE.Group(); this.group.add(this.body);   // หมุน/เลื่อนตามท่า (ลำตัวเอียง ไหล่อยู่ใต้จุดจับ)
    this.s = model.scale.x || 1;                                  // โมเดลถูกย่อ/ขยายให้ได้ความสูงจริง (เมตร) — จลนศาสตร์คิดเป็นเมตร
    model.position.set(-this.s * this.d.cx, -this.s * this.d.sy, -this.s * this.d.cz);   // จุดหมุนไหล่ของโมเดล = จุดกำเนิดของ body
    this.body.add(model); this.model = model;
    this.state = 'idle'; this.t = 0; this.time = 0; this.cycle = 0; this.phase = 0; this.support = 0;   // support: 0 = มือซ้ายจับ, 1 = มือขวา
    this.beta = 0; this.headYaw = 0; this.lookT = null; this.lookYawWorld = 0;
    this.L = this.d.L * this.s; this.stepLen = 2 * this.L * Math.sin(this.p.swing); this.u = 0;   // L = ความยาวแขน (เมตร)
    this.releaseT = 1; this.prevFree = Math.PI;
    this.onStep = null; this.thPrev = 0; this.blendT = 1;
  }
  // เริ่มเดินจาก u0 (เมตรตามแนวกิ่ง) ไป u1 แล้ว hang ที่จุดกลาง
  // เปลี่ยนสถานะแล้วค่อยๆ เฉลี่ยมุมลูกตุ้ม 0.5 วินาที (ไม่กระชากตอนสลับ เดิน↔ห้อย)
  startTravel() { this.state = 'travel'; this.t = 0; this.cycle = 0; this.phase = 0; this.support = 0; this.releaseT = 1; this.blendT = 0; }
  startHang() { this.state = 'hang'; this.t = 0; this.blendT = 0; }
  lookAtYaw(worldYaw) { this.lookYawWorld = worldYaw; }
  update(dt, u) {                                   // u = ตำแหน่งตามแนวกิ่งของ "จุดจับ" ที่ฉากเป็นคนกำหนดตอน hang (ตอน travel จะคำนวณเอง)
    const p = this.p; this.time += dt; this.t += dt;
    let th, thDot, free = Math.PI, sup = Math.PI;
    if (this.state === 'travel') {
      this.phase += dt / p.period;
      if (this.phase >= 1) { this.phase -= 1; this.cycle++; this.support ^= 1; this.releaseT = 0; this.u += this.stepLen; if (this.onStep) this.onStep(); }
      const s = this.phase;
      th = -p.swing * Math.cos(Math.PI * s); thDot = p.swing * Math.PI * Math.sin(Math.PI * s) / p.period;
    } else {                                          // hang: ลูกตุ้มแกว่งอยู่กับที่ สองมือจับกิ่ง
      th = p.hangSwing * Math.sin(this.time * 2 * Math.PI / p.hangPeriod); thDot = p.hangSwing * Math.cos(this.time * 2 * Math.PI / p.hangPeriod) * 2 * Math.PI / p.hangPeriod;
      if (u != null) this.u = u;
    }
    if (this.blendT < 1) { this.blendT = Math.min(1, this.blendT + dt / 0.5); th = this.thPrev + (th - this.thPrev) * smooth(0, 1, this.blendT); }
    this.thPrev = th;
    const L = this.L;
    // ลำตัวเอียงตามลูกตุ้มบางส่วน (กรองให้นุ่ม ตอนสลับมือไม่กระชาก) ส่วนที่เหลือเป็นมุมแขนเทียบลำตัว
    const target = p.lean * th + 0.08;
    this.beta += (target - this.beta) * Math.min(1, dt * 10);
    const beta = this.beta;
    sup = Math.PI + th - beta;                        // แขนข้างที่จับกิ่ง ชี้ขึ้นหากิ่ง
    if (this.state === 'travel') {                    // แขนอีกข้าง: เอื้อมไปจับจุดจับถัดไปที่อยู่ไกลออกไป stepLen ตามแนวกิ่ง
      const Su = L * Math.sin(th), Sv = -L * Math.cos(th);
      const wu = this.stepLen - Su, wv = -Sv;
      free = Math.atan2(wu, -wv) - beta;
      if (free < 0) free += 2 * Math.PI;
      free = clamp(free, 0.35, Math.PI + 0.35);
      this.releaseT = Math.min(1, this.releaseT + dt / (p.period * 0.35));
      const rel = smooth(0, 1, this.releaseT);        // มือที่เพิ่งปล่อยกิ่ง: คลายลงจากท่าตรงไปสู่วิถีเอื้อม
      free = this.prevFree + (free - this.prevFree) * rel; if (this.releaseT >= 1) this.prevFree = free; else this.prevFree = Math.PI;
    } else free = sup + 0.04 * Math.sin(this.time * 1.7);
    const armL = this.support === 0 ? sup : free, armR = this.support === 0 ? free : sup;
    const leg = p.legTuck - p.legTrail * th * 0.8 - 0.012 * thDot;
    const head = -p.headLevel * (beta - 0.08);
    this.headYaw += (clamp(this._yawToLook(), -p.lookMax, p.lookMax) - this.headYaw) * Math.min(1, dt * 4);
    this.d.apply({ armL, armR, leg, headPitch: head, headYaw: this.headYaw });
    // ไหล่อยู่ใต้จุดจับ L ตามลูกตุ้ม : S = L(sinθ, −cosθ) ; body หมุนรอบแกน X ด้วย −β (หน้า +Z เอียงไปหน้า)
    const Sy = -L * Math.cos(th), Sz = L * Math.sin(th);
    this.body.rotation.x = -beta;
    this.body.position.set(0, Sy, Sz);
    this.theta = th; this.freeAngle = free; this.supportAngle = sup;
  }
  _yawToLook() { return this.state === 'hang' ? this.lookYawWorld : 0; }
}
