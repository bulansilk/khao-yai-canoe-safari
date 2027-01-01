// fairy.js — Khao Yai Canoe Safari: flower fairy that flies (no rig, vertex deform)
//
//   import { FairyAnimator, FairyFlight, SparkleTrail } from './fairy.js';
//   const fairy = new FairyAnimator(gltf.scene, { flip: false });   // model normalised, facing +Z
//   const flight = new FairyFlight(holder, { center, radius: 3, height: 1.8 });
//   const trail = new SparkleTrail(scene);
//   each frame: flight.update(dt); fairy.update(dt, flight.speed); trail.update(dt, fairy.wandWorld());
import * as THREE from 'three';

const smooth = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const D2R = Math.PI / 180;
function rotY(x, z, th, cx, cz) { const c = Math.cos(th), s = Math.sin(th), dx = x - cx, dz = z - cz; return [cx + dx * c + dz * s, cz - dx * s + dz * c]; }

export const FAIRY_DEFAULT = {
  wingStart: 0.24, // |x| / halfWidth where the wing begins (inside = body)
  wingFull: 0.42, // |x| where it moves fully
  hingeBack: 0.15, // hinge sits this far behind the body centre (fraction of depth)
  amp: 52, // degrees each wing swings backwards
  bias: 18, // wings rest slightly swept back
  freq: 3.2, // flaps per second (cruise)
  lowerLag: 0.18, // lower wing pair lags behind upper (fraction of a cycle)
  bob: 0.06, // body float in model units of height
  flip: false, // set true if the model faces -Z
};

export class FairyAnimator {
  constructor(root, opts = {}) {
    this.root = root; this.p = { ...FAIRY_DEFAULT, ...opts }; this.t = Math.random() * 3; this.mode = 'fly'; this.excite = 0;
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), box = new THREE.Box3(), v = new THREE.Vector3();
    this.parts = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      o.geometry = o.geometry.clone(); const g = o.geometry; if (!g.attributes.normal) g.computeVertexNormals();
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m); P.set([v.x, v.y, v.z], i * 3); box.expandByPoint(v); v.fromBufferAttribute(nor, i).transformDirection(m); N.set([v.x, v.y, v.z], i * 3); }
      pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
      this.parts.push({ mesh: o, m, mInv: m.clone().invert(), P, N, n, w: new Float32Array(n), upper: new Uint8Array(n) });
    });
    this.box = box; const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    this.c = c; this.hw = s.x / 2; this.H = s.y; this.D = s.z;
    this._weights();
  }
  _weights() {
    const { c, hw, H, D, p } = this, f = p.flip ? -1 : 1;
    this.hingeZ = c.z - f * D * p.hingeBack;
    // wing vertical middle: average height of wing vertices
    let sy = 0, k = 0;
    for (const pt of this.parts) for (let i = 0; i < pt.n; i++) { const ax = Math.abs(pt.P[i * 3] - c.x) / hw; if (ax > p.wingFull) { sy += pt.P[i * 3 + 1]; k++; } }
    this.wingMidY = k ? sy / k : c.y;
    for (const pt of this.parts) for (let i = 0; i < pt.n; i++) {
      const ax = Math.abs(pt.P[i * 3] - c.x) / hw;
      pt.w[i] = smooth(p.wingStart, p.wingFull, ax);
      pt.upper[i] = pt.P[i * 3 + 1] >= this.wingMidY ? 1 : 0;
    }
  }
  setParams(o) { Object.assign(this.p, o); this._weights(); }
  /** sparkle/celebrate: faster flaps for a moment */
  cheer() { this.excite = 1.5; }
  update(dt, speed = 1) {
    const p = this.p; this.excite = Math.max(0, this.excite - dt);
    const perch = this.mode === 'perch';
    // perched: slow, lazy wing breathing with a little flutter now and then
    if (perch) { this._fl = (this._fl ?? 3) - dt; if (this._fl <= 0) { this._fl = 3 + Math.random() * 4; this._flT = 0.8; } this._flT = Math.max(0, (this._flT || 0) - dt); }
    const fr = perch ? p.freq * (this._flT > 0 || this.excite > 0 ? 0.9 : 0.22) : p.freq * (this.mode === 'hover' ? 1.25 : 0.85 + 0.3 * Math.min(1, speed)) * (1 + this.excite * 0.6);
    this.t += dt * fr;
    const ph = this.t * Math.PI * 2;
    // butterfly: quick backward clap, slower open
    const wave = (x) => { const s = Math.sin(x); return s > 0 ? Math.pow(s, 0.7) : -Math.pow(-s, 1.4); };
    const ampK = perch && !(this._flT > 0 || this.excite > 0) ? 0.45 : 1;
    const aU = (p.bias + p.amp * ampK * (0.5 + 0.5 * wave(ph))) * D2R, aL = (p.bias + p.amp * ampK * (0.5 + 0.5 * wave(ph - p.lowerLag * Math.PI * 2))) * D2R * 0.85;
    this.bob = perch ? 0 : p.bob * this.H * Math.sin(ph - 0.6) * 0.5 + p.bob * this.H * 0.5 * Math.sin(this.t * 0.37 * Math.PI);
    const { c, hingeZ } = this, f = p.flip ? -1 : 1, v = new THREE.Vector3();
    for (const pt of this.parts) {
      const pa = pt.mesh.geometry.attributes.position.array, na = pt.mesh.geometry.attributes.normal.array;
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3; let x = pt.P[j], y = pt.P[j + 1], z = pt.P[j + 2], nx = pt.N[j], ny = pt.N[j + 1], nz = pt.N[j + 2];
        const w = pt.w[i];
        if (w > 0) {
          const side = x >= c.x ? 1 : -1, hx = c.x + side * this.hw * p.wingStart;
          const th = -side * f * (pt.upper[i] ? aU : aL) * w; // swing wing tip backwards (towards -Z*f)
          [x, z] = rotY(x, z, th, hx, hingeZ);
          const cs = Math.cos(th), sn = Math.sin(th), nnx = nx * cs + nz * sn, nnz = -nx * sn + nz * cs; nx = nnx; nz = nnz;
        }
        v.set(x, y, z).applyMatrix4(pt.mInv); pa[j] = v.x; pa[j + 1] = v.y; pa[j + 2] = v.z;
        v.set(nx, ny, nz).transformDirection(pt.mInv); na[j] = v.x; na[j + 1] = v.y; na[j + 2] = v.z;
      }
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.attributes.normal.needsUpdate = true;
    }
  }
  /** a point in front of the fairy at hand height (for the sparkle trail) */
  wandWorld() { const f = this.p.flip ? -1 : 1; return this.root.localToWorld(new THREE.Vector3(this.c.x + this.hw * 0.15, this.c.y + this.H * 0.1, this.c.z + f * this.D * 0.5)); }
}

