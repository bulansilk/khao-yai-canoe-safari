// wings.js — Khao Yai Canoe Safari
// Procedural wing flapping for rig-less bird GLBs in a glide pose (Meshy exports,
// e.g. hornbill_real_fly.glb / hornbill_cute_fly.glb) + a landing flight path.
//
// The wing is split into an inner "arm" (rotates at the shoulder) and an outer
// "hand" (rotates again at the elbow, lagging behind the arm), so the wing bends
// in a wave instead of flapping like a stiff board. Downstroke is faster than the
// upstroke, and the hand sweeps back a little on the way up — like a real bird.
//
//   import { WingFlapper, LandingFlight } from './anim/wings.js';
//   const wings = new WingFlapper(flyGltf.scene, HORNBILL_REAL_FLY);
//   wings.mode = 'flap';            // 'flap' | 'glide' | 'flare' | 'manual'
//   wings.update(dt);               // deforms the mesh
//   holder.position.y += wings.bob; // body bob, opposite to the wings
//
//   const flight = new LandingFlight(startVec3, bowVec3, { duration: 6 });
//   const s = flight.update(dt);    // { pos, dir, pitch, mode, freq, landed }
import * as THREE from 'three';

export const WING_DEFAULTS = {
  flip: false,       // swap head / tail if the auto guess is wrong
  swapAxes: false,   // swap span / body axes if the auto guess is wrong
  shoulder: 0.16,    // where the wing starts (0 = body centre, 1 = wing tip)
  elbow: 0.55,       // where the outer wing (hand) starts
  shoulderY: 0.55,   // shoulder height (0 = lowest point, 1 = highest)
  amp: 38,           // flap amplitude (deg) at the shoulder
  bias: 4,           // wings slightly up on average (deg)
  handAmp: 22,       // extra bend of the outer wing (deg)
  lag: 0.55,         // phase lag of the hand (radians)
  sweep: 14,         // hand sweeps back on the upstroke (deg)
  freq: 2.4,         // flaps per second
  glideDihedral: 6,  // wings raised while gliding (deg)
  bobAmp: 0.025,     // body bob (fraction of wingspan)
};

// Hekzgo (chibi): big body, short wings -> start bending further out, slower and softer flaps
export const HEKZGO_FLY = { shoulder: 0.28, elbow: 0.62, shoulderY: 0.6, amp: 32, handAmp: 18, freq: 2.8, bobAmp: 0.035, sweep: 10 };

const smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const lerp = (a, b, k) => a + (b - a) * k;
const D2R = Math.PI / 180;
function rot(x, y, z, kx, ky, kz, th, out) {
  const c = Math.cos(th), s = Math.sin(th), d = (kx * x + ky * y + kz * z) * (1 - c);
  out[0] = x * c + (ky * z - kz * y) * s + kx * d;
  out[1] = y * c + (kz * x - kx * z) * s + ky * d;
  out[2] = z * c + (kx * y - ky * x) * s + kz * d;
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// asymmetric stroke: fast downstroke, slower upstroke. returns -1 (down) .. +1 (up)
const stroke = (ph) => Math.cos(ph + 0.45 * Math.sin(ph));

export class WingFlapper {
  constructor(root, params = {}) {
    this.root = root;
    this.p = { ...WING_DEFAULTS, ...params };
    this.mode = 'flap';
    this.freqMul = 1; this.ampMul = 1;
    this.pose = { arm: 0, hand: 0, sweep: 0 }; // manual mode (deg)
    this.bob = 0; this._ph = 0; this._blend = 1; this._showW = false;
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
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      const mats = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : [o.material.clone()];
      o.material = mats.length > 1 ? mats : mats[0];
      pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
      this.parts.push({ mesh: o, mInv, nmInv, P, N, n, mats, L: new Float32Array(n), wA: new Float32Array(n), wH: new Float32Array(n) });
    });
    this.box = box; this.size = box.getSize(new THREE.Vector3()); this.center = box.getCenter(new THREE.Vector3());
  }

  setParams(params) {
    Object.assign(this.p, params);
    const p = this.p, s = this.size, b = this.box;
    // span = the longest horizontal axis of a gliding bird
    let span = s.x >= s.z ? 0 : 2; if (p.swapAxes) span = 2 - span;
    const body = 2 - span;
    this.S = [0, 0, 0]; this.S[span] = 1;
    this.F = [0, 0, 0]; this.F[body] = p.flip ? -1 : 1;
    this.U = [0, 1, 0];
    this.half = s.getComponent(span) / 2;
    this.shoulderH = b.min.y + p.shoulderY * s.y;
    const c = this.center.getComponent(span);
    for (const pt of this.parts) {
      const col = pt.mesh.geometry.attributes.color.array;
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3, lat = (pt.P[j + span] - c) / this.half; pt.L[i] = lat;
        const a = Math.abs(lat);
        const wa = smooth(p.shoulder, p.shoulder + 0.12, a), wh = smooth(p.elbow, p.elbow + 0.12, a);
        pt.wA[i] = wa; pt.wH[i] = wh;
        col[j] = lerp(1, 0.35, wa); col[j + 1] = 1; col[j + 2] = lerp(lerp(1, 0.35, wa), 0.1, wh); // green arm, yellow hand
        if (wh > 0.01) { col[j] = lerp(col[j], 1, wh); }
      }
      pt.mesh.geometry.attributes.color.needsUpdate = true;
    }
    this._spanIdx = span; this._c = c;
  }

  set showWeights(v) { this._showW = v; for (const pt of this.parts || []) for (const m of pt.mats) { m.vertexColors = v; m.needsUpdate = true; } }
  get showWeights() { return this._showW; }

  update(dt) {
    const p = this.p;
    let arm, hand, sweep, w = 0;
    if (this.mode === 'manual') { arm = this.pose.arm; hand = this.pose.hand; sweep = this.pose.sweep; }
    else {
      const glide = this.mode === 'glide';
      // blend between flapping (1) and gliding (0) so switching never pops
      this._blend = lerp(this._blend, glide ? 0 : 1, Math.min(1, dt * 4));
      const fm = this.mode === 'flare' ? 1.7 : this.freqMul;
      this._ph += dt * p.freq * fm * Math.PI * 2;
      const am = (this.mode === 'flare' ? 1.25 : 1) * this.ampMul;
      w = stroke(this._ph);
      const wl = stroke(this._ph - p.lag);
      const k = this._blend;
      const gl = p.glideDihedral + 1.5 * Math.sin(this._ph * 0.25);
      arm = lerp(gl, p.bias + p.amp * am * w, k);
      hand = lerp(-2, p.handAmp * am * wl * 0.8 + (p.amp * am * (wl - w)) * 0.6, k);
      // sweep back while the wing is rising (upstroke = derivative positive)
      const up = Math.max(0, -Math.sin(this._ph + 0.45 * Math.sin(this._ph)));
      sweep = p.sweep * up * k;
      this.bob = -w * p.bobAmp * this.half * 2 * k;
    }
    this._apply(arm * D2R, hand * D2R, sweep * D2R);
    this.lastStroke = w;
  }

  _apply(arm, hand, sweep) {
    const { S, F, U, half, p } = this, o = this._o, v = new THREE.Vector3();
    const c = this.center;
    for (const pt of this.parts) {
      const pos = pt.mesh.geometry.attributes.position.array, nor = pt.mesh.geometry.attributes.normal.array;
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3;
        let x = pt.P[j], y = pt.P[j + 1], z = pt.P[j + 2], nx = pt.N[j], ny = pt.N[j + 1], nz = pt.N[j + 2];
        const wa = pt.wA[i], wh = pt.wH[i];
        if (wa > 0) {
          const side = pt.L[i] > 0 ? 1 : -1, sS = [S[0] * side, S[1] * side, S[2] * side];
          const kUp = cross(sS, U);           // +angle lifts this wing
          const kBack = cross(sS, [-F[0], -F[1], -F[2]]); // +angle sweeps this wing tip back
          // pivots (shoulder & elbow) on this side, in root space
          const sh = [c.x + sS[0] * p.shoulder * half, this.shoulderH, c.z + sS[2] * p.shoulder * half];
          const el = [c.x + sS[0] * p.elbow * half, this.shoulderH, c.z + sS[2] * p.elbow * half];
          if (wh > 0) { // hand: bend + sweep around the elbow first
            rot(x - el[0], y - el[1], z - el[2], kBack[0], kBack[1], kBack[2], sweep * wh, o);
            rot(o[0], o[1], o[2], kUp[0], kUp[1], kUp[2], hand * wh, o);
            x = o[0] + el[0]; y = o[1] + el[1]; z = o[2] + el[2];
            rot(nx, ny, nz, kBack[0], kBack[1], kBack[2], sweep * wh, o); rot(o[0], o[1], o[2], kUp[0], kUp[1], kUp[2], hand * wh, o);
            nx = o[0]; ny = o[1]; nz = o[2];
          }
          rot(x - sh[0], y - sh[1], z - sh[2], kUp[0], kUp[1], kUp[2], arm * wa, o);
          x = o[0] + sh[0]; y = o[1] + sh[1]; z = o[2] + sh[2];
          rot(nx, ny, nz, kUp[0], kUp[1], kUp[2], arm * wa, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        v.set(x, y, z).applyMatrix4(pt.mInv); pos[j] = v.x; pos[j + 1] = v.y; pos[j + 2] = v.z;
        v.set(nx, ny, nz).applyMatrix3(pt.nmInv).normalize(); nor[j] = v.x; nor[j + 1] = v.y; nor[j + 2] = v.z;
      }
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.attributes.normal.needsUpdate = true;
      pt.mesh.geometry.computeBoundingSphere();
    }
  }

  // rotation that turns the bird's forward to +Z (use on a wrapper, then holder.lookAt(target))
  forwardFix() { return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...this.F), new THREE.Vector3(0, 0, 1)); }
  exportParams() { const out = {}; for (const k of Object.keys(WING_DEFAULTS)) out[k] = typeof this.p[k] === 'number' ? Math.round(this.p[k] * 1000) / 1000 : this.p[k]; return out; }
}

