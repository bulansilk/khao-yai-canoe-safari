// tiger.js — Khao Yai Canoe Safari
// "Walk in, lie down, lick paw" sequence for rig-less tiger GLBs.
//   walk model : tiger_real.glb / tiger_cute.glb        (standing pose)
//   lie model  : tiger_lie_real.glb / tiger_lie_cute.glb (lying + paw at mouth)
// Walking = procedural leg swing on the standing mesh (diagonal gait, shoulder/hip
// sway, head bob, tail swing). Lying = procedural lick (head + raised paw bob),
// look-around, tail-tip flick, breathing. Walk -> lie uses a crouch + cross-fade.
//
//   import { TigerScene } from './anim/tiger.js';
//   const t = new TigerScene(walkGltf.scene, lieGltf.scene, { from, to, params });
//   scene.add(t.group);  t.start();  // in loop: t.update(dt)
import * as THREE from 'three';

export const TIGER_DEFAULTS = {
  flip: false,          // walk model: head at the other end
  lieFlip: false,       // lie model: head at the other end
  lieTurn: 0,           // extra yaw (deg) to align the lie model with the walk model
  hipY: 0.55,           // leg pivot height (0 = feet, 1 = top of back)
  legTop: 0.42,         // vertices below this height are "legs"
  frontLeg: 0.70,       // t > this = front legs (0 tail, 1 nose)
  backLeg: 0.38,        // t < this = back legs
  legSwing: 24,         // deg
  stepRate: 1.6,        // strides per second
  walkSpeed: 0.55,      // body lengths per second
  bodySway: 3,          // deg roll while walking
  headBob: 4,           // deg
  headStart: 0.78,
  tailT: 0.08, tailSwing: 18,
  // lying
  lickHead: 0.6,        // lie model: head region starts at this t (from the tail)
  lickAmp: 7,           // deg head nod per lick
  lickRate: 2.2,        // licks per second
  pawY: 0.55,           // lie model: raised paw is above this height in the front part
  breathe: 0.012,
};

const smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const D2R = Math.PI / 180;
function rot(x, y, z, kx, ky, kz, th, out) {
  const c = Math.cos(th), s = Math.sin(th), d = (kx * x + ky * y + kz * z) * (1 - c);
  out[0] = x * c + (ky * z - kz * y) * s + kx * d; out[1] = y * c + (kz * x - kx * z) * s + ky * d; out[2] = z * c + (kx * y - ky * x) * s + kz * d;
}

