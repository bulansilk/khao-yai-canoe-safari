// tiger.js — Khao Yai Canoe Safari
// ตัวขยับเสือโคร่ง (GLB ท่ายืนสี่ขา ไม่มีกระดูก): หมุนหัว (มองซ้าย/ขวา/มองกล้อง) + ก้ม/เงยหัว (ดมพื้น) + หางแกว่งเป็นคลื่น
// + หายใจ (ลำตัวขยายเล็กน้อย) ด้วยการดัด vertex บน CPU — เหมือน drink.js / takong.js  (เขียนโดย Claude — ไม่ใช่ไฟล์ของ BL)
// ไม่มี: หูกระดิก, อ้าปาก, ขาก้าว (ตอนเดินให้ฉากโยกตัวแทน)
//
//   const anim = new TigerAnimator(gltf.scene, params);
//   anim.pose.pitch = 30;  // + = หัวก้มลง   (องศา)
//   anim.pose.yaw = 40;    // + = หัวหันไปทาง +X ของโมเดล = ซ้ายของเสือ   (องศา)
//   anim.update(dt);
// พิกัดตามความยาวตัว t: 0 = ปลายหาง … 1 = ปลายจมูก ; y: 0 = เท้า … 1 = สูงสุด
import * as THREE from 'three';

export const TIGER_DEFAULTS = {
  flip: false,
  headStart: 0.66, headEnd: 0.92,   // คอเริ่มโค้งที่ t นี้ → หัวเคลื่อนเต็มที่ที่ t นี้ (ช่วงยาว = คอโค้งนุ่ม; 0.76–0.88 หักเป็นมุมแหลมตอนหันข้าง)
  neckY: 0.82,                      // ความสูงจุดหมุนคอ
  headMinY: 0.5,                    // จุดยอดต่ำกว่านี้ (ขาหน้า) ไม่ถูกดัดตามหัว
  tailRootT: 0.14, tailAmp: 0.09, tailFreq: 0.5, tailWave: 2.2,
  torsoFrom: 0.3, torsoTo: 0.6,     // ช่วงลำตัวที่หายใจ
  breath: 0.012, breathFreq: 0.35,
  speed: 1,
};

const smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const D2R = Math.PI / 180;
function rot(x, y, z, kx, ky, kz, th, out) {
  const c = Math.cos(th), s = Math.sin(th), d = (kx * x + ky * y + kz * z) * (1 - c);
  out[0] = x * c + (ky * z - kz * y) * s + kx * d;
  out[1] = y * c + (kz * x - kx * z) * s + ky * d;
  out[2] = z * c + (kx * y - ky * x) * s + kz * d;
}