// Flight path from a start point to the canoe bow: glide with flap bursts,
// flare (nose up, fast strong flaps) for the last stretch, then land.
export class LandingFlight {
  constructor(start, target, opts = {}) {
    this.start = start.clone(); this.target = target.clone();
    this.duration = opts.duration || 6; this.flareAt = opts.flareAt || 0.78; this.t = 0;
    const mid = start.clone().lerp(target, 0.5); mid.y = Math.max(start.y, target.y) + (opts.arc ?? 0.8);
    mid.x += opts.curve ?? 1.2; // a gentle curve, not a straight line
    this.curve = new THREE.QuadraticBezierCurve3(this.start, mid, this.target);
    this.landed = false;
  }
  update(dt) {
    this.t = Math.min(1, this.t + dt / this.duration);
    // ease-out so the bird slows down before touching down
    const u = 1 - Math.pow(1 - this.t, 2.2);
    const pos = this.curve.getPoint(u), dir = this.curve.getTangent(Math.min(0.999, u));
    let mode = 'glide', freq = 1, pitch = 0;
    if (this.t < this.flareAt) {
      const k = this.t / this.flareAt;
      mode = (k < 0.25 || (k > 0.5 && k < 0.68)) ? 'flap' : 'glide'; // flap bursts between glides
      pitch = -6; // slightly nose down while gliding in
    } else {
      const k = (this.t - this.flareAt) / (1 - this.flareAt);
      mode = 'flare'; pitch = 10 + 30 * Math.sin(Math.min(1, k * 1.2) * Math.PI / 2); // nose up to brake
    }
    if (this.t >= 1) this.landed = true;
    return { pos, dir, pitch, mode, freq, landed: this.landed, t: this.t };
  }
}