// deformable copy of a GLB scene with local coords (t along body 0..1, y 0..1, lat)
class Deformer {
  constructor(root, flip) {
    this.root = root; root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), box = new THREE.Box3(), v = new THREE.Vector3();
    this.parts = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry = o.geometry.clone(); const g = o.geometry; if (!g.attributes.normal) g.computeVertexNormals();
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), n = g.attributes.position.count;
      const P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m); P.set([v.x, v.y, v.z], i * 3); box.expandByPoint(v); }
      g.attributes.position.setUsage(THREE.DynamicDrawUsage);
      if (Array.isArray(o.material)) o.material = o.material.map((x) => { const c = x.clone(); c.transparent = true; return c; });
      else { o.material = o.material.clone(); o.material.transparent = true; }
      this.parts.push({ mesh: o, mInv: m.clone().invert(), P, n, T: new Float32Array(n), Y: new Float32Array(n), L: new Float32Array(n) });
    });
    this.box = box; const s = box.getSize(new THREE.Vector3());
    this.la = s.x >= s.z ? 0 : 2; this.lt = 2 - this.la; this.Lb = s.getComponent(this.la); this.H = s.y;
    // head end guess: front-most third is taller for a standing tiger
    const lo = box.min.getComponent(this.la); let a = 0, b = 0;
    for (const p of this.parts) for (let i = 0; i < p.n; i++) { const t = (p.P[i * 3 + this.la] - lo) / this.Lb, y = p.P[i * 3 + 1]; if (t < 0.2) a = Math.max(a, y); if (t > 0.8) b = Math.max(b, y); }
    this.setFlip(flip, a > b);
  }
  setFlip(flip, auto = this.auto) {
    this.auto = auto; const headLow = auto !== !!flip, lo = this.box.min.getComponent(this.la), hi = this.box.max.getComponent(this.la);
    this.F = [0, 0, 0]; this.F[this.la] = headLow ? -1 : 1; this.R = [0, 0, 0]; this.R[this.lt] = 1;
    this.t2c = (t) => (headLow ? hi - t * this.Lb : lo + t * this.Lb);
    const latC = (this.box.min.getComponent(this.lt) + this.box.max.getComponent(this.lt)) / 2; this.latC = latC;
    for (const p of this.parts) for (let i = 0; i < p.n; i++) {
      const c = p.P[i * 3 + this.la]; p.T[i] = headLow ? (hi - c) / this.Lb : (c - lo) / this.Lb;
      p.Y[i] = (p.P[i * 3 + 1] - this.box.min.y) / this.H; p.L[i] = (p.P[i * 3 + this.lt] - latC) / this.Lb;
    }
  }
  pt(t, y, lat = 0) { const o = [0, 0, 0]; o[this.la] = this.t2c(t); o[1] = this.box.min.y + y * this.H; o[this.lt] = this.latC + lat * this.Lb; return o; }
  // fn(part, i, x,y,z) -> writes into out[]
  apply(fn) {
    const v = new THREE.Vector3(), out = [0, 0, 0];
    for (const p of this.parts) {
      const a = p.mesh.geometry.attributes.position.array;
      for (let i = 0; i < p.n; i++) { const j = i * 3; out[0] = p.P[j]; out[1] = p.P[j + 1]; out[2] = p.P[j + 2]; fn(p, i, out); v.set(out[0], out[1], out[2]).applyMatrix4(p.mInv); a[j] = v.x; a[j + 1] = v.y; a[j + 2] = v.z; }
      p.mesh.geometry.attributes.position.needsUpdate = true; p.mesh.geometry.computeVertexNormals(); p.mesh.geometry.computeBoundingSphere();
    }
  }
  setOpacity(o) { for (const p of this.parts) for (const m of [].concat(p.mesh.material)) { m.opacity = o; m.depthWrite = o > 0.98; } this.root.visible = o > 0.001; }
  forward() { return new THREE.Vector3(...this.F); }
}

export class TigerScene {
  constructor(walkRoot, lieRoot, opts = {}) {
    this.p = { ...TIGER_DEFAULTS, ...(opts.params || {}) };
    this.group = new THREE.Group();
    this.walkHolder = new THREE.Group(); this.lieHolder = new THREE.Group();
    this.walkHolder.add(walkRoot); this.lieHolder.add(lieRoot); this.group.add(this.walkHolder, this.lieHolder);
    this.walk = new Deformer(walkRoot, this.p.flip); this.lie = new Deformer(lieRoot, this.p.lieFlip);
    this.from = (opts.from || new THREE.Vector3(-3, 0, -3)).clone(); this.to = (opts.to || new THREE.Vector3(0, 0, 0)).clone();
    this._fixFacing();
    this.state = 'idle'; this.t = 0; this.time = 0; this.look = 0; this.onLick = null;
    this.lie.setOpacity(0);
  }
  _fixFacing() {
    // make each model's forward point to +Z inside its holder
    const q1 = new THREE.Quaternion().setFromUnitVectors(this.walk.forward(), new THREE.Vector3(0, 0, 1));
    const q2 = new THREE.Quaternion().setFromUnitVectors(this.lie.forward(), new THREE.Vector3(0, 0, 1));
    this.walk.root.quaternion.premultiply(q1); this.lie.root.quaternion.premultiply(q2);
    this.lie.root.rotation.y += this.p.lieTurn * D2R;
  }
  setParams(p) {
    const flipChanged = p.flip !== undefined || p.lieFlip !== undefined || p.lieTurn !== undefined;
    Object.assign(this.p, p);
    if (flipChanged) {
      this.walk.root.quaternion.identity(); this.lie.root.quaternion.identity();
      this.walk.setFlip(this.p.flip); this.lie.setFlip(this.p.lieFlip); this._fixFacing();
    }
  }
  start() { this.state = 'walk'; this.t = 0; this.walk.setOpacity(1); this.lie.setOpacity(0); this.group.position.copy(this.from); }

