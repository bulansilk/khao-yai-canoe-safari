// takong.js — Khao Yai Canoe Safari
// ตัวขยับตะกอง (Chinese water dragon) สำหรับ GLB ที่ไม่มีกระดูก: ผงกหัว (head bob) + หางกระดิกเป็นคลื่น
// ด้วยการดัด vertex บน CPU เหมือน drink.js / elephant.js  (เขียนโดย Claude — ไม่ใช่ไฟล์ของ BL)
//
//   const anim = new TakongAnimator(gltf.scene, params);
//   anim.mode = 'bask';   // 'bask' นิ่งผึ่งแดด | 'flee' ตกใจ (หัวเงย หางสะบัด) | 'manual' (ตั้ง anim.pose เอง ใช้ทดสอบ)
//   anim.update(dt);
//
// พิกัดตามความยาวตัว t: 0 = ปลายหาง … 1 = ปลายจมูก   y: 0 = ต่ำสุด (เท้า) … 1 = สูงสุด
import * as THREE from 'three';

export const TAKONG_DEFAULTS = {
  flip: false,                 // true = หัวอยู่อีกด้านของแกนยาว (ปกติเดาอัตโนมัติจากความสูงปลายทั้งสองข้าง)
  headStart: 0.78, headEnd: 0.90, // คอเริ่มโค้งที่ t นี้ → หัวเคลื่อนเต็มที่ที่ t นี้
  neckY: 0.55,                 // ความสูงจุดหมุนคอ
  headMinY: 0.30,              // จุดยอดที่ต่ำกว่านี้ (ขาหน้า) ไม่ถูกดัดตามหัว
  tailRootT: 0.45,             // ส่วนที่ t ต่ำกว่านี้ถือเป็นหาง
  tailAmp: 0.05,               // แอมพลิจูดหางสะบัด (สัดส่วนความยาวตัว)
  tailFreq: 0.6,               // รอบ/วินาที
  tailWave: 2.6,               // ความยาวคลื่นบนหาง (เรเดียนตามความยาวหาง)
  bobPitch: 11,                // องศาที่หัวเงยขึ้นตอนผงก
  bobFreq: 1.7,                // ผงกกี่ครั้ง/วินาที
  restPitch: 3,                // เงยหัวนิดๆ ตอนนิ่ง (ดูตื่นตัว)
  speed: 1,
};

const smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const D2R = Math.PI / 180;
function rot(x, y, z, kx, ky, kz, th, out) {
  const c = Math.cos(th), s = Math.sin(th), d = (kx * x + ky * y + kz * z) * (1 - c);
  out[0] = x * c + (ky * z - kz * y) * s + kx * d;
  out[1] = y * c + (kz * x - kx * z) * s + ky * d;
  out[2] = z * c + (kx * y - ky * x) * s + kz * d;
}

export class TakongAnimator {
  constructor(root, params = {}) {
    this.root = root;
    this.p = { ...TAKONG_DEFAULTS, ...params };
    this.mode = 'bask';
    this.pose = { pitch: 0, tail: 0 };   // manual: pitch = องศาที่หัวเงย, tail = -1..1 (ตำแหน่งสะบัดของปลายหาง)
    this._time = 0; this._bob = { next: rnd(1.2, 2.5), t: 0, dur: 0 }; this._flee = 0;
    this._o = new Float32Array(3);
    this._collect();
    this.setParams({});
  }

