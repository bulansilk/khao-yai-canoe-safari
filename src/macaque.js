// macaque.js — Khao Yai Canoe Safari
// ตัวขยับ "แม่ลิงหาเหาให้ลูก" (macaque_grooming_*.glb: แม่+ลูกอยู่ในตาข่ายชิ้นเดียว ไม่มีกระดูก) ด้วยการดัด vertex บน CPU
// (เขียนโดย Claude — ไม่ใช่ไฟล์ของ BL)
//   แขนแม่ (ช่วงมือบนหัวลูก): ขยับแหวกขนเป็นจังหวะเล็กๆ ซ้าย-ขวา สลับข้างกัน + บางครั้งยกมือข้างหนึ่งขึ้นมาที่ปาก (หยิบเหากิน)
//   หัวแม่: ก้ม-เงยเล็กน้อยตามจังหวะ (+ก้มรับมือตอนกินเหา)   ลูกลิง: ตัวกระเพื่อมตามลมหายใจช้าๆ
//
// ตาข่ายชิ้นเดียว → แยก แม่/ลูก ด้วย "ระยะทางตามผิว" (Dijkstra หลายจุดตั้งต้น) แทนการใช้กล่องพื้นที่
// เพราะมือแม่แตะหัวลูก: ถ้าใช้กล่อง ตอนมือยกขึ้นหนังหัวลูกจะถูกดึงตาม (เป็นรูปเต็นท์)
// พิกัดทั้งหมดอยู่ในพิกัดดิบของไฟล์ GLB (กึ่งกลางที่ 0,0,0 ; +Z = ด้านหน้า ; +Y = ขึ้น)
import * as THREE from 'three';

export const MACAQUE_DEFAULTS = {
  // จุดตั้งต้นแบ่ง แม่/ลูก (จุดบนตัวแต่ละตัว รวมมือแม่ — เพื่อให้ฝ่ามือเป็นของแม่ ไม่ใช่ของลูกที่ถูกแตะ)
  momSeeds: [[0, -0.5, -0.35]], babySeeds: [[0, -0.7, 0.45]],
  // แขน: ไหล่ S → ข้อศอก E → มือ H (ข้าง +x; ข้าง -x สะท้อนแกน x), ปาก M ; armRad = รัศมีแขน ; sA/sB = ช่วงตามเส้นแขน (0 = ไหล่, 1 = มือ) ที่น้ำหนักค่อยๆ เพิ่มจาก 0 → 1
  // (แขนจริงงอ: ข้อศอกต่ำกว่ามือ — ถ้าใช้เส้นตรงไหล่→มือ แคปซูลจะไม่ครอบแขนท่อนล่าง)
  shoulder: [0.38, -0.07, -0.22], elbow: [0.4, -0.4, -0.1], hand: [0.22, -0.13, 0.33], mouth: [0, 0.07, 0.3], armRad: 0.13, sA: 0.25, sB: 0.6,
  handSeeds: [],              // จุดตั้งต้น 'เป็นของแม่' เพิ่ม (ข้าง +x ข้าง -x สะท้อนอัตโนมัติ) เช่น ปลายนิ้ว/ฝ่ามือ — ใส่ให้อยู่เหนือผิวหัวลูกเล็กน้อย
  handSeedUp: 0.05,           // จุดตั้งต้น 'ฝ่ามือเป็นของแม่' ยกขึ้นจากกึ่งกลางมือเท่านี้ (กึ่งกลางมืออยู่ใกล้ผิวหัวลูกกว่าผิวมือ จะจับผิดเป็นของลูก)
  reach: 0.5,                 // ยกมือไปทางปากกี่ส่วนของมุม (ยกสูงรอยต่อแม่-ลูกที่หลอมกันจะถูกดึงยืดเป็นแผ่น → ยกพอประมาณ แล้วให้แม่ก้มหน้ามารับมือ)
  eatBow: 12, eatTurn: 8,     // ตอนกินเหา: ก้มหัว (องศา) + หันหน้าไปทางมือที่ยก (องศา)
  groomAmp: 5, groomRate: 2.0, // องศาที่มือแหวกขนซ้าย-ขวา (หมุนรอบไหล่) / ครั้งต่อวินาที
  eatEvery: [6, 11],          // กินเหาทุกกี่วินาที (สุ่ม)
  // หัวแม่
  neck: [0, -0.02, -0.15], neckY: -0.02, headMaxX: 0.8, nodAmp: 2.6, nodRate: 0.3,
  // ลูก
  breathOrigin: [0, -0.95, 0.45], breath: 0.012, breathRate: 0.32,
  speed: 1,
};

const smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const rnd = (a, b) => a + Math.random() * (b - a);
const D2R = Math.PI / 180;
function rot(x, y, z, kx, ky, kz, th, out) {
  const c = Math.cos(th), s = Math.sin(th), d = (kx * x + ky * y + kz * z) * (1 - c);
  out[0] = x * c + (ky * z - kz * y) * s + kx * d; out[1] = y * c + (kz * x - kx * z) * s + ky * d; out[2] = z * c + (kx * y - ky * x) * s + kz * d;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ระยะทางตามผิวจากจุดตั้งต้น 2 กลุ่ม → ป้ายกำกับ 1 = แม่ / 2 = ลูก (จุดยอดที่ตำแหน่งเดียวกันถูกเชื่อมเป็นจุดเดียว)
function labelByGeodesic(P, index, n, momPts, babyPts) {
  const key = (i) => Math.round(P[i * 3] * 1e4) + ',' + Math.round(P[i * 3 + 1] * 1e4) + ',' + Math.round(P[i * 3 + 2] * 1e4);
  const idOf = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = key(i); if (!idOf.has(k)) idOf.set(k, idOf.size); rep[i] = idOf.get(k); }
  const m = idOf.size, pos = new Float32Array(m * 3);
  for (let i = 0; i < n; i++) { const r = rep[i]; pos[r * 3] = P[i * 3]; pos[r * 3 + 1] = P[i * 3 + 1]; pos[r * 3 + 2] = P[i * 3 + 2]; }
  const adj = Array.from({ length: m }, () => []);
  const add = (a, b) => { if (a === b) return; const w = Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]); adj[a].push([b, w]); adj[b].push([a, w]); };
  for (let t = 0; t < index.length; t += 3) { const a = rep[index[t]], b = rep[index[t + 1]], c = rep[index[t + 2]]; add(a, b); add(b, c); add(c, a); }
  const near = (p) => { let best = 0, bd = Infinity; for (let r = 0; r < m; r++) { const d = (pos[r * 3] - p[0]) ** 2 + (pos[r * 3 + 1] - p[1]) ** 2 + (pos[r * 3 + 2] - p[2]) ** 2; if (d < bd) { bd = d; best = r; } } return best; };
  const dist = new Float32Array(m).fill(Infinity), lab = new Uint8Array(m);
  const heap = []; const push = (d, v) => { heap.push([d, v]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = i * 2 + 1, r = l + 1, s = i; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
  momPts.forEach((p) => { const s = near(p); dist[s] = 0; lab[s] = 1; push(0, s); });
  babyPts.forEach((p) => { const s = near(p); dist[s] = 0; lab[s] = 2; push(0, s); });
  while (heap.length) { const [d, v] = pop(); if (d > dist[v]) continue; for (const [u, w] of adj[v]) { if (d + w < dist[u]) { dist[u] = d + w; lab[u] = lab[v]; push(dist[u], u); } } }
  const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = lab[rep[i]];
  return out;
}

export class MacaqueFamily {
  constructor(root, params = {}) {
    this.root = root; this.p = { ...MACAQUE_DEFAULTS, ...params };
    this.mode = 'auto';                                              // 'auto' | 'manual' (ตั้ง this.pose เอง ใช้ทดสอบ)
    this.pose = { eatR: 0, eatL: 0, groomR: 0, groomL: 0, nod: 0, turn: 0, breath: 0 };   // nod = ก้มหัว(+) turn = หันหัวไปทาง +x(+) (องศา)
    this._time = 0; this._eat = { next: rnd(3, 5), t: 0, dur: 0, side: 1 }; this._o = new Float32Array(3);
    this._collect(); this.setParams({});
  }

  _collect() {
    const root = this.root; root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert(), v = new THREE.Vector3();
    this.parts = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      o.geometry = o.geometry.clone(); const g = o.geometry; if (!g.attributes.normal) g.computeVertexNormals();
      const m = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld), mInv = m.clone().invert();
      const nm = new THREE.Matrix3().getNormalMatrix(m), nmInv = new THREE.Matrix3().getNormalMatrix(mInv);
      const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m); P.set([v.x, v.y, v.z], i * 3);
        v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], i * 3);
      }
      const index = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i);
      const mats = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : [o.material.clone()];
      o.material = mats.length > 1 ? mats : mats[0];
      pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
      this.parts.push({ mesh: o, mInv, nmInv, P, N, n, index, mats, lab: null, wArm: new Float32Array(n), side: new Int8Array(n), wHead: new Float32Array(n), wBaby: new Float32Array(n), idx: null });
    });
  }

  setParams(params) {
    Object.assign(this.p, params);
    const p = this.p, S0 = p.shoulder, H0 = p.hand, M = p.mouth;
    // แขนสองข้าง: ข้าง +x ตามค่า, ข้าง -x สะท้อนแกน x ; ทิศแกนยกมือ = จาก (ไหล่→มือ) ไป (ไหล่→ปาก)
    this.arms = [1, -1].map((sd) => {
      const E0 = p.elbow, S = [S0[0] * sd, S0[1], S0[2]], E = [E0[0] * sd, E0[1], E0[2]], H = [H0[0] * sd, H0[1], H0[2]], SH = sub(H, S), SM = sub(M, S);
      const ax = unit(cross(SH, SM)), ang = Math.acos(Math.min(1, Math.max(-1, dot(unit(SH), unit(SM))))) * p.reach;   // ยกมือ: หมุนรอบไหล่จากทิศ ไหล่→มือ ไปทิศ ไหล่→ปาก
      return { sd, S, E, H, L1: len(sub(E, S)), L2: len(sub(H, E)), ax, liftAng: ang };
    });
    const hands = this.arms.map((a) => [a.H[0], a.H[1] + p.handSeedUp, a.H[2]]);
    for (const a of this.arms) for (const hs of p.handSeeds) hands.push([hs[0] * a.sd, hs[1], hs[2]]);
    for (const pt of this.parts) {
      pt.lab = labelByGeodesic(pt.P, pt.index, pt.n, [...p.momSeeds, ...hands], p.babySeeds);
      const list = [];
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3, x = pt.P[j], y = pt.P[j + 1], z = pt.P[j + 2], mom = pt.lab[i] === 1, baby = pt.lab[i] === 2;
        // แขน: แคปซูลไหล่→มือ (ข้างที่ใกล้กว่า) × เป็นของแม่
        let best = 0, bs = 0;
        for (let a = 0; a < 2; a++) {
          const A = this.arms[a], tot = A.L1 + A.L2;
          const seg = (P0, P1, L) => { const e = sub(P1, P0), r = [x - P0[0], y - P0[1], z - P0[2]], t = Math.min(1, Math.max(0, dot(r, e) / (L * L))); return [len([r[0] - e[0] * t, r[1] - e[1] * t, r[2] - e[2] * t]), t]; };
          const [d1, t1] = seg(A.S, A.E, A.L1), [d2, t2] = seg(A.E, A.H, A.L2);
          const d = Math.min(d1, d2), s = d1 <= d2 ? (t1 * A.L1) / tot : (A.L1 + t2 * A.L2) / tot;   // s: 0 ที่ไหล่ → 1 ที่มือ
          const w = (1 - smooth(p.armRad, p.armRad * 1.5, d)) * smooth(p.sA, p.sB, s);
          if (w > best) { best = w; bs = A.sd; }
        }
        pt.wArm[i] = mom ? best : 0; pt.side[i] = bs;
        pt.wHead[i] = mom ? smooth(p.neckY - 0.06, p.neckY + 0.1, y) * (1 - smooth(p.headMaxX * 0.8, p.headMaxX, Math.abs(x))) * (1 - pt.wArm[i]) : 0;
        pt.wBaby[i] = baby ? 1 : 0;
        if (pt.wArm[i] > 0 || pt.wHead[i] > 0 || pt.wBaby[i] > 0) list.push(i);
      }
      pt.idx = Int32Array.from(list);
      // คืนตำแหน่งตั้งต้นก่อน (เปลี่ยน params กลางคันแล้วจุดที่เคยขยับต้องไม่ค้าง)
      const pa = pt.mesh.geometry.attributes.position.array, na = pt.mesh.geometry.attributes.normal.array, vv = new THREE.Vector3();
      for (let i = 0; i < pt.n; i++) { const j = i * 3; vv.set(pt.P[j], pt.P[j + 1], pt.P[j + 2]).applyMatrix4(pt.mInv); pa[j] = vv.x; pa[j + 1] = vv.y; pa[j + 2] = vv.z; vv.set(pt.N[j], pt.N[j + 1], pt.N[j + 2]).applyMatrix3(pt.nmInv).normalize(); na[j] = vv.x; na[j + 1] = vv.y; na[j + 2] = vv.z; }
    }
  }

  // สี debug: แม่ = แดง, ลูก = น้ำเงิน ; mode 'weights': แขน = เหลือง, หัวแม่ = เขียว, ลูก = ฟ้า
  debugColor(mode = 'labels') {
    for (const pt of this.parts) {
      let col = pt.mesh.geometry.attributes.color; if (!col) { col = new THREE.BufferAttribute(new Float32Array(pt.n * 3).fill(1), 3); pt.mesh.geometry.setAttribute('color', col); }
      const a = col.array;
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3; let c = [0.9, 0.9, 0.9];
        if (mode === 'labels') c = pt.lab[i] === 1 ? [1, 0.25, 0.25] : pt.lab[i] === 2 ? [0.25, 0.4, 1] : c;
        else { const wa = pt.wArm[i], wh = pt.wHead[i], wb = pt.wBaby[i]; if (wa > 0.01) c = [1, 1 - 0.1 * wa, 1 - wa]; if (wh > 0.01) c = [1 - wh * 0.8, 1, 1 - wh * 0.8]; if (wb > 0.01) c = [0.5, 0.9, 1]; }
        a[j] = c[0]; a[j + 1] = c[1]; a[j + 2] = c[2];
      }
      col.needsUpdate = true; for (const m of pt.mats) { m.map = null; m.color.set(0xffffff); m.vertexColors = true; m.needsUpdate = true; }
    }
  }

  // ---- พฤติกรรมอัตโนมัติ ----
  _auto(dt) {
    const p = this.p, t = this._time, e = this._eat, pose = this.pose;
    // กินเหา: รอสุ่ม → ยกมือข้างหนึ่งขึ้นปาก (0.7 วิ) → ค้างเคี้ยว (0.9 วิ) → ลดมือ (0.8 วิ)
    e.t += dt;
    if (e.dur === 0 && e.t >= e.next) { e.t = 0; e.dur = 2.4; e.side = Math.random() < 0.5 ? 1 : -1; }
    let lift = 0, chew = 0;
    if (e.dur > 0) {
      const k = e.t / e.dur;
      if (k >= 1) { e.dur = 0; e.t = 0; e.next = rnd(...p.eatEvery); }
      else { lift = k < 0.29 ? ease(k / 0.29) : k < 0.67 ? 1 : 1 - ease((k - 0.67) / 0.33); chew = k > 0.25 && k < 0.7 ? Math.sin(t * 2 * Math.PI * 3.2) : 0; }
    }
    pose.eatR = e.side > 0 ? lift : 0; pose.eatL = e.side < 0 ? lift : 0;
    // แหวกขน: สลับข้างกัน ความแรงไหลเข้า-ออก ; ข้างที่กำลังยกมือขึ้นปากหยุดแหวก
    const env = 0.65 + 0.35 * Math.sin(t * 0.7), w = 2 * Math.PI * p.groomRate;
    pose.groomR = p.groomAmp * env * Math.sin(t * w) * (1 - pose.eatR);
    pose.groomL = p.groomAmp * env * Math.sin(t * w + Math.PI * 0.9) * (1 - pose.eatL);
    pose.nod = p.nodAmp * (Math.sin(t * 2 * Math.PI * p.nodRate) + 0.4 * Math.sin(t * 2 * Math.PI * p.nodRate * 3.1)) + lift * p.eatBow + chew * 1.6 * lift;
    pose.turn = e.side * lift * p.eatTurn;                              // หันหน้าไปทางมือที่ยก
    pose.breath = Math.sin(t * 2 * Math.PI * p.breathRate);
  }

  update(dt) {
    dt *= this.p.speed; this._time += dt;
    if (this.mode !== 'manual') this._auto(dt);
    this._apply();
  }

  _apply() {
    const p = this.p, o = this._o, pose = this.pose, v = new THREE.Vector3();
    const nodR = pose.nod * D2R, turnR = pose.turn * D2R, B0 = p.breathOrigin, bk = pose.breath * p.breath;
    const neck = p.neck, up = [0, 1, 0];
    // มุมต่อแขน: groom (หมุนรอบแกนตั้งผ่านไหล่) + lift (หมุนรอบแกนไหล่→ปากผ่านไหล่)
    const armPose = this.arms.map((A) => ({ lift: (A.sd > 0 ? pose.eatR : pose.eatL) * A.liftAng, groom: (A.sd > 0 ? pose.groomR : pose.groomL) * D2R }));
    for (const pt of this.parts) {
      const pos = pt.mesh.geometry.attributes.position.array, nor = pt.mesh.geometry.attributes.normal.array, idx = pt.idx;
      for (let n = 0; n < idx.length; n++) {
        const i = idx[n], j = i * 3; let x = pt.P[j], y = pt.P[j + 1], z = pt.P[j + 2], nx = pt.N[j], ny = pt.N[j + 1], nz = pt.N[j + 2];
        const wb = pt.wBaby[i], wh = pt.wHead[i], wa = pt.wArm[i];
        if (wb > 0) {                                                // ลูก: ตัวขยาย/ยุบรอบจุดนั่ง (เท้านิ่ง ตัว-หัวขยับขึ้นลงเล็กน้อย)
          x = B0[0] + (x - B0[0]) * (1 + bk * 0.5); y = B0[1] + (y - B0[1]) * (1 + bk); z = B0[2] + (z - B0[2]) * (1 + bk * 0.5);
        }
        if (wh > 0) {                                                // หัวแม่: ก้ม/เงยรอบคอ (หมุนรอบแกน x)
          rot(x - neck[0], y - neck[1], z - neck[2], 1, 0, 0, nodR * wh, o); x = o[0] + neck[0]; y = o[1] + neck[1]; z = o[2] + neck[2];
          rot(x - neck[0], y - neck[1], z - neck[2], 0, 1, 0, turnR * wh, o); x = o[0] + neck[0]; y = o[1] + neck[1]; z = o[2] + neck[2];
          rot(nx, ny, nz, 1, 0, 0, nodR * wh, o); rot(o[0], o[1], o[2], 0, 1, 0, turnR * wh, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        if (wa > 0) {                                                // แขนแม่
          const A = this.arms[pt.side[i] > 0 ? 0 : 1], ap = armPose[pt.side[i] > 0 ? 0 : 1], S = A.S;
          if (ap.lift) { rot(x - S[0], y - S[1], z - S[2], A.ax[0], A.ax[1], A.ax[2], ap.lift * wa, o); x = o[0] + S[0]; y = o[1] + S[1]; z = o[2] + S[2]; rot(nx, ny, nz, A.ax[0], A.ax[1], A.ax[2], ap.lift * wa, o); nx = o[0]; ny = o[1]; nz = o[2]; }
          if (ap.groom) { rot(x - S[0], y - S[1], z - S[2], up[0], up[1], up[2], ap.groom * wa, o); x = o[0] + S[0]; y = o[1] + S[1]; z = o[2] + S[2]; rot(nx, ny, nz, up[0], up[1], up[2], ap.groom * wa, o); nx = o[0]; ny = o[1]; nz = o[2]; }
        }
        v.set(x, y, z).applyMatrix4(pt.mInv); pos[j] = v.x; pos[j + 1] = v.y; pos[j + 2] = v.z;
        v.set(nx, ny, nz).applyMatrix3(pt.nmInv).normalize(); nor[j] = v.x; nor[j + 1] = v.y; nor[j + 2] = v.z;
      }
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.attributes.normal.needsUpdate = true; pt.mesh.geometry.computeBoundingSphere();
    }
  }
}