  update(dt) {
    const p = this.p; this.time += dt; this.t += dt;
    const dir = this.to.clone().sub(this.from); const dist = dir.length(); dir.normalize();
    const yaw = Math.atan2(dir.x, dir.z); this.group.rotation.y = yaw;
    let gait = 0, crouch = 0, walkPhase = this.time * p.stepRate * Math.PI * 2;
    if (this.state === 'walk') {
      const len = this.walk.Lb * this.walk.root.scale.x; // approx world length
      const travelled = Math.min(dist, this.t * p.walkSpeed * len);
      const slow = smooth(dist, dist - len * 0.6, travelled); // slow down near the end
      gait = 0.35 + 0.65 * slow;
      this.group.position.copy(this.from).addScaledVector(dir, travelled);
      if (travelled >= dist - 1e-3) { this.state = 'settle'; this.t = 0; }
    } else if (this.state === 'settle') {
      const k = Math.min(1, this.t / 1.4); crouch = ease(Math.min(1, k * 1.6)); gait = 0.2 * (1 - k);
      this.walk.setOpacity(1 - smooth(0.45, 1, k)); this.lie.setOpacity(smooth(0.35, 0.9, k));
      if (k >= 1) { this.state = 'lick'; this.t = 0; }
    }
    if (this.state === 'walk' || this.state === 'settle') this._poseWalk(walkPhase, gait, crouch);
    if (this.state === 'settle' || this.state === 'lick') this._poseLie();
  }

  _poseWalk(ph, gait, crouch) {
    const p = this.p, d = this.walk, F = d.F, o = [0, 0, 0];
    const K = [F[1] * 0 - F[2] * 1, F[2] * 0 - F[0] * 0, F[0] * 1 - F[1] * 0]; // F x U  -> lateral axis
    const k = [-K[0], -K[1], -K[2]]; // +angle swings a leg forward
    const fl = d.pt(p.frontLeg + 0.08, p.hipY), bl = d.pt(p.backLeg - 0.08, p.hipY), hp = d.pt(p.headStart, 0.7), tp = d.pt(0, 0.75);
    const sw = p.legSwing * D2R * gait, roll = p.bodySway * D2R * gait * Math.sin(ph), bob = p.headBob * D2R * gait * Math.sin(ph * 2);
    const tail = p.tailSwing * D2R * (0.5 + 0.5 * gait) * Math.sin(ph);
    const cy = d.box.min.y;
    d.apply((pt, i, x) => {
      const t = pt.T[i], y = pt.Y[i], lat = pt.L[i];
      // legs: diagonal pairs (front-left with back-right)
      if (y < p.legTop) {
        const w = 1 - smooth(p.legTop * 0.75, p.legTop, y), side = lat > 0 ? 1 : -1;
        let piv = null, phase = 0;
        if (t > p.frontLeg) { piv = fl; phase = side > 0 ? 0 : Math.PI; }
        else if (t < p.backLeg) { piv = bl; phase = side > 0 ? Math.PI : 0; }
        if (piv) {
          const a = sw * w * Math.sin(ph + phase);
          rot(x[0] - piv[0], x[1] - piv[1], x[2] - piv[2], k[0], k[1], k[2], a, o);
          x[0] = o[0] + piv[0]; x[1] = o[1] + piv[1]; x[2] = o[2] + piv[2];
          // lift the foot a little on the forward swing
          x[1] += Math.max(0, Math.sin(ph + phase)) * 0.06 * d.H * w * gait;
        }
      }
      // head bob
      const wh = smooth(p.headStart, p.headStart + 0.1, t);
      if (wh > 0) { rot(x[0] - hp[0], x[1] - hp[1], x[2] - hp[2], k[0], k[1], k[2], -bob * wh, o); x[0] = o[0] + hp[0]; x[1] = o[1] + hp[1]; x[2] = o[2] + hp[2]; }
      // tail
      const wt = 1 - smooth(p.tailT * 0.5, p.tailT, t);
      if (wt > 0 && y > 0.25) { rot(x[0] - tp[0], x[1] - tp[1], x[2] - tp[2], 0, 1, 0, tail * wt, o); x[0] = o[0] + tp[0]; x[1] = o[1] + tp[1]; x[2] = o[2] + tp[2]; }
      // body roll around the spine + crouch (squash down, legs fold)
      rot(x[0] - 0, x[1] - cy, x[2] - 0, F[0], F[1], F[2], roll * (0.3 + 0.7 * smooth(0.2, 0.8, y)), o); x[0] = o[0]; x[1] = o[1] + cy; x[2] = o[2];
      if (crouch > 0) x[1] = cy + (x[1] - cy) * (1 - 0.45 * crouch * (1 - 0.4 * y));
    });
  }

