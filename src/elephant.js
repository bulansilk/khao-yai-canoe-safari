// elephant.js — Khao Yai Canoe Safari
// Procedural elephant animation for rig-less GLB models (Meshy exports).
// Trunk bend/curl (virtual bend deformer), ear flap, head nod/turn, tail swish.
// Two behaviour loops: 'banana' (pull wild banana leaves and eat) and 'water'
// (suck water, lift trunk, spray). Works with elephant_real.glb / elephant_cute.glb.
//
//   import { ElephantAnimator } from './anim/elephant.js';
//   const ele = new ElephantAnimator(gltf.scene, ELEPHANT_REAL_PARAMS);
//   ele.mode = 'water';                 // 'banana' | 'water' | 'manual'
//   ele.onSpray = (tipPos, dir) => ...  // called every frame while spraying
//   ele.onDip   = (tipPos) => ...       // trunk tip touches water
//   ele.onGrab / ele.onEat              // banana events
//   ele.update(dt);
import * as THREE from 'three';

export const ELEPHANT_DEFAULTS = {
  flip: false,
  // head / neck
  headStart: 0.70, headEnd: 0.82, pivotY: 0.70,
  // trunk (t: 0 = tail end, 1 = front; y: 0 = feet, 1 = top; radii in body-length units)
  trunkRootT: 0.93, trunkRootY: 0.55, trunkLen: 0.55, trunkDir: 8,
  trunkR0: 0.075, trunkR1: 0.04, trunkFalloff: 0.35,
  // ears
  earT: 0.72, earLat: 0.17, earY: 0.45, earFlap: 22,
  // tail
  tailT: 0.05, tailRootY: 0.78, tailLen: 0.55, tailWidth: 0.05, tailSwing: 18,
  // behaviour
  reachAngle: 75, mouthAngle: -215, liftAngle: 205, speed: 1,
};

const smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const D2R = Math.PI / 180;
function rot(x, y, z, kx, ky, kz, th, out) {
  const c = Math.cos(th), s = Math.sin(th), d = (kx * x + ky * y + kz * z) * (1 - c);
  out[0] = x * c + (ky * z - kz * y) * s + kx * d;
  out[1] = y * c + (kz * x - kx * z) * s + ky * d;
  out[2] = z * c + (kx * y - ky * x) * s + kz * d;
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const POSE0 = { pitch: 0, yaw: 0, tail: 0, ear: 0, A: 0, bias: 1, tip: 0, tyaw: 0 };
const NS = 48; // trunk centreline samples

export class ElephantAnimator {
  constructor(root, params = {}) {
    this.root = root;
    this.p = { ...ELEPHANT_DEFAULTS, ...params };
    this.pose = { ...POSE0 };
    this.mode = 'water';
    this._showW = false;
    this.onSpray = this.onDip = this.onGrab = this.onEat = null;
    this.spraying = false; this.carrying = false;
    this._time = 0; this._o = new Float32Array(3);
    this._C = new Float32Array((NS + 1) * 3); this._Th = new Float32Array(NS + 1);
    this._collect();
    if (!params.trunkRootT) this._autoTrunk();
    this.setParams({});
    this._q = { state: 'idle', t: 0, dur: 1, from: {}, to: {} };
    this._earEnv = 0.3; this._earT = 0;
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
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      const mats = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : [o.material.clone()];
      o.material = mats.length > 1 ? mats : mats[0];
      pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
      this.parts.push({ mesh: o, mInv, nmInv, P, N, n, mats,
        T: new Float32Array(n), Y: new Float32Array(n), LAT: new Float32Array(n),
        wH: new Float32Array(n), wE: new Float32Array(n), wTl: new Float32Array(n),
        wTr: new Float32Array(n), S: new Float32Array(n), OF: new Float32Array(n * 3) });
    });
    this.box = box; this.size = box.getSize(new THREE.Vector3());
    this.lenAxis = this.size.x >= this.size.z ? 0 : 2; this.latAxis = this.lenAxis === 0 ? 2 : 0;
    const lo = box.min.getComponent(this.lenAxis), L = this.size.getComponent(this.lenAxis);
    let a = -Infinity, b = -Infinity; // head end = the end with the lower-hanging, longer front (trunk) AND higher head
    let lowA = Infinity, lowB = Infinity;
    for (const pt of this.parts) for (let i = 0; i < pt.n; i++) {
      const t = (pt.P[i * 3 + this.lenAxis] - lo) / L, y = pt.P[i * 3 + 1];
      if (t < 0.15) { if (y > a) a = y; }
      if (t > 0.85) { if (y > b) b = y; }
    }
    this.autoFlip = a > b;
  }

  _basis() {
    const p = this.p, b = this.box, la = this.lenAxis, lt = this.latAxis;
    this.L = this.size.getComponent(la); this.H = this.size.y;
    const headLow = this.autoFlip !== !!p.flip;
    this.F = [0, 0, 0]; this.F[la] = headLow ? -1 : 1;
    this.Rv = [0, 0, 0]; this.Rv[lt] = 1;
    this.U = [0, 1, 0];
    this.O = [0, 0, 0];
    this.O[la] = headLow ? b.max.getComponent(la) : b.min.getComponent(la);
    this.O[1] = b.min.y; this.O[lt] = (b.min.getComponent(lt) + b.max.getComponent(lt)) / 2;
  }
  pt(t, y, lat) { const { O, F, U, Rv, L, H } = this; return [O[0] + F[0] * t * L + Rv[0] * lat * L, O[1] + y * H, O[2] + F[2] * t * L + Rv[2] * lat * L]; }

  _localCoords() {
    const { O, F, Rv, L, H } = this;
    for (const pt of this.parts) for (let i = 0; i < pt.n; i++) {
      const dx = pt.P[i * 3] - O[0], dy = pt.P[i * 3 + 1] - O[1], dz = pt.P[i * 3 + 2] - O[2];
      pt.T[i] = (dx * F[0] + dz * F[2]) / L; pt.Y[i] = dy / H; pt.LAT[i] = (dx * Rv[0] + dz * Rv[2]) / L;
    }
  }

  // guess the trunk: front-most surface near mid-height, lowest point at the front
  _autoTrunk() {
    this._basis(); this._localCoords();
    let front = 0, tipY = 1, tipT = 0.95;
    for (const pt of this.parts) for (let i = 0; i < pt.n; i++) {
      const t = pt.T[i], y = pt.Y[i], lat = Math.abs(pt.LAT[i]);
      if (lat < 0.04 && Math.abs(y - 0.55) < 0.06 && t > front) front = t;
      if (lat < 0.05 && t > 0.75 && y < tipY) { tipY = y; tipT = t; }
    }
    const r0 = this.p.trunkR0;
    const rootT = Math.max(0.6, front - r0 * 0.9), rootY = 0.55;
    const dy = (rootY - tipY) * this.H, dt = (tipT - rootT) * this.L;
    this.p.trunkRootT = +rootT.toFixed(3); this.p.trunkRootY = rootY;
    this.p.trunkLen = +Math.max(0.15, Math.hypot(dy, dt) / this.H).toFixed(3);
    this.p.trunkDir = +Math.max(-20, Math.min(40, Math.atan2(dt, dy) / D2R)).toFixed(1);
  }

  setParams(params) {
    Object.assign(this.p, params);
    this._basis(); this._localCoords();
    const p = this.p, { F, U, H, L } = this;
    this.kP = cross(U, F); // pitch axis: +angle = head down
    this.pivot = this.pt(p.headStart, p.pivotY, 0);
    this.tailPivot = this.pt(0, p.tailRootY, 0);
    // trunk frame
    const a = p.trunkDir * D2R;
    this.D = norm([-U[0] * Math.cos(a) + F[0] * Math.sin(a), -Math.cos(a), -U[2] * Math.cos(a) + F[2] * Math.sin(a)]);
    const fd = dot(F, this.D); this.B0 = norm([F[0] - this.D[0] * fd, F[1] - this.D[1] * fd, F[2] - this.D[2] * fd]);
    this.R = this.pt(p.trunkRootT, p.trunkRootY, 0); this.Lt = p.trunkLen * H;
    this.groundY = this.box.min.y;
    const R = this.R, D = this.D;
    for (const pt of this.parts) {
      const col = pt.mesh.geometry.attributes.color.array;
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3, t = pt.T[i], y = pt.Y[i], lat = pt.LAT[i];
        // trunk membership
        const qx = pt.P[j] - R[0], qy = pt.P[j + 1] - R[1], qz = pt.P[j + 2] - R[2];
        const along = qx * D[0] + qy * D[1] + qz * D[2], s = along / this.Lt;
        const ox = qx - D[0] * along, oy = qy - D[1] * along, oz = qz - D[2] * along;
        const dist = Math.hypot(ox, oy, oz) / L, r = lerp(p.trunkR0, p.trunkR1, Math.min(1, Math.max(0, s)));
        let wtr = (1 - smooth(r, r * (1 + p.trunkFalloff), dist)) * smooth(-0.04, 0.03, s) * (1 - smooth(1.15, 1.3, s));
        pt.wTr[i] = wtr; pt.S[i] = s; pt.OF[j] = ox; pt.OF[j + 1] = oy; pt.OF[j + 2] = oz;
        const wh = smooth(p.headStart, p.headEnd, t);
        pt.wH[i] = Math.max(wh, wtr);
        pt.wE[i] = wtr > 0.01 ? 0 : smooth(p.earT, p.earT + 0.05, t) * smooth(p.earLat, p.earLat + 0.04, Math.abs(lat)) * smooth(p.earY - 0.05, p.earY + 0.02, y);
        pt.wTl[i] = (1 - smooth(p.tailT * 0.6, p.tailT, t)) * smooth(p.tailRootY, p.tailRootY - p.tailLen, y) * (1 - smooth(p.tailWidth * 0.6, p.tailWidth, Math.abs(lat)));
        // debug colours: red head, orange trunk, green ears, blue tail
        let c = [1, 1, 1];
        if (wh > 0.01) c = [1, 1 - wh * 0.75, 1 - wh * 0.75];
        if (wtr > 0.01) c = [1, lerp(c[1], 0.6, wtr), lerp(c[2], 0.1, wtr)];
        if (pt.wE[i] > 0.01) c = [lerp(1, 0.3, pt.wE[i]), 1, lerp(1, 0.3, pt.wE[i])];
        if (pt.wTl[i] > 0.01) c = [lerp(1, 0.3, pt.wTl[i]), lerp(1, 0.6, pt.wTl[i]), 1];
        col[j] = c[0]; col[j + 1] = c[1]; col[j + 2] = c[2];
      }
      pt.mesh.geometry.attributes.color.needsUpdate = true;
    }
  }

  set showWeights(v) { this._showW = v; for (const pt of this.parts || []) for (const m of pt.mats) { m.vertexColors = v; m.needsUpdate = true; } }
  get showWeights() { return this._showW; }

  // ---------- behaviour ----------
  _go(state, dur, to) { const q = this._q; q.state = state; q.t = 0; q.dur = dur; q.from = { ...this.pose }; q.to = { ...this.pose, ...to }; }
  _tween(k) { const q = this._q, e = ease(k); for (const key of Object.keys(q.to)) if (key !== 'tail' && key !== 'ear') this.pose[key] = lerp(q.from[key], q.to[key], e); }

  _stepBanana(dt) {
    const q = this._q, p = this.p, k = Math.min(1, (q.t += dt) / q.dur); this._tween(k);
    if (k < 1) { if (q.state === 'chew') this.pose.pitch = q.to.pitch + Math.sin(q.t * 7) * 2.5; return; }
    const side = this._side || 1;
    switch (q.state) {
      case 'idle': this._side = Math.random() < 0.5 ? -1 : 1; this._go('reach', 1.6, { pitch: 8, yaw: 18 * this._side, A: p.reachAngle, bias: 1, tip: 0, tyaw: 25 * this._side }); break;
      case 'reach': this._go('grab', 0.7, { tip: -140 }); break;
      case 'grab': this.carrying = true; this.onGrab && this.onGrab(); this._go('pull', 1.2, { A: 15, yaw: 6 * side, pitch: -4, tyaw: 0 }); break;
      case 'pull': this._go('mouth', 1.5, { A: p.mouthAngle, bias: 1.6, tip: -40, yaw: 0, pitch: -10 }); break;
      case 'mouth': this.carrying = false; this.onEat && this.onEat(); this._go('chew', rnd(2.2, 3.2), { A: 0, bias: 1, tip: 0, pitch: 0 }); break;
      case 'chew': this._go('idle', rnd(1.2, 2.5), {}); break;
      default: this._go('idle', 1, { ...POSE0 });
    }
  }

  _stepWater(dt) {
    const q = this._q, p = this.p, k = Math.min(1, (q.t += dt) / q.dur); this._tween(k);
    if (q.state === 'spray') { this.spraying = true; this.onSpray && this.onSpray(this.tipWorld(new THREE.Vector3()), this.tipDirWorld(new THREE.Vector3())); }
    else this.spraying = false;
    if (q.state === 'suck' && this.onDip && Math.random() < dt * 3) this.onDip(this.tipWorld(new THREE.Vector3()));
    if (k < 1) return;
    switch (q.state) {
      case 'idle': this._go('dip', 1.5, { pitch: 16, yaw: rnd(-8, 8), A: 35, bias: 1, tip: 0, tyaw: rnd(-15, 15) }); break;
      case 'dip': this.onDip && this.onDip(this.tipWorld(new THREE.Vector3())); this._go('suck', 1.3, { A: 38 }); break;
      case 'suck': {
        const overBack = Math.random() < 0.6;
        this._go('lift', 1.3, overBack ? { pitch: -12, yaw: 0, A: p.liftAngle, bias: 1, tyaw: rnd(-25, 25) } : { pitch: -18, A: 150, bias: 0.8, tyaw: 0 });
        break; }
      case 'lift': this._go('spray', rnd(1.0, 1.5), {}); break;
      case 'spray': this._go('relax', 1.6, { pitch: 0, yaw: 0, A: 0, bias: 1, tip: 0, tyaw: 0 }); break;
      case 'relax': this._go('idle', rnd(1.5, 3.5), {}); break;
      default: this._go('idle', 1, { ...POSE0 });
    }
  }

  // calf playing in water: slap water with trunk, quick squirts at its sibling
  _stepCalf(dt) {
    const q = this._q, k = Math.min(1, (q.t += dt) / q.dur); this._tween(k);
    if (q.state === 'squirt') { this.spraying = true; this.onSpray && this.onSpray(this.tipWorld(new THREE.Vector3()), this.tipDirWorld(new THREE.Vector3()), 0.5); }
    else this.spraying = false;
    if (k < 1) return;
    switch (q.state) {
      case 'idle': {
        const r = Math.random();
        if (r < 0.55) { q.slaps = Math.round(rnd(3, 6)); this._go('slapUp', 0.25, { pitch: 6, A: 70, tyaw: rnd(-20, 20) }); }
        else this._go('aim', 0.7, { pitch: -6, A: 120, bias: 0.9, tyaw: rnd(-30, 30) });
        break; }
      case 'slapUp': this._go('slapDown', 0.22, { pitch: 14, A: 25 }); break;
      case 'slapDown':
        this.onDip && this.onDip(this.tipWorld(new THREE.Vector3()), 1);
        if (--q.slaps > 0) this._go('slapUp', rnd(0.2, 0.3), { pitch: 6, A: rnd(55, 80) });
        else this._go('rest', 0.8, { ...POSE0 });
        break;
      case 'aim': this._go('squirt', rnd(0.5, 0.9), {}); break;
      case 'squirt': this._go('rest', 0.9, { ...POSE0 }); break;
      case 'rest': this._go('idle', rnd(0.6, 1.8), {}); break;
      default: this._go('idle', 0.6, { ...POSE0 });
    }
  }

  setMode(m) { this.mode = m; this.carrying = false; this.spraying = false; this._go('reset', 0.8, { ...POSE0 }); this._q.state = 'reset'; }

  update(dt) {
    dt *= this.p.speed; this._time += dt;
    if (this.mode === 'banana') this._stepBanana(dt);
    else if (this.mode === 'water') this._stepWater(dt);
    else if (this.mode === 'calf') this._stepCalf(dt);
    if (this.mode !== 'manual') {
      // ears: slow fan with random bursts; tail: lazy swish
      this._earT -= dt; if (this._earT <= 0) { this._earEnv = Math.random() < 0.35 ? 1 : rnd(0.15, 0.4); this._earT = rnd(1.5, 4); }
      this._earLvl = lerp(this._earLvl || 0.3, this._earEnv, Math.min(1, dt * 2));
      this.pose.ear = this.p.earFlap * this._earLvl * (0.5 + 0.5 * Math.sin(this._time * 3.4));
      this.pose.tail = this.p.tailSwing * (0.35 + 0.4 * this._earLvl) * Math.sin(this._time * 2.6);
    }
    this._apply();
  }

  _trunkCurve() {
    const { pose, D, Lt, R } = this;
    const B = [0, 0, 0]; rot(this.B0[0], this.B0[1], this.B0[2], D[0], D[1], D[2], pose.tyaw * D2R, B);
    const K = cross(D, B); this.K = K; this.Bc = B;
    const A = pose.A * D2R, tip = pose.tip * D2R, bias = pose.bias, C = this._C, Th = this._Th;
    C[0] = R[0]; C[1] = R[1]; C[2] = R[2]; Th[0] = 0;
    for (let i = 1; i <= NS; i++) {
      const u = i / NS, um = (i - 0.5) / NS;
      const th = (A * Math.pow(u, bias) + tip * smooth(0.6, 1, u));
      const thm = (A * Math.pow(um, bias) + tip * smooth(0.6, 1, um));
      Th[i] = th;
      const c = Math.cos(thm), s = Math.sin(thm), step = Lt / NS;
      C[i * 3] = C[(i - 1) * 3] + (D[0] * c + B[0] * s) * step;
      C[i * 3 + 1] = C[(i - 1) * 3 + 1] + (D[1] * c + B[1] * s) * step;
      C[i * 3 + 2] = C[(i - 1) * 3 + 2] + (D[2] * c + B[2] * s) * step;
    }
  }

  _apply() {
    this._trunkCurve();
    const { pose, kP, U, F, D, K, Bc, Lt, pivot: pv, tailPivot: tp, _C: C, _Th: Th, p } = this;
    const th = pose.pitch * D2R, ty = pose.yaw * D2R, tt = pose.tail * D2R, te = pose.ear * D2R;
    const o = this._o, v = new THREE.Vector3();
    const earPL = this.pt(p.earT, p.earY, p.earLat), earPR = this.pt(p.earT, p.earY, -p.earLat);
    for (const pt of this.parts) {
      const pos = pt.mesh.geometry.attributes.position.array, nor = pt.mesh.geometry.attributes.normal.array;
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3;
        let x = pt.P[j], y = pt.P[j + 1], z = pt.P[j + 2], nx = pt.N[j], ny = pt.N[j + 1], nz = pt.N[j + 2];
        const wtr = pt.wTr[i];
        if (wtr > 0) {
          const s = pt.S[i], sc = Math.min(1, Math.max(0, s)), f = sc * NS, i0 = Math.min(NS - 1, Math.floor(f)), fr = f - i0;
          const a = lerp(Th[i0], Th[i0 + 1], fr);
          let cx = lerp(C[i0 * 3], C[(i0 + 1) * 3], fr), cy = lerp(C[i0 * 3 + 1], C[(i0 + 1) * 3 + 1], fr), cz = lerp(C[i0 * 3 + 2], C[(i0 + 1) * 3 + 2], fr);
          if (s > 1) { const e = (s - 1) * Lt, c = Math.cos(Th[NS]), sn = Math.sin(Th[NS]); cx += (D[0] * c + Bc[0] * sn) * e; cy += (D[1] * c + Bc[1] * sn) * e; cz += (D[2] * c + Bc[2] * sn) * e; }
          else if (s < 0) { cx += D[0] * s * Lt; cy += D[1] * s * Lt; cz += D[2] * s * Lt; }
          rot(pt.OF[j], pt.OF[j + 1], pt.OF[j + 2], K[0], K[1], K[2], a, o);
          x = lerp(x, cx + o[0], wtr); y = lerp(y, cy + o[1], wtr); z = lerp(z, cz + o[2], wtr);
          rot(nx, ny, nz, K[0], K[1], K[2], a * wtr, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        const we = pt.wE[i];
        if (we > 0) {
          const sgn = pt.LAT[i] > 0 ? 1 : -1, e = sgn > 0 ? earPL : earPR, ang = sgn * te * we;
          rot(x - e[0], y - e[1], z - e[2], U[0], U[1], U[2], ang, o); x = o[0] + e[0]; y = o[1] + e[1]; z = o[2] + e[2];
          rot(nx, ny, nz, U[0], U[1], U[2], ang, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        const wh = pt.wH[i];
        if (wh > 0) {
          rot(x - pv[0], y - pv[1], z - pv[2], kP[0], kP[1], kP[2], th * wh, o); rot(o[0], o[1], o[2], U[0], U[1], U[2], ty * wh, o);
          x = o[0] + pv[0]; y = o[1] + pv[1]; z = o[2] + pv[2];
          rot(nx, ny, nz, kP[0], kP[1], kP[2], th * wh, o); rot(o[0], o[1], o[2], U[0], U[1], U[2], ty * wh, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        const wt = pt.wTl[i];
        if (wt > 0) {
          rot(x - tp[0], y - tp[1], z - tp[2], F[0], F[1], F[2], tt * wt, o); x = o[0] + tp[0]; y = o[1] + tp[1]; z = o[2] + tp[2];
          rot(nx, ny, nz, F[0], F[1], F[2], tt * wt, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        v.set(x, y, z).applyMatrix4(pt.mInv); pos[j] = v.x; pos[j + 1] = v.y; pos[j + 2] = v.z;
        v.set(nx, ny, nz).applyMatrix3(pt.nmInv).normalize(); nor[j] = v.x; nor[j + 1] = v.y; nor[j + 2] = v.z;
      }
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.attributes.normal.needsUpdate = true;
      pt.mesh.geometry.computeBoundingSphere();
    }
  }

  // head transform applied to a root-space point (trunk follows the head)
  _headXform(x, y, z, isDir) {
    const { kP, U, pivot: pv, pose } = this, o = [0, 0, 0];
    const th = pose.pitch * D2R, ty = pose.yaw * D2R;
    if (isDir) { rot(x, y, z, kP[0], kP[1], kP[2], th, o); rot(o[0], o[1], o[2], U[0], U[1], U[2], ty, o); return o; }
    rot(x - pv[0], y - pv[1], z - pv[2], kP[0], kP[1], kP[2], th, o); rot(o[0], o[1], o[2], U[0], U[1], U[2], ty, o);
    return [o[0] + pv[0], o[1] + pv[1], o[2] + pv[2]];
  }
  tipWorld(out) { const C = this._C, i = NS * 3; const p = this._headXform(C[i], C[i + 1], C[i + 2]); return out.set(p[0], p[1], p[2]).applyMatrix4(this.root.matrixWorld); }
  tipDirWorld(out) {
    const a = this._Th[NS], D = this.D, B = this.Bc || this.B0;
    const d = this._headXform(D[0] * Math.cos(a) + B[0] * Math.sin(a), D[1] * Math.cos(a) + B[1] * Math.sin(a), D[2] * Math.cos(a) + B[2] * Math.sin(a), true);
    return out.set(d[0], d[1], d[2]).transformDirection(this.root.matrixWorld);
  }
  groundWorldY() { return new THREE.Vector3(0, this.groundY, 0).applyMatrix4(this.root.matrixWorld).y; }
  frontWorld(dist = 0.3, side = 0) { const q = this.pt(1 + dist, 0, side); return new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(this.root.matrixWorld); }
  exportParams() { const out = {}; for (const k of Object.keys(ELEPHANT_DEFAULTS)) out[k] = typeof this.p[k] === 'number' ? Math.round(this.p[k] * 1000) / 1000 : this.p[k]; return out; }
}