/** Flies a holder group along a gentle figure path, banks into turns, sometimes hovers and spins. */
export class FairyFlight {
  constructor(holder, { center = new THREE.Vector3(), radius = 3, height = 1.8, speed = 0.5 } = {}) {
    this.h = holder; this.center = center.clone(); this.r = radius; this.y = height; this.sp = speed; this.u = 0; this.speed = 1; this.hoverT = 0; this.nextHover = 6; this.spin = 0;
    this.prev = this._at(0);
  }
  _at(u) { // lemniscate-ish loop around the house with height waves
    const x = Math.sin(u) * this.r, z = Math.sin(u * 2) * this.r * 0.45, y = this.y + Math.sin(u * 3) * 0.35;
    return new THREE.Vector3(x, y, z).add(this.center);
  }
  hoverAt() { this.hoverT = 2.5; }
  update(dt) {
    this.nextHover -= dt; if (this.nextHover <= 0) { this.hoverT = 2.2; this.nextHover = 8 + Math.random() * 5; }
    const hovering = this.hoverT > 0; this.hoverT -= dt;
    const target = hovering ? 0.08 : 1; this.speed += (target - this.speed) * Math.min(1, dt * 2.5);
    this.u += dt * this.sp * this.speed;
    const p = this._at(this.u), d = p.clone().sub(this.prev); this.prev = p.clone();
    this.h.position.copy(p);
    if (d.lengthSq() > 1e-8) {
      const yaw = Math.atan2(d.x, d.z);
      let dy = yaw - this.h.rotation.y; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      this.h.rotation.y += dy * Math.min(1, dt * 4);
      this.h.rotation.z += ((-dy * 2.2) - this.h.rotation.z) * Math.min(1, dt * 3); // bank
    }
    this.h.rotation.x += ((0.18 * this.speed) - this.h.rotation.x) * Math.min(1, dt * 3); // lean forward when flying
    return hovering ? 'hover' : 'fly';
  }
}

/** Glowing pastel sparkles that drift down behind the fairy. */
export class SparkleTrail {
  constructor(scene, max = 260) {
    this.max = max; this.n = 0; this.i = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.age = new Float32Array(max).fill(99); this.col = new Float32Array(max * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#fff'; x.fillRect(30, 4, 4, 56); x.fillRect(4, 30, 56, 4);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.12, map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false; scene.add(this.points); this.acc = 0;
    this.palette = [[1, 0.75, 0.9], [0.85, 0.75, 1], [0.7, 1, 0.9], [1, 0.95, 0.6]];
  }
  update(dt, at, rate = 60) {
    this.acc += dt * rate;
    while (this.acc > 1) {
      this.acc--; const i = this.i = (this.i + 1) % this.max, j = i * 3, c = this.palette[i % 4];
      this.pos[j] = at.x + (Math.random() - 0.5) * 0.08; this.pos[j + 1] = at.y + (Math.random() - 0.5) * 0.08; this.pos[j + 2] = at.z + (Math.random() - 0.5) * 0.08;
      this.vel[j] = (Math.random() - 0.5) * 0.2; this.vel[j + 1] = -0.15 - Math.random() * 0.2; this.vel[j + 2] = (Math.random() - 0.5) * 0.2;
      this.age[i] = 0; this.col.set(c, j);
    }
    for (let i = 0; i < this.max; i++) {
      const j = i * 3; if (this.age[i] > 1.6) { this.pos[j + 1] = -999; continue; }
      this.age[i] += dt; const k = 1 - this.age[i] / 1.6, tw = 0.6 + 0.4 * Math.sin(this.age[i] * 25 + i);
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const c = this.palette[i % 4]; this.col[j] = c[0] * k * tw; this.col[j + 1] = c[1] * k * tw; this.col[j + 2] = c[2] * k * tw;
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.color.needsUpdate = true;
  }
}
