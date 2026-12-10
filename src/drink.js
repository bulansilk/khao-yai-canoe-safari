// drink.js — Khao Yai Canoe Safari
// Quadruped "drinking" animation for rig-less GLB models (Meshy exports).
// Bends neck/head and swings the tail by deforming vertices on the CPU.
// Works for gaur_cute.glb / gaur_real.glb and other 4-legged animals.
//
// Usage:
//   import { QuadrupedAnimator } from './anim/drink.js';
//   const anim = new QuadrupedAnimator(gltf.scene, GAUR_REAL_PARAMS);
//   anim.onSip = (worldPos) => spawnRipple(worldPos);
//   // in render loop:
//   anim.update(dt);
import * as THREE from 'three';

export const DEFAULTS = {
  flip: false,        // true = head is at the other end of the body
  neckStart: 0.66,    // 0 = tail end, 1 = nose. Bend starts here
  neckEnd: 0.84,      // full head weight from here forward
  pivotY: 0.72,       // neck pivot height (0 = feet, 1 = top)
  maxPitch: 48,       // degrees the head goes down when drinking
  sipAmp: 5,          // degrees of the small sip bob
  sips: 4,            // sips per drink
  lookYaw: 28,        // degrees when looking left/right
  tailT: 0.07,        // tail region: vertices behind this point
  tailRootY: 0.80,    // tail root height
  tailLen: 0.55,      // tail length (fraction of height)
  tailWidth: 0.06,    // tail half-width (fraction of body length)
  tailSwing: 20,      // degrees of tail swish
  speed: 1,           // animation speed multiplier
};