export class TigerAnimator {
  constructor(root, params = {}) {
    this.root = root;
    this.p = { ...TIGER_DEFAULTS, ...params };
    this.pose = { pitch: 0, yaw: 0, tail: 0 };   // tail: ใช้ตอน manual (-1..1)
    this.mode = 'auto';                          // 'auto' หางแกว่ง+หายใจเอง | 'manual' (ตั้ง pose.tail เอง ใช้ทดสอบ)
    this.tailMul = 1;                            // คูณแอมพลิจูดหาง (ฉากเพิ่มตอนคำราม/โกรธ)
    this.shake = 0;                              // สั่นตัวเบาๆ (ตอนคำราม) 0..1
    this._time = 0; this._tailPhase = 0; this._o = new Float32Array(3);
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
      this.parts.push({ mesh: o, mInv, nmInv, P, N, n, wH: new Float32Array(n), wT: new Float32Array(n), wB: new Float32Array(n), idx: null, mats });
    });
    this.box = box; this.size = box.getSize(new THREE.Vector3());
    this.lenAxis = this.size.x >= this.size.z ? 0 : 2; this.latAxis = 2 - this.lenAxis;
    // หัวอยู่ปลายที่ "หน้าตัดสูงกว่าที่ระดับบน" — เสือ: หัวชูสูงกว่าสะโพกนิดหน่อย; ใช้ปลายที่ยอดสูงกว่า
    const lo = box.min.getComponent(this.lenAxis), L = this.size.getComponent(this.lenAxis);
    let topLo = -Infinity, topHi = -Infinity;
    for (const pt of this.parts) for (let i = 0; i < pt.n; i++) {
      const a = (pt.P[i * 3 + this.lenAxis] - lo) / L, y = pt.P[i * 3 + 1];
      if (a < 0.2 && y > topLo) topLo = y; if (a > 0.8 && y > topHi) topHi = y;
    }
    this.autoFlip = topLo > topHi;
  }

  setParams(params) {
    Object.assign(this.p, params);
    const p = this.p, b = this.box, la = this.lenAxis, lt = this.latAxis, L = this.size.getComponent(la), H = this.size.y;
    const headLow = this.autoFlip !== !!p.flip;
    const lo = b.min.getComponent(la), hi = b.max.getComponent(la);
    const tOf = (c) => (headLow ? (hi - c) / L : (c - lo) / L);
    const cOf = (t) => (headLow ? hi - t * L : lo + t * L);
    const latC = (b.min.getComponent(lt) + b.max.getComponent(lt)) / 2;
    const F = [0, 0, 0]; F[la] = headLow ? -1 : 1; this.F = F; this.U = [0, 1, 0];
    this.Lat = [0, 0, 0]; this.Lat[lt] = 1; this.latC = latC; this.L = L;
    this.kP = [this.U[1] * F[2] - this.U[2] * F[1], this.U[2] * F[0] - this.U[0] * F[2], this.U[0] * F[1] - this.U[1] * F[0]];  // +มุม = หัวก้มลง
    const piv = [0, 0, 0]; piv[la] = cOf(p.headStart); piv[1] = b.min.y + p.neckY * H; piv[lt] = latC; this.pivot = piv;
    this.yMid = b.min.y + 0.55 * H;
    for (const pt of this.parts) {
      const pa = pt.mesh.geometry.attributes.position.array, na = pt.mesh.geometry.attributes.normal.array, v = new THREE.Vector3(), list = [];
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3;
        v.set(pt.P[j], pt.P[j + 1], pt.P[j + 2]).applyMatrix4(pt.mInv); pa[j] = v.x; pa[j + 1] = v.y; pa[j + 2] = v.z;
        v.set(pt.N[j], pt.N[j + 1], pt.N[j + 2]).applyMatrix3(pt.nmInv).normalize(); na[j] = v.x; na[j + 1] = v.y; na[j + 2] = v.z;
        const t = tOf(pt.P[j + la]), y = (pt.P[j + 1] - b.min.y) / H;
        pt.wH[i] = smooth(p.headStart, p.headEnd, t) * smooth(p.headMinY - 0.06, p.headMinY + 0.06, y);
        pt.wT[i] = t < p.tailRootT ? (p.tailRootT - t) / p.tailRootT : 0;
        pt.wB[i] = smooth(p.torsoFrom, p.torsoFrom + 0.06, t) * (1 - smooth(p.torsoTo - 0.06, p.torsoTo, t)) * (pt.wH[i] > 0 ? 0 : 1);
        if (pt.wH[i] > 0 || pt.wT[i] > 0 || pt.wB[i] > 0) list.push(i);
      }
      pt.idx = Int32Array.from(list);
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.attributes.normal.needsUpdate = true;
    }
  }

  update(dt) {
    dt *= this.p.speed; this._time += dt;
    if (this.mode !== 'manual') {
      this._tailPhase += dt * this.p.tailFreq * Math.PI * 2;
      this.pose.tail = this.tailMul * Math.sin(this._tailPhase);
    }
    this._apply();
  }

  _apply() {
    const p = this.p, { kP, U, pivot: pv, Lat, L } = this, o = this._o, v = new THREE.Vector3();
    const manual = this.mode === 'manual', ph = this._tailPhase;
    const th = this.pose.pitch * D2R, ty = this.pose.yaw * D2R;
    const A = p.tailAmp * L * (manual ? this.pose.tail : this.tailMul);
    const breath = Math.sin(this._time * p.breathFreq * Math.PI * 2) * p.breath + (this.shake ? Math.sin(this._time * 38) * 0.006 * this.shake : 0);
    const latC = this.latC, yMid = this.yMid;
    for (const pt of this.parts) {
      const pos = pt.mesh.geometry.attributes.position.array, nor = pt.mesh.geometry.attributes.normal.array, idx = pt.idx;
      for (let n = 0; n < idx.length; n++) {
        const i = idx[n], j = i * 3, wh = pt.wH[i], wt = pt.wT[i], wb = pt.wB[i];
        let x = pt.P[j], y = pt.P[j + 1], z = pt.P[j + 2], nx = pt.N[j], ny = pt.N[j + 1], nz = pt.N[j + 2];
        if (wb > 0) {                                           // หายใจ: ลำตัวขยาย/ยุบรอบแกนกลาง
          y += (y - yMid) * breath * wb;
          x += (x - latC) * Lat[0] * breath * wb; z += (z - latC) * Lat[2] * breath * wb;
        }
        if (wh > 0) {                                           // หัว: ก้ม/เงย แล้วหมุนซ้าย-ขวา รอบจุดคอ
          rot(x - pv[0], y - pv[1], z - pv[2], kP[0], kP[1], kP[2], th * wh, o); rot(o[0], o[1], o[2], U[0], U[1], U[2], ty * wh, o);
          x = o[0] + pv[0]; y = o[1] + pv[1]; z = o[2] + pv[2];
          rot(nx, ny, nz, kP[0], kP[1], kP[2], th * wh, o); rot(o[0], o[1], o[2], U[0], U[1], U[2], ty * wh, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        if (wt > 0) {                                           // หาง: แกว่งข้างเป็นคลื่น
          const d = A * Math.pow(wt, 1.4) * (manual ? 1 : Math.sin(ph - p.tailWave * wt));
          x += Lat[0] * d; z += Lat[2] * d;
        }
        v.set(x, y, z).applyMatrix4(pt.mInv); pos[j] = v.x; pos[j + 1] = v.y; pos[j + 2] = v.z;
        v.set(nx, ny, nz).applyMatrix3(pt.nmInv).normalize(); nor[j] = v.x; nor[j + 1] = v.y; nor[j + 2] = v.z;
      }
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.attributes.normal.needsUpdate = true;
      pt.mesh.geometry.computeBoundingSphere();
    }
  }
  exportParams() { const out = {}; for (const k of Object.keys(TIGER_DEFAULTS)) out[k] = typeof this.p[k] === 'number' ? Math.round(this.p[k] * 1000) / 1000 : this.p[k]; return out; }
}