  _collect() {
    const root = this.root; root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert();
    const box = new THREE.Box3(), v = new THREE.Vector3();
    this.parts = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      o.geometry = o.geometry.clone(); const g = o.geometry;
      if (!g.attributes.normal) g.computeVertexNormals();
      const m = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld), mInv = m.clone().invert();
      const nm = new THREE.Matrix3().getNormalMatrix(m), nmInv = new THREE.Matrix3().getNormalMatrix(mInv);
      const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m); P.set([v.x, v.y, v.z], i * 3); box.expandByPoint(v);
        v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], i * 3);
      }
      const mats = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : [o.material.clone()];
      o.material = mats.length > 1 ? mats : mats[0];
      pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
      this.parts.push({ mesh: o, mInv, nmInv, P, N, n, T: new Float32Array(n), wH: new Float32Array(n), wT: new Float32Array(n), idx: null });
    });
    this.box = box; this.size = box.getSize(new THREE.Vector3());
    this.lenAxis = this.size.x >= this.size.z ? 0 : 2; this.latAxis = this.lenAxis === 0 ? 2 : 0;
    // หัวอยู่ปลายที่สูงกว่า (หัวชูขึ้น / หางแบนราบ)
    const lo = box.min.getComponent(this.lenAxis), L = this.size.getComponent(this.lenAxis);
    let topLo = -Infinity, topHi = -Infinity;
    for (const pt of this.parts) for (let i = 0; i < pt.n; i++) {
      const a = (pt.P[i * 3 + this.lenAxis] - lo) / L, y = pt.P[i * 3 + 1];
      if (a < 0.15 && y > topLo) topLo = y; if (a > 0.85 && y > topHi) topHi = y;
    }
    this.autoFlip = topLo > topHi;
  }

  setParams(params) {
    Object.assign(this.p, params);
    const p = this.p, b = this.box, la = this.lenAxis, lt = this.latAxis, L = this.size.getComponent(la), H = this.size.y;
    const headLow = this.autoFlip !== !!p.flip;           // true → หัวอยู่ด้านค่าน้อยของแกน
    const lo = b.min.getComponent(la), hi = b.max.getComponent(la);
    const tOf = (c) => (headLow ? (hi - c) / L : (c - lo) / L);
    const cOf = (t) => (headLow ? hi - t * L : lo + t * L);
    const latC = (b.min.getComponent(lt) + b.max.getComponent(lt)) / 2;
    const F = [0, 0, 0]; F[la] = headLow ? -1 : 1; this.F = F; this.U = [0, 1, 0];
    this.Lat = [0, 0, 0]; this.Lat[lt] = 1;
    // แกนหมุนก้ม/เงย: +มุม = หัวก้มลง
    this.kP = [this.U[1] * F[2] - this.U[2] * F[1], this.U[2] * F[0] - this.U[0] * F[2], this.U[0] * F[1] - this.U[1] * F[0]];
    const piv = [0, 0, 0]; piv[la] = cOf(p.headStart); piv[1] = b.min.y + p.neckY * H; piv[lt] = latC; this.pivot = piv;
    this.L = L;
    for (const pt of this.parts) {
      // คืนตำแหน่งเดิมก่อน (กรณีเปลี่ยน params กลางคัน จุดที่เคยขยับต้องไม่ค้าง)
      const pa = pt.mesh.geometry.attributes.position.array, na = pt.mesh.geometry.attributes.normal.array, v = new THREE.Vector3(), list = [];
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3;
        v.set(pt.P[j], pt.P[j + 1], pt.P[j + 2]).applyMatrix4(pt.mInv); pa[j] = v.x; pa[j + 1] = v.y; pa[j + 2] = v.z;
        v.set(pt.N[j], pt.N[j + 1], pt.N[j + 2]).applyMatrix3(pt.nmInv).normalize(); na[j] = v.x; na[j + 1] = v.y; na[j + 2] = v.z;
        const t = tOf(pt.P[j + la]), y = (pt.P[j + 1] - b.min.y) / H;
        pt.T[i] = t;
        pt.wH[i] = smooth(p.headStart, p.headEnd, t) * smooth(p.headMinY - 0.08, p.headMinY + 0.08, y);
        pt.wT[i] = t < p.tailRootT ? Math.pow((p.tailRootT - t) / p.tailRootT, 1.0) : 0;
        if (pt.wH[i] > 0 || pt.wT[i] > 0) list.push(i);
      }
      pt.idx = Int32Array.from(list);                     // ดัดเฉพาะจุดที่มีน้ำหนัก (ประหยัด CPU)
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.attributes.normal.needsUpdate = true;
    }
  }

  // ---- พฤติกรรมอัตโนมัติ ----
  _auto(dt) {
    const p = this.p, t = this._time, bob = this._bob;
    const flee = this.mode === 'flee';
    this._flee = lerp(this._flee, flee ? 1 : 0, Math.min(1, dt * 6));
    // ผงกหัว: รอสุ่ม → ผงก 2–4 ครั้ง (เงยขึ้นแล้วลงตามจังหวะ) → นิ่ง
    bob.t += dt;
    if (bob.dur === 0 && bob.t >= bob.next) { bob.t = 0; bob.dur = Math.round(rnd(2, 4)) / p.bobFreq; }
    let up = 0;
    if (bob.dur > 0) {
      const k = bob.t / bob.dur;
      if (k >= 1) { bob.dur = 0; bob.t = 0; bob.next = rnd(2.2, 4.5); }
      else up = p.bobPitch * (0.5 - 0.5 * Math.cos(bob.t * p.bobFreq * Math.PI * 2)) * Math.sin(Math.PI * k);
    }
    const breathe = 0.6 * Math.sin(t * 1.7);                   // หายใจ
    this.pose.pitch = lerp(p.restPitch + up + breathe, 24, this._flee);   // ตกใจ → หัวเงยสูง
    const f = lerp(p.tailFreq, p.tailFreq * 4.5, this._flee), a = lerp(1, 2.4, this._flee);
    this._tailPhase = (this._tailPhase || 0) + dt * f * Math.PI * 2;
    this._tailMul = a; this.pose.tail = a * Math.sin(this._tailPhase);
  }

  update(dt) {
    dt *= this.p.speed; this._time += dt;
    if (this.mode !== 'manual') this._auto(dt);
    this._apply();
  }

  _apply() {
    const p = this.p, { kP, pivot: pv, Lat, L } = this, o = this._o, v = new THREE.Vector3();
    const th = -this.pose.pitch * D2R;                           // + = หัวเงย
    const manual = this.mode === 'manual', ph = this._tailPhase || 0;
    const A = p.tailAmp * L * (manual ? this.pose.tail : (this._tailMul || 1));   // manual: ดัดค้างตาม pose.tail (-1..1)
    for (const pt of this.parts) {
      const pos = pt.mesh.geometry.attributes.position.array, nor = pt.mesh.geometry.attributes.normal.array, idx = pt.idx;
      for (let n = 0; n < idx.length; n++) {
        const i = idx[n], j = i * 3, wh = pt.wH[i], wt = pt.wT[i];
        let x = pt.P[j], y = pt.P[j + 1], z = pt.P[j + 2], nx = pt.N[j], ny = pt.N[j + 1], nz = pt.N[j + 2];
        if (wh > 0) {
          rot(x - pv[0], y - pv[1], z - pv[2], kP[0], kP[1], kP[2], th * wh, o);
          x = o[0] + pv[0]; y = o[1] + pv[1]; z = o[2] + pv[2];
          rot(nx, ny, nz, kP[0], kP[1], kP[2], th * wh, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        if (wt > 0) {                                            // หาง: ขยับข้างเป็นคลื่น ยิ่งใกล้ปลายยิ่งแกว่งมาก
          const d = A * Math.pow(wt, 1.5) * (manual ? 1 : Math.sin(ph - p.tailWave * wt));
          x += Lat[0] * d; z += Lat[2] * d;
        }
        v.set(x, y, z).applyMatrix4(pt.mInv); pos[j] = v.x; pos[j + 1] = v.y; pos[j + 2] = v.z;
        v.set(nx, ny, nz).applyMatrix3(pt.nmInv).normalize(); nor[j] = v.x; nor[j + 1] = v.y; nor[j + 2] = v.z;
      }
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.attributes.normal.needsUpdate = true;
      pt.mesh.geometry.computeBoundingSphere();
    }
  }

  exportParams() { const out = {}; for (const k of Object.keys(TAKONG_DEFAULTS)) out[k] = typeof this.p[k] === 'number' ? Math.round(this.p[k] * 1000) / 1000 : this.p[k]; return out; }
}