const smooth = (a, b, x) => {
  if (a === b) return x >= b ? 1 : 0;
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const rnd = (a, b) => a + Math.random() * (b - a);
const D2R = Math.PI / 180;

// Rodrigues rotation of (x,y,z) about unit axis k by angle th, written into out[o..o+2]
function rot(x, y, z, kx, ky, kz, th, out, o) {
  const c = Math.cos(th), s = Math.sin(th), d = (kx * x + ky * y + kz * z) * (1 - c);
  out[o] = x * c + (ky * z - kz * y) * s + kx * d;
  out[o + 1] = y * c + (kz * x - kx * z) * s + ky * d;
  out[o + 2] = z * c + (kx * y - ky * x) * s + kz * d;
}

export class QuadrupedAnimator {
  constructor(root, params = {}) {
    this.root = root;
    this.p = { ...DEFAULTS, ...params };
    this.pose = { pitch: 0, yaw: 0, tail: 0 };
    this.auto = true;
    this.showWeights = false;
    this.onSip = null;
    this._time = 0;
    this._tmp = new Float32Array(3);
    this._collect();
    this.setParams({});
    this._seq = { state: 'idle', t: 0, dur: rnd(1.5, 3), from: 0, to: 0, sip: 0, yawFrom: 0, yawTo: 0, look: 0 };
    this._tailEnv = 0.4; this._tailEnvTarget = 0.4; this._tailEnvT = 0;
  }

  _collect() {
    const root = this.root;
    root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    this.parts = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      o.geometry = o.geometry.clone();
      const g = o.geometry;
      if (!g.attributes.normal) g.computeVertexNormals();
      const m = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
      const mInv = m.clone().invert();
      const nm = new THREE.Matrix3().getNormalMatrix(m);
      const nmInv = new THREE.Matrix3().getNormalMatrix(mInv);
      const pos = g.attributes.position, nor = g.attributes.normal;
      const n = pos.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
        box.expandByPoint(v);
        v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
        N[i * 3] = v.x; N[i * 3 + 1] = v.y; N[i * 3 + 2] = v.z;
      }
      // vertex colors for weight debug (white = normal)
      const col = new Float32Array(n * 3).fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      o.material = mats.length > 1 ? mats.map((x) => x.clone()) : mats[0].clone();
      this.parts.push({ mesh: o, m, mInv, nmInv, P, N, n, wH: new Float32Array(n), wT: new Float32Array(n), mats: Array.isArray(o.material) ? o.material : [o.material] });
      pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
    });
    this.box = box;
    const size = box.getSize(new THREE.Vector3());
    // long horizontal axis = body length
    this.lenAxis = size.x >= size.z ? 0 : 2;
    this.latAxis = this.lenAxis === 0 ? 2 : 0;
    this.size = size;
    // guess head end: the end whose top is higher (horns / head)
    const lo = box.min.getComponent(this.lenAxis), L = size.getComponent(this.lenAxis);
    let topLo = -Infinity, topHi = -Infinity;
    for (const pt of this.parts) for (let i = 0; i < pt.n; i++) {
      const a = (pt.P[i * 3 + this.lenAxis] - lo) / L, y = pt.P[i * 3 + 1];
      if (a < 0.2 && y > topLo) topLo = y;
      if (a > 0.8 && y > topHi) topHi = y;
    }
    this.autoFlip = topLo > topHi; // head at low end of the axis
  }

  setParams(params) {
    Object.assign(this.p, params);
    const p = this.p, b = this.box, s = this.size, la = this.lenAxis, lt = this.latAxis;
    const L = s.getComponent(la), H = s.y;
    const headLow = this.autoFlip !== !!p.flip; // true -> head at min of axis
    const lo = b.min.getComponent(la), hi = b.max.getComponent(la);
    const tOf = (c) => (headLow ? (hi - c) / L : (c - lo) / L);
    const cOf = (t) => (headLow ? hi - t * L : lo + t * L);
    const latC = (b.min.getComponent(lt) + b.max.getComponent(lt)) / 2;
    // basis: F forward (toward head), U up
    const F = [0, 0, 0]; F[la] = headLow ? -1 : 1;
    this.F = F;
    this.U = [0, 1, 0];
    // pitch axis k = U x F  (rotating F about k by +th moves it down)
    this.kP = [this.U[1] * F[2] - this.U[2] * F[1], this.U[2] * F[0] - this.U[0] * F[2], this.U[0] * F[1] - this.U[1] * F[0]];
    const piv = [0, 0, 0]; piv[la] = cOf(p.neckStart); piv[1] = b.min.y + p.pivotY * H; piv[lt] = latC;
    this.pivot = piv;
    const tp = [0, 0, 0]; tp[la] = cOf(0); tp[1] = b.min.y + p.tailRootY * H; tp[lt] = latC;
    this.tailPivot = tp;
    this.groundY = b.min.y;
    // weights + muzzle vertex
    let best = -1, bestPart = null, bestIdx = 0;
    for (const pt of this.parts) {
      const col = pt.mesh.geometry.attributes.color.array;
      for (let i = 0; i < pt.n; i++) {
        const c = pt.P[i * 3 + la], y = (pt.P[i * 3 + 1] - b.min.y) / H, lat = Math.abs(pt.P[i * 3 + lt] - latC) / L;
        const t = tOf(c);
        const wh = smooth(p.neckStart, p.neckEnd, t);
        const wt = (1 - smooth(p.tailT * 0.6, p.tailT, t)) * smooth(p.tailRootY, p.tailRootY - p.tailLen, y) * (1 - smooth(p.tailWidth * 0.6, p.tailWidth, lat));
        pt.wH[i] = wh; pt.wT[i] = wt;
        if (wh > 0.99 && y < p.pivotY && t > best) { best = t; bestPart = pt; bestIdx = i; }
        col[i * 3] = 1; col[i * 3 + 1] = 1 - wh * 0.8 - wt * 0.8; col[i * 3 + 2] = 1 - wh * 0.8;
        if (wt > wh) { col[i * 3] = 1 - wt * 0.8; col[i * 3 + 2] = 1; }
      }
      pt.mesh.geometry.attributes.color.needsUpdate = true;
    }
    this.muzzle = bestPart ? { part: bestPart, i: bestIdx } : null;
    this._dirty = true;
  }

  set showWeights(v) {
    this._showW = v;
    for (const pt of this.parts || []) for (const m of pt.mats) { m.vertexColors = v; m.needsUpdate = true; }
  }
  get showWeights() { return this._showW; }

  // --- automatic drink / look / idle loop ---
  _step(dt) {
    const p = this.p, q = this._seq;
    q.t += dt;
    const k = Math.min(1, q.t / q.dur);
    const next = (state, dur) => { q.state = state; q.t = 0; q.dur = dur; };
    switch (q.state) {
      case 'idle':
        this.pose.pitch = 0;
        if (k >= 1) { q.from = 0; q.to = p.maxPitch; next('down', rnd(1.3, 1.8)); }
        break;
      case 'down':
        this.pose.pitch = q.from + (q.to - q.from) * ease(k);
        this.pose.yaw *= 0.9;
        if (k >= 1) { q.sip = 0; next('sip', 0.7); }
        break;
      case 'sip': {
        this.pose.pitch = p.maxPitch - p.sipAmp * Math.sin(k * Math.PI);
        if (k >= 1) {
          if (this.onSip && this.muzzle) this.onSip(this.muzzleWorld(new THREE.Vector3()), q.sip);
          q.sip++;
          if (q.sip >= p.sips + Math.round(rnd(-1, 1))) { q.from = p.maxPitch; q.to = 0; next('up', rnd(1.0, 1.4)); }
          else next('sip', rnd(0.55, 0.8));
        }
        break; }
      case 'up':
        this.pose.pitch = q.from + (q.to - q.from) * ease(k);
        if (k >= 1) { q.look = 0; q.yawFrom = 0; q.yawTo = (Math.random() < 0.5 ? -1 : 1) * p.lookYaw; next('look', 1.0); }
        break;
      case 'look':
        this.pose.yaw = q.yawFrom + (q.yawTo - q.yawFrom) * ease(k);
        if (k >= 1) {
          q.look++;
          if (q.look === 1) { q.yawFrom = q.yawTo; q.yawTo = -q.yawTo; next('look', 1.4); }
          else if (q.look === 2) { q.yawFrom = q.yawTo; q.yawTo = 0; next('look', 1.0); }
          else next('idle', rnd(2, 4));
        }
        break;
    }
    // tail: gentle sway with random swish bursts
    this._tailEnvT -= dt;
    if (this._tailEnvT <= 0) { this._tailEnvTarget = Math.random() < 0.3 ? 1 : rnd(0.2, 0.45); this._tailEnvT = rnd(1.2, 3); }
    this._tailEnv += (this._tailEnvTarget - this._tailEnv) * Math.min(1, dt * 2);
    const tt = this._time;
    this.pose.tail = p.tailSwing * this._tailEnv * (Math.sin(tt * 3.1) * 0.8 + Math.sin(tt * 5.3) * 0.2);
  }

  update(dt) {
    dt *= this.p.speed;
    this._time += dt;
    if (this.auto) this._step(dt);
    this._apply();
  }

  _apply() {
    const { pitch, yaw, tail } = this.pose;
    const th = pitch * D2R, ty = yaw * D2R, tt = tail * D2R;
    const [kx, ky, kz] = this.kP, [ux, uy, uz] = this.U, [fx, fy, fz] = this.F;
    const [px, py, pz] = this.pivot, [qx, qy, qz] = this.tailPivot;
    const o = this._tmp, v = new THREE.Vector3();
    for (const pt of this.parts) {
      const pos = pt.mesh.geometry.attributes.position, nor = pt.mesh.geometry.attributes.normal;
      const pa = pos.array, na = nor.array, P = pt.P, N = pt.N;
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3, wh = pt.wH[i], wt = pt.wT[i];
        let x = P[j], y = P[j + 1], z = P[j + 2];
        let nx = N[j], ny = N[j + 1], nz = N[j + 2];
        if (wh > 0) {
          rot(x - px, y - py, z - pz, kx, ky, kz, th * wh, o, 0);
          rot(o[0], o[1], o[2], ux, uy, uz, ty * wh, o, 0);
          x = o[0] + px; y = o[1] + py; z = o[2] + pz;
          rot(nx, ny, nz, kx, ky, kz, th * wh, o, 0);
          rot(o[0], o[1], o[2], ux, uy, uz, ty * wh, o, 0);
          nx = o[0]; ny = o[1]; nz = o[2];
        } else if (wt > 0) {
          rot(x - qx, y - qy, z - qz, fx, fy, fz, tt * wt, o, 0);
          x = o[0] + qx; y = o[1] + qy; z = o[2] + qz;
          rot(nx, ny, nz, fx, fy, fz, tt * wt, o, 0);
          nx = o[0]; ny = o[1]; nz = o[2];
        }
        v.set(x, y, z).applyMatrix4(pt.mInv); pa[j] = v.x; pa[j + 1] = v.y; pa[j + 2] = v.z;
        v.set(nx, ny, nz).applyMatrix3(pt.nmInv).normalize(); na[j] = v.x; na[j + 1] = v.y; na[j + 2] = v.z;
      }
      pos.needsUpdate = true; nor.needsUpdate = true;
      pt.mesh.geometry.computeBoundingSphere();
    }
  }

  // world position of the muzzle (for ripples)
  muzzleWorld(out) {
    if (!this.muzzle) return out.set(0, 0, 0);
    const { part, i } = this.muzzle;
    const a = part.mesh.geometry.attributes.position;
    return out.fromBufferAttribute(a, i).applyMatrix4(part.mesh.matrixWorld);
  }
  // world Y of the ground under the model
  groundWorldY() {
    return new THREE.Vector3(0, this.groundY, 0).applyMatrix4(this.root.matrixWorld).y;
  }
  exportParams() {
    const out = {};
    for (const k of Object.keys(DEFAULTS)) out[k] = typeof this.p[k] === 'number' ? Math.round(this.p[k] * 1000) / 1000 : this.p[k];
    return out;
  }
}