  _poseLie() {
    const p = this.p, d = this.lie, F = d.F, o = [0, 0, 0], k = [F[2], 0, -F[0]]; // nod axis (lateral)
    const tm = this.time;
    // look around now and then, otherwise lick
    const cyc = tm % 9; const looking = cyc > 6.5;
    const lick = looking ? 0 : Math.max(0, Math.sin(tm * p.lickRate * Math.PI * 2));
    if (!looking && this.onLick && lick > 0.98 && !this._licked) { this._licked = true; this.onLick(); } if (lick < 0.5) this._licked = false;
    const nod = -p.lickAmp * D2R * lick, yaw = looking ? Math.sin((cyc - 6.5) / 2.5 * Math.PI * 2) * 25 * D2R : 0;
    const hp = d.pt(p.lickHead, 0.45), breathe = 1 + p.breathe * Math.sin(tm * 1.8);
    const tp = d.pt(0, 0.2), flick = Math.sin(tm * 3) * 25 * D2R * smooth(0.4, 1, Math.sin(tm * 0.7));
    const cy = d.box.min.y;
    d.apply((pt, i, x) => {
      const t = pt.T[i], y = pt.Y[i];
      const wh = smooth(p.lickHead, p.lickHead + 0.12, t);
      // the raised paw moves with the head while licking (paw sits high in the front)
      const paw = (t > p.lickHead - 0.05 && y > p.pawY * 0.6 && y < p.pawY + 0.2) ? 0.6 : 0;
      const w = Math.max(wh, paw * (1 - wh));
      if (w > 0) {
        rot(x[0] - hp[0], x[1] - hp[1], x[2] - hp[2], k[0], k[1], k[2], nod * w, o);
        rot(o[0], o[1], o[2], 0, 1, 0, yaw * wh, o); x[0] = o[0] + hp[0]; x[1] = o[1] + hp[1]; x[2] = o[2] + hp[2];
      }
      const wt = 1 - smooth(0.02, 0.12, t);
      if (wt > 0) { rot(x[0] - tp[0], x[1] - tp[1], x[2] - tp[2], 0, 1, 0, flick * wt * wt, o); x[0] = o[0] + tp[0]; x[1] = o[1] + tp[1]; x[2] = o[2] + tp[2]; }
      if (t > 0.15 && t < 0.75) x[1] = cy + (x[1] - cy) * (1 + (breathe - 1) * y);
    });
  }
}
