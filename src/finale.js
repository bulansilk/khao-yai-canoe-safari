// finale.js — Khao Yai Canoe Safari
// Finish checkpoint (back at the pier): the whole herd in one scene, every animal moving,
// arranged so tourists get a well-framed photo WITH the animals.
//
//  - 3 formations (photo layouts) that leave the lower centre free for people:
//      'water_party'  ปาร์ตี้เล่นน้ำ   : mother elephant sprays an arch of water over the people
//      'curtain_call' ยืนเรียงต้อนรับ : everyone faces the camera like a group photo
//      'wild_bank'    ริมตลิ่งธรรมชาติ: diagonal line from front-left to back-right (depth)
//  - 2 styles: 'cute' / 'real' (same layout, different model files + small size boosts for cute)
//  - Layers: back animals = layer 0, front animals/props = layer 1. Draw people between them
//    (see PhotoCompositor) so animals never cover faces but still frame the group.
//  - Approach: setDistance(metres) -> the herd pops in one by one as the canoe nears the pier.
//  - photoMoment(): every animal does its best pose at the same time (spray, wave, wings open...)
//
// Uses the existing animators: drink.js, elephant.js, wings.js, tiger.js
//
//   import { HerdScene, PhotoCompositor, FINALE_FILES, normalize } from './anim/finale.js';
//   const herd = new HerdScene(models, { style: 'cute', formation: 'water_party' });
//   scene.add(herd.group);
//   herd.setDistance(gpsMetresToPier);       // every GPS update
//   herd.update(dt, camera);                 // every frame
//   await herd.photoMoment();                // resolves at the peak pose -> take the photo now
import * as THREE from 'three';
import { QuadrupedAnimator } from './drink.js';
import { ElephantAnimator } from './elephant.js';
import { WingFlapper, LandingFlight, HEKZGO_FLY } from './wings.js';
import { TigerScene } from './tiger.js';

const D2R = Math.PI / 180;
const smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
function rot(x, y, z, kx, ky, kz, th, out) {
  const c = Math.cos(th), s = Math.sin(th), d = (kx * x + ky * y + kz * z) * (1 - c);
  out[0] = x * c + (ky * z - kz * y) * s + kx * d;
  out[1] = y * c + (kz * x - kx * z) * s + ky * d;
  out[2] = z * c + (kx * y - ky * x) * s + kz * d;
}

// ---------------------------------------------------------------------------
// Files and sizes
// ---------------------------------------------------------------------------
export const FINALE_FILES = {
  cute: {
    mom: 'elephant_mom_cute.glb', calf: 'elephant_cute.glb', gaur: 'gaur_cute.glb', deer: 'deer_cute.glb',
    takong: 'takong_cute.glb', macaque: 'macaque_grooming_cute.glb', gibbon: 'gibbon_cute.glb',
    tiger: 'tiger_cute.glb', tigerSleep: 'tiger_sleep_cute.glb', tigerAlert: 'tiger_alert_cute.glb',
    bird: 'hekzgo.glb', birdFly: 'hekzgo_fly.glb', banana: 'wild_banana.glb',
  },
  real: {
    mom: 'elephant_real.glb', calf: 'elephant_calf_real.glb', gaur: 'gaur_real.glb', deer: 'deer_real.glb',
    takong: 'takong_real.glb', macaque: 'macaque_grooming_real.glb', gibbon: 'gibbon_real.glb',
    tiger: 'tiger_real.glb', tigerSleep: 'tiger_sleep_real.glb', tigerAlert: 'tiger_alert_real.glb',
    bird: 'hornbill_real.glb', birdFly: 'hornbill_real_fly.glb', banana: 'wild_banana.glb',
  },
};

// height in metres (takong: body+tail length, birdFly: wingspan). Real-life-ish sizes.
export const SIZES = { mom: 2.6, calf: 1.15, gaur: 1.8, deer: 1.35, takong: 0.95, macaque: 0.62, gibbon: 0.95, tiger: 1.0, bird: 0.6, birdFly: 1.5, banana: 3.2 };
// cute style: small animals a bit bigger so they read well in the photo
export const CUTE_BOOST = { takong: 1.35, macaque: 1.35, gibbon: 1.25, bird: 1.3, birdFly: 1.2, tiger: 1.1, calf: 1.1 };

export const FORMATION_NAMES = { water_party: 'ปาร์ตี้เล่นน้ำ', curtain_call: 'ยืนเรียงต้อนรับ', wild_bank: 'ริมตลิ่งธรรมชาติ' };

/** Put a loaded GLB scene at the origin (bottom-centre) and scale it to `size` metres. Call once, before animators. */
export function normalize(root, size, by = 'height') {
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  for (const ch of root.children) { ch.position.x -= c.x; ch.position.y -= box.min.y; ch.position.z -= c.z; }
  const ref = by === 'span' ? Math.max(s.x, s.z) : s.y;
  root.scale.setScalar(size / (ref || 1));
  root.updateMatrixWorld(true);
  return root;
}

// ---------------------------------------------------------------------------
// Formations. Coordinates in metres, relative to the photo camera:
//   camera at (0, 1.35, 0) looking along +Z. x right, y up.
//   People are drawn in the lower-centre ~45% of the frame (PhotoCompositor), so
//   animals sit above/behind and at the sides. look: point (x,z) the animal faces, or 'cam'.
// ---------------------------------------------------------------------------
export const FORMATIONS = {
  water_party: {
    camera: { pos: [0, 1.35, 0], look: [0, 0, 10], fov: 66 },
    actors: {
      mom:     { p: [-1.9, 0, 8.0], look: [2.2, 5], sink: 0.3, water: true, mode: 'water', hl: 'sprayForward' },
      calfA:   { p: [2.0, 0, 6.6], look: [-0.5, 8.5], sink: 0.25, water: true, mode: 'calf' },
      calfB:   { p: [0.9, 0, 9.6], look: [2.0, 6.6], sink: 0.28, water: true, mode: 'calf' },
      deer:    { p: [-0.9, 0, 11.6], look: [-3, 8], sink: 0.2, water: true },
      gaur:    { p: [3.3, 0.25, 12.2], look: [1, 8] },
      tiger:   { p: [2.0, 0.25, 14.2], look: 'cam' },
      gibbon:  { p: [-2.35, 2.2, 6.6], look: 'cam', prop: 'tree' },
      takong:  { p: [-1.45, 0.26, 4.6], look: [1, 2], layer: 'front', prop: 'log' },
      macaque: { p: [1.5, 0.22, 4.7], look: 'cam', layer: 'front', prop: 'rock' },
      bird:    { p: [-1.0, 2.05, 4.4], look: [1, 0], layer: 'front', prop: 'branchL' },
    },
    banana: [[-4.6, 0.25, 12.5], [4.7, 0.25, 12.5], [0.2, 0.25, 15]],
  },
  curtain_call: {
    camera: { pos: [0, 1.35, 0], look: [0, 0, 10], fov: 66 },
    actors: {
      mom:     { p: [0, 0, 9.5], look: 'cam', sink: 0.3, water: true, mode: 'water', hl: 'salute' },
      calfA:   { p: [-2.3, 0, 8.0], look: [-0.8, 0], sink: 0.25, water: true, mode: 'calf', hl: 'arch' },
      calfB:   { p: [2.3, 0, 8.0], look: [0.8, 0], sink: 0.25, water: true, mode: 'calf', hl: 'arch' },
      gaur:    { p: [-3.6, 0.25, 10.6], look: [-1, 0] },
      deer:    { p: [3.6, 0.25, 10.4], look: [1, 0] },
      tiger:   { p: [1.3, 0.25, 12.0], look: 'cam' },
      gibbon:  { p: [-2.05, 2.35, 6.3], look: 'cam', prop: 'tree' },
      takong:  { p: [-1.45, 0.26, 4.6], look: [0.6, 0], layer: 'front', prop: 'log' },
      macaque: { p: [1.55, 0.22, 4.7], look: 'cam', layer: 'front', prop: 'rock' },
      bird:    { p: [0, 2.55, 5.0], look: 'cam', layer: 'front', prop: 'branchTop' },
    },
    banana: [[-4.6, 0.25, 12.5], [4.6, 0.25, 12.5]],
  },
  wild_bank: {
    camera: { pos: [0, 1.35, 0], look: [0, 0, 10], fov: 66 },
    actors: {
      takong:  { p: [-1.45, 0.26, 4.5], look: [1, 6], layer: 'front', prop: 'log' },
      macaque: { p: [-1.95, 0.22, 6.0], look: 'cam', prop: 'rock' },
      deer:    { p: [-2.5, 0, 7.8], look: [0, 10.5], sink: 0.2, water: true },
      gaur:    { p: [-1.3, 0.25, 10.4], look: [2, 8] },
      mom:     { p: [1.9, 0, 8.8], look: [-1, 6], sink: 0.3, water: true, mode: 'water', hl: 'sprayForward' },
      calfA:   { p: [0.7, 0, 7.4], look: [2.6, 7.8], sink: 0.25, water: true, mode: 'calf' },
      calfB:   { p: [2.6, 0, 7.4], look: [0.7, 7.4], sink: 0.25, water: true, mode: 'calf' },
      tiger:   { p: [-3.5, 0.25, 13.5], look: 'cam' },
      gibbon:  { p: [2.3, 2.2, 6.0], look: 'cam', prop: 'tree' },
      bird:    { p: [1.15, 1.85, 4.4], look: [-1, 0], layer: 'front', prop: 'branchR' },
    },
    banana: [[-4.8, 0.25, 13], [4.8, 0.25, 13.5], [0.6, 0.25, 15.5]],
  },
};

// The photo camera looks along +Z, so three.js puts +X on the LEFT of the picture.
// Formations above are written with x = screen-right; mirror them once here.
for (const F of Object.values(FORMATIONS)) {
  F.camera.pos[0] *= -1; F.camera.look[0] *= -1;
  for (const a of Object.values(F.actors)) { a.p[0] *= -1; if (Array.isArray(a.look)) a.look[0] *= -1; }
  for (const b of F.banana || []) b[0] *= -1;
}

// order in which animals appear when the canoe comes close
const REVEAL_ORDER = ['mom', 'calfA', 'calfB', 'gaur', 'deer', 'takong', 'macaque', 'gibbon', 'tiger'];

// ---------------------------------------------------------------------------
// Water effects: splash droplets, sparkles (cute), ripple rings
// ---------------------------------------------------------------------------
export class WaterFX {
  constructor(max = 900) {
    this.group = new THREE.Group();
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3); this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const tex = WaterFX._dot();
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.09, map: tex, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.rings = [];
    const rg = new THREE.RingGeometry(0.86, 1, 48); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false; m.userData = { t: 0, dur: 1, size: 1 }; this.group.add(m); this.rings.push(m);
    }
    this.waterY = 0;
  }
  static _dot() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  }
  setLayer(l) { this.group.traverse((o) => o.layers.set(l)); }
  /** pos, dir: THREE.Vector3 (local to this.group's parent space) */
  emit(pos, dir, count, speed, spread, color = [0.75, 0.9, 1], life = 1.1, grav = 9.8) {
    for (let k = 0; k < count; k++) {
      let i = this.n < this.max ? this.n++ : (Math.random() * this.max) | 0;
      const j = i * 3;
      this.pos[j] = pos.x + rnd(-0.04, 0.04); this.pos[j + 1] = pos.y + rnd(-0.04, 0.04); this.pos[j + 2] = pos.z + rnd(-0.04, 0.04);
      const sp = speed * rnd(0.7, 1.15);
      this.vel[j] = (dir.x + rnd(-spread, spread)) * sp; this.vel[j + 1] = (dir.y + rnd(-spread, spread)) * sp; this.vel[j + 2] = (dir.z + rnd(-spread, spread)) * sp;
      this.col[j] = color[0]; this.col[j + 1] = color[1]; this.col[j + 2] = color[2];
      this.life[i] = life * rnd(0.7, 1.2); this.age[i] = 0; this.grav[i] = grav;
    }
  }
  splash(pos, n = 30, up = 2.6) { this.emit(pos, new THREE.Vector3(0, 1, 0), n, up, 0.55); this.ripple(pos, 0.5, 1.2); }
  sparkle(center, radius = 3, n = 60) {
    for (let k = 0; k < n; k++) {
      const p = center.clone().add(new THREE.Vector3(rnd(-radius, radius), rnd(-0.4, radius * 0.6), rnd(-radius * 0.4, radius * 0.4)));
      this.emit(p, new THREE.Vector3(0, 1, 0), 1, 0.35, 0.6, Math.random() < 0.5 ? [1, 0.85, 0.35] : [1, 0.6, 0.85], 1.6, 0.3);
    }
  }
  ripple(pos, size = 0.8, dur = 1.6) {
    const r = this.rings.find((m) => !m.visible) || this.rings[(Math.random() * this.rings.length) | 0];
    r.visible = true; r.position.set(pos.x, this.waterY + 0.01, pos.z); r.userData = { t: 0, dur, size };
  }
  update(dt) {
    const P = this.pos, V = this.vel;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      if (this.age[i] >= this.life[i]) { P[j + 1] = -999; continue; }
      this.age[i] += dt; V[j + 1] -= this.grav[i] * dt;
      P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
      if (P[j + 1] < this.waterY && V[j + 1] < 0) { // hit the water
        if (Math.random() < 0.04) this.ripple(new THREE.Vector3(P[j], 0, P[j + 2]), 0.25, 0.9);
        this.age[i] = this.life[i];
      }
      const fade = 1 - smooth(0.6, 1, this.age[i] / this.life[i]);
      if (fade < 0.02) P[j + 1] = -999;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.n);
    for (const r of this.rings) {
      if (!r.visible) continue;
      const u = r.userData; u.t += dt; const k = u.t / u.dur;
      if (k >= 1) { r.visible = false; continue; }
      const s = u.size * (0.3 + 1.2 * k); r.scale.set(s, 1, s); r.material.opacity = 0.55 * (1 - k);
    }
  }
}

// ---------------------------------------------------------------------------
// Small generic deformer for the animals without a dedicated animator:
// water dragon (head bob display), macaque mother grooming, gibbon (wave), perched bird.
// ---------------------------------------------------------------------------
export class PartAnimator {
  /** cfg: { kind: 'lizard'|'groom'|'gibbon'|'perch', flip, upright } */
  constructor(root, cfg = {}) {
    this.root = root; this.cfg = cfg; this.kind = cfg.kind || 'lizard';
    this.pose = { hp: 0, hy: 0, ty: 0, arm: 0, breathe: 0 };
    this._t = 0; this._o = [0, 0, 0]; this._ev = 0; this._next = rnd(1, 3); this._hl = 0;
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), box = new THREE.Box3(), v = new THREE.Vector3();
    this.parts = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      o.geometry = o.geometry.clone(); const g = o.geometry; if (!g.attributes.normal) g.computeVertexNormals();
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), mInv = m.clone().invert();
      const nm = new THREE.Matrix3().getNormalMatrix(m), nmInv = new THREE.Matrix3().getNormalMatrix(mInv);
      const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m); P.set([v.x, v.y, v.z], i * 3); box.expandByPoint(v);
        v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], i * 3);
      }
      o.material = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : o.material.clone();
      pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage);
      this.parts.push({ mesh: o, mInv, nmInv, P, N, n, wH: new Float32Array(n), wT: new Float32Array(n), wA: new Float32Array(n), wB: new Float32Array(n), C: new Float32Array(n) });
    });
    this.box = box; const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const upright = cfg.upright ?? (this.kind === 'groom' || this.kind === 'gibbon');
    // axes
    let la, sign;
    if (upright) { la = 2; sign = cfg.flip ? -1 : 1; } // Meshy models face +Z
    else {
      la = s.x >= s.z ? 0 : 2;
      const lo = box.min.getComponent(la), L = s.getComponent(la); let tLo = -1e9, tHi = -1e9;
      for (const pt of this.parts) for (let i = 0; i < pt.n; i++) { const a = (pt.P[i * 3 + la] - lo) / L, y = pt.P[i * 3 + 1]; if (a < 0.2 && y > tLo) tLo = y; if (a > 0.8 && y > tHi) tHi = y; }
      sign = (tLo > tHi ? -1 : 1) * (cfg.flip ? -1 : 1);
    }
    const lat = la === 0 ? 2 : 0;
    this.F = [0, 0, 0]; this.F[la] = sign; this.U = [0, 1, 0];
    this.K = [0, 0, 0]; this.K[lat] = la === 0 ? -sign : sign; // lateral axis: K = F x U  -> pitch axis
    const L = s.getComponent(la), H = s.y, W = s.getComponent(lat) / 2 || 1;
    const lo = box.min.getComponent(la), hi = box.max.getComponent(la), cl = c.getComponent(lat), y0 = box.min.y;
    this.groundY = y0; this.H = H;
    const pt3 = (t, y, l = 0) => { const q = [0, 0, 0]; q[la] = sign > 0 ? lo + t * L : hi - t * L; q[1] = y0 + y * H; q[lat] = cl + l * W; return q; };
    const k = this.kind;
    // pivots
    if (k === 'lizard') { this.hPiv = pt3(0.76, 0.45); this.tPiv = pt3(0.42, 0.3); }
    else if (k === 'perch') { this.hPiv = pt3(0.62, 0.62); this.tPiv = pt3(0.2, 0.4); }
    else if (k === 'groom') { this.hPiv = pt3(0.5, 0.7); }
    else if (k === 'gibbon') { this.hPiv = pt3(0.5, 0.82); this.aPiv = pt3(0.5, 0.76, 0.32); }
    for (const pt of this.parts) {
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3, a = pt.P[j + la], t = sign > 0 ? (a - lo) / L : (hi - a) / L, y = (pt.P[j + 1] - y0) / H, l = (pt.P[j + lat] - cl) / W;
        if (k === 'lizard') { pt.wH[i] = smooth(0.74, 0.84, t); const tw = 1 - smooth(0.32, 0.46, t); pt.wT[i] = tw; pt.C[i] = clamp01((0.42 - t) / 0.42); pt.wB[i] = smooth(0.4, 0.5, t) * (1 - smooth(0.7, 0.78, t)); }
        else if (k === 'perch') { pt.wH[i] = smooth(0.6, 0.7, t) * smooth(0.5, 0.62, y); pt.wB[i] = 1 - smooth(0.6, 0.7, t); }
        else if (k === 'groom') { pt.wH[i] = smooth(0.66, 0.76, y) * (1 - smooth(0.55, 0.75, Math.abs(l))); pt.wB[i] = smooth(0.15, 0.4, y) * (1 - smooth(0.6, 0.7, y)); }
        else if (k === 'gibbon') {
          pt.wA[i] = smooth(0.3, 0.42, l) * (1 - smooth(0.8, 0.88, y));
          pt.wH[i] = pt.wA[i] > 0.01 ? 0 : smooth(0.8, 0.86, y);
          pt.wB[i] = smooth(0.35, 0.5, y) * (1 - smooth(0.7, 0.8, y)) * (1 - pt.wA[i]);
        }
      }
    }
  }
  /** trigger the photo pose */
  highlight() { this._hl = 1.8; }
  update(dt) {
    this._t += dt; const t = this._t, p = this.pose, k = this.kind; this._next -= dt;
    const hl = this._hl > 0; if (hl) this._hl -= dt;
    if (k === 'lizard') {
      // water dragon display: 3 quick head bobs every few seconds, slow tail sway, breathing
      if (this._next <= 0) { this._ev = 1.2; this._next = rnd(3, 6); }
      if (hl && this._ev <= 0) this._ev = 1.2;
      if (this._ev > 0) { this._ev -= dt; p.hp = -14 * Math.abs(Math.sin((1.2 - this._ev) * Math.PI * 2.5)); this.bob = 0.04 * Math.abs(Math.sin((1.2 - this._ev) * Math.PI * 2.5)); }
      else { p.hp *= 0.9; this.bob = (this.bob || 0) * 0.9; }
      p.ty = 9 * Math.sin(t * 0.9) + 4 * Math.sin(t * 2.1); p.breathe = 0.03 * Math.sin(t * 2.2);
      p.hy = lerp(p.hy, hl ? 20 : 10 * Math.sin(t * 0.35), Math.min(1, dt * 2));
    } else if (k === 'groom') {
      // mother picks through the baby's fur: small fast nods, now and then looks around
      if (hl) { p.hp = lerp(p.hp, -14, dt * 6); p.hy = lerp(p.hy, 0, dt * 6); }
      else {
        const look = (t % 9) > 7; p.hp = look ? lerp(p.hp, -6, dt * 4) : 12 + 5 * Math.sin(t * 5.2);
        p.hy = look ? lerp(p.hy, 22 * Math.sin(t * 0.7), dt * 3) : lerp(p.hy, 0, dt * 3);
      }
      p.breathe = 0.02 * Math.sin(t * 1.7);
    } else if (k === 'gibbon') {
      if (hl) { p.arm = lerp(p.arm, 145, dt * 7); this.wave = 18 * Math.sin(t * 9); p.hy = lerp(p.hy, 0, dt * 5); }
      else { p.arm = lerp(p.arm, 12 + 6 * Math.sin(t * 1.3), dt * 3); this.wave = 0; p.hy = 25 * Math.sin(t * 0.45); }
      p.hp = 6 * Math.sin(t * 0.8); p.breathe = 0.025 * Math.sin(t * 2.0);
    } else if (k === 'perch') {
      // bird: snappy head turns, gentle bob
      if (this._next <= 0) { this._hyT = rnd(-40, 40); this._next = rnd(0.8, 2.2); }
      p.hy = lerp(p.hy, hl ? 0 : (this._hyT || 0), Math.min(1, dt * 10)); p.hp = 4 * Math.sin(t * 1.6); p.breathe = 0.02 * Math.sin(t * 2.4);
    }
    this._apply();
  }
  _apply() {
    const { pose: p, F, U, K, hPiv, tPiv, aPiv, groundY } = this, o = this._o, v = new THREE.Vector3();
    const hp = p.hp * D2R, hy = p.hy * D2R, ty = p.ty * D2R, arm = ((p.arm || 0) + (this.wave || 0)) * D2R;
    for (const pt of this.parts) {
      const pa = pt.mesh.geometry.attributes.position.array, na = pt.mesh.geometry.attributes.normal.array;
      for (let i = 0; i < pt.n; i++) {
        const j = i * 3; let x = pt.P[j], y = pt.P[j + 1], z = pt.P[j + 2], nx = pt.N[j], ny = pt.N[j + 1], nz = pt.N[j + 2];
        const wb = pt.wB[i]; if (wb > 0 && p.breathe) y = groundY + (y - groundY) * (1 + p.breathe * wb * 0.5);
        const wa = pt.wA[i];
        if (wa > 0 && aPiv) { // arm raises sideways: rotate around the forward axis at the shoulder
          const th = -arm * wa;
          rot(x - aPiv[0], y - aPiv[1], z - aPiv[2], F[0], F[1], F[2], th, o); x = o[0] + aPiv[0]; y = o[1] + aPiv[1]; z = o[2] + aPiv[2];
          rot(nx, ny, nz, F[0], F[1], F[2], th, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        const wt = pt.wT[i];
        if (wt > 0 && tPiv) { const th = ty * wt * (0.4 + pt.C[i]);
          rot(x - tPiv[0], y - tPiv[1], z - tPiv[2], 0, 1, 0, th, o); x = o[0] + tPiv[0]; y = o[1] + tPiv[1]; z = o[2] + tPiv[2];
          rot(nx, ny, nz, 0, 1, 0, th, o); nx = o[0]; ny = o[1]; nz = o[2]; }
        const wh = pt.wH[i];
        if (wh > 0 && hPiv) {
          rot(x - hPiv[0], y - hPiv[1], z - hPiv[2], K[0], K[1], K[2], hp * wh, o); rot(o[0], o[1], o[2], 0, 1, 0, hy * wh, o);
          x = o[0] + hPiv[0]; y = o[1] + hPiv[1]; z = o[2] + hPiv[2];
          rot(nx, ny, nz, K[0], K[1], K[2], hp * wh, o); rot(o[0], o[1], o[2], 0, 1, 0, hy * wh, o); nx = o[0]; ny = o[1]; nz = o[2];
        }
        v.set(x, y, z).applyMatrix4(pt.mInv); pa[j] = v.x; pa[j + 1] = v.y; pa[j + 2] = v.z;
        v.set(nx, ny, nz).applyMatrix3(pt.nmInv).normalize(); na[j] = v.x; na[j + 1] = v.y; na[j + 2] = v.z;
      }
      pt.mesh.geometry.attributes.position.needsUpdate = true; pt.mesh.geometry.attributes.normal.needsUpdate = true;
      pt.mesh.geometry.computeBoundingSphere();
    }
  }
}

// ---------------------------------------------------------------------------
// Simple procedural props (work in both styles; swap for GLB props later if wanted)
// ---------------------------------------------------------------------------
function makeProp(kind, style, side = 1) {
  const cute = style === 'cute';
  const wood = new THREE.MeshStandardMaterial({ color: cute ? 0x9a6a3e : 0x5a4530, roughness: 0.9 });
  const moss = new THREE.MeshStandardMaterial({ color: cute ? 0x7cc46a : 0x4d6b35, roughness: 1 });
  const leaf = new THREE.MeshStandardMaterial({ color: cute ? 0x5fbf5a : 0x3d6b30, roughness: 0.8, side: THREE.DoubleSide });
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  if (kind === 'log') {
    add(new THREE.CylinderGeometry(0.14, 0.17, 1.15, 14), wood, 0, 0.12, 0, 0, 0.3, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.12, 0.17, 0.02, 14), moss, 0.1, 0.27, 0.05, 0, 0, 0).scale.set(3, 1, 1.2);
  } else if (kind === 'rock') {
    const r = add(new THREE.DodecahedronGeometry(0.42, 1), new THREE.MeshStandardMaterial({ color: cute ? 0xa9a9b8 : 0x6f6a62, roughness: 1, flatShading: !cute }), 0, 0.02, 0); r.scale.set(1.2, 0.5, 1);
    add(new THREE.SphereGeometry(0.2, 10, 8), moss, -0.2, 0.18, 0.1).scale.set(1.4, 0.35, 1);
  } else if (kind === 'tree') {
    const o = side * 0.9; // trunk on the outer side of the picture, branch reaches in
    add(new THREE.CylinderGeometry(0.14, 0.22, 6, 12), wood, o, 0, 0.3);
    add(new THREE.CylinderGeometry(0.06, 0.09, 1.3, 8), wood, o * 0.5, -0.02, 0.1, 0, 0, Math.PI / 2 - side * 0.12); // branch the animal stands on
    for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(rnd(0.6, 0.95), 12, 10), leaf, o + rnd(-0.6, 0.9) * side, rnd(1.3, 2.4), 0.3 + rnd(-0.4, 0.5));
  } else if (kind === 'branchL' || kind === 'branchR' || kind === 'branchTop') {
    const s = kind === 'branchR' ? 1 : -1;
    if (kind === 'branchTop') { add(new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10), wood, 0, -0.02, 0, 0, 0, Math.PI / 2); }
    else add(new THREE.CylinderGeometry(0.05, 0.09, 1.9, 10), wood, s * 0.75, -0.06, 0, 0, 0, Math.PI / 2 + s * 0.12);
    for (let i = 0; i < 7; i++) {
      const lf = add(new THREE.PlaneGeometry(0.34, 0.16), leaf, (kind === 'branchTop' ? rnd(-1.7, 1.7) : s * rnd(0.4, 1.7)), rnd(-0.1, 0.12), rnd(-0.1, 0.1), rnd(-1, 1), rnd(0, 3), rnd(-0.6, 0.6));
      lf.position.y -= 0.04;
    }
  }
  return g;
}

function makeBanana(style) {
  const cute = style === 'cute';
  const g = new THREE.Group(), trunk = new THREE.MeshStandardMaterial({ color: cute ? 0x8fb35a : 0x5e7a3c });
  const leaf = new THREE.MeshStandardMaterial({ color: cute ? 0x4fb25a : 0x3f7a34, side: THREE.DoubleSide });
  for (let s = 0; s < 3; s++) {
    const st = new THREE.Group(); st.position.set(rnd(-0.5, 0.5), 0, rnd(-0.4, 0.4)); const h = rnd(1.8, 2.6);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, h, 8), trunk); t.position.y = h / 2; st.add(t);
    for (let i = 0; i < 6; i++) {
      const lf = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.9, 1, 6), leaf);
      const pv = new THREE.Group(); pv.position.y = h; pv.rotation.y = (i / 6) * Math.PI * 2 + rnd(-0.3, 0.3);
      lf.position.set(0, 0.85, 0); const arm = new THREE.Group(); arm.rotation.x = rnd(0.7, 1.2); arm.add(lf); pv.add(arm); st.add(pv);
      const pa = lf.geometry.attributes.position; for (let k = 0; k < pa.count; k++) { const yy = pa.getY(k); pa.setZ(k, -0.12 * (yy + 0.95) * (yy + 0.95)); }
      lf.geometry.computeVertexNormals();
    }
    g.add(st);
  }
  return g;
}

let _shadowTex = null;
function blobShadow(radius, opacity = 0.35) {
  if (!_shadowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,0.9)'); g.addColorStop(0.5, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); _shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: _shadowTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.scale.set(radius * 2, radius * 1.4, 1); m.renderOrder = -1; m.userData.isShadow = true;
  return m;
}

// ---------------------------------------------------------------------------
// One animal in the scene
// ---------------------------------------------------------------------------
class Actor {
  constructor(id, root, style) {
    this.id = id; this.root = root; this.style = style;
    this.holder = new THREE.Group(); this.face = new THREE.Group(); this.holder.add(this.face); this.face.add(root);
    this.holder.name = 'actor_' + id;
    this.k = 0; this.revealT = -1; this.visible = false; this.layer = 0; this.prop = null;
    this.base = new THREE.Vector3(); this.from = new THREE.Vector3(); this.yaw = 0; this.yawFrom = 0; this.moveT = 1;
    this.sink = 0; this.water = false; this._rip = rnd(0, 2); this.anim = null; this.mats = [];
  }
  setForward(F) { this.face.rotation.y = -Math.atan2(F[0], F[2]); }
  addShadow() {
    this.holder.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(this.face), sz = b.getSize(new THREE.Vector3());
    this.shadow = blobShadow(Math.max(sz.x, sz.z) * 0.42); this.shadow.position.y = 0.01; this.holder.add(this.shadow);
  }
  collectMats() { this.mats = []; this.holder.traverse((o) => { if (o.isMesh && !o.userData.isShadow) for (const m of [].concat(o.material)) { this.mats.push(m); m.userData.opaque = !m.transparent; } }); }
  setLayer(l) { this.layer = l; this.holder.traverse((o) => o.layers.set(l)); if (this.prop) this.prop.traverse((o) => o.layers.set(l)); }
  setOpacity(a) {
    for (const m of this.mats) { const t = a < 0.999 || !m.userData.opaque; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = a; m.depthWrite = a > 0.98; }
  }
}

// ---------------------------------------------------------------------------
// The herd
// ---------------------------------------------------------------------------
export class HerdScene {
  /**
   * models: { mom, calf, calfB?, gaur, deer, takong, macaque, gibbon, tiger, tigerSleep, tigerAlert, bird, birdFly, banana }
   *   THREE.Object3D roots (gltf.scene). Missing keys are skipped. Pass a separate clone for calfB,
   *   otherwise one is made with SkeletonUtils-free .clone(true).
   * opts: { style: 'cute'|'real', formation, waterY: 0 }
   */
  constructor(models, opts = {}) {
    this.style = opts.style || 'cute'; this.formationName = opts.formation || 'water_party';
    this.group = new THREE.Group(); this.group.name = 'HerdScene';
    this.fx = new WaterFX(); this.group.add(this.fx.group);
    this.waterY = opts.waterY ?? 0; this.fx.waterY = this.waterY;
    this.waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); // clips the parts of in-water animals below the surface
    this.actors = {}; this.props = []; this.bananas = [];
    this.distance = Infinity; this.revealing = false; this.revealClock = 0; this.allIn = false;
    this.onReveal = null; this.onStage = null; this.onSpray = null; // hooks for sounds
    this._time = 0; this._bird = null;
    const boost = (k) => (this.style === 'cute' ? CUTE_BOOST[k] || 1 : 1);
    const m = { ...models };
    if (m.calf && !m.calfB) m.calfB = m.calf.clone(true);
    const mk = (id, key, size) => { if (!m[key]) return null; normalize(m[key], size * boost(key === 'calfB' ? 'calf' : key), key === 'takong' ? 'span' : 'height'); const a = new Actor(id, m[key], this.style); this.actors[id] = a; this.group.add(a.holder); return a; };
    // elephants
    for (const [id, key, size] of [['mom', 'mom', SIZES.mom], ['calfA', 'calf', SIZES.calf], ['calfB', 'calfB', SIZES.calf]]) {
      const a = mk(id, key, size); if (!a) continue;
      a.anim = new ElephantAnimator(a.root); a.setForward(a.anim.F);
      a.anim.onSpray = (tip, dir, s = 1) => { const lt = this.group.worldToLocal(tip.clone()); const ld = dir.clone().transformDirection(new THREE.Matrix4().copy(this.group.matrixWorld).invert()); this.fx.emit(lt, ld.add(new THREE.Vector3(0, 0.15, 0)).normalize(), Math.round(5 * s), 5.5 * (id === 'mom' ? 1 : 0.7), 0.12); };
      a.anim.onDip = (tip) => { const lt = this.group.worldToLocal(tip.clone()); this.fx.splash(new THREE.Vector3(lt.x, this.waterY, lt.z), 10, 1.4); };
    }
    for (const id of ['gaur', 'deer']) {
      const a = mk(id, id, SIZES[id]); if (!a) continue;
      a.anim = new QuadrupedAnimator(a.root, id === 'deer' ? { maxPitch: 55, neckStart: 0.68, sips: 3 } : {}); a.setForward(a.anim.F);
      a.anim.onSip = (mz) => { const lt = this.group.worldToLocal(mz.clone()); this.fx.ripple(new THREE.Vector3(lt.x, 0, lt.z), 0.35, 1.3); };
      a._splashT = rnd(2, 5);
    }
    const kinds = { takong: 'lizard', macaque: 'groom', gibbon: 'gibbon', bird: 'perch' };
    for (const id of Object.keys(kinds)) {
      const a = mk(id, id, SIZES[id]); if (!a) continue;
      a.anim = new PartAnimator(a.root, { kind: kinds[id] }); a.setForward(a.anim.F);
    }
    if (m.tiger && m.tigerSleep && m.tigerAlert) {
      normalize(m.tiger, SIZES.tiger * boost('tiger'));
      const tb = new THREE.Box3().setFromObject(m.tiger).getSize(new THREE.Vector3()), tl = Math.max(tb.x, tb.z);
      normalize(m.tigerSleep, tl, 'span'); normalize(m.tigerAlert, tl, 'span');
      const ts = new TigerScene(m.tiger, m.tigerSleep, m.tigerAlert, { from: new THREE.Vector3(2.5, 0, 2.5), to: new THREE.Vector3(0, 0, 0) });
      const a = new Actor('tiger', ts.group, this.style); a.anim = ts; a.tiger = true;
      this.actors.tiger = a; this.group.add(a.holder);
    }
    // flying bird for the arrival
    if (m.birdFly) {
      normalize(m.birdFly, SIZES.birdFly * boost('birdFly'), 'span');
      const fly = new THREE.Group(), face = new THREE.Group(); fly.add(face); face.add(m.birdFly);
      const wings = new WingFlapper(m.birdFly, this.style === 'cute' ? HEKZGO_FLY : {}); face.quaternion.copy(wings.forwardFix());
      fly.visible = false; this.group.add(fly); this._fly = { holder: fly, wings, flight: null };
    }
    // bananas
    for (let i = 0; i < 3; i++) {
      const b = m.banana ? (i === 0 ? m.banana : m.banana.clone(true)) : makeBanana(this.style);
      if (m.banana) normalize(b, SIZES.banana * rnd(0.85, 1.1));
      b.visible = false; this.group.add(b); this.bananas.push(b);
    }
    for (const a of Object.values(this.actors)) {
      if (!['gibbon', 'bird'].includes(a.id)) a.addShadow();
      a.collectMats();
      for (const mt of a.mats) { mt.clippingPlanes = [this.waterPlane]; mt.clipShadows = true; }
      a.holder.visible = false;
    }
    this.setFormation(this.formationName, { instant: true });
  }

  get formation() { return FORMATIONS[this.formationName]; }

  /** switch photo layout. animate=true glides animals to their new spots */
  setFormation(name, { instant = false } = {}) {
    if (!FORMATIONS[name]) return;
    this.formationName = name; const F = FORMATIONS[name];
    for (const p of this.props) p.parent && p.parent.remove(p); this.props = [];
    for (const [id, a] of Object.entries(this.actors)) {
      const c = F.actors[id]; if (!c) { a.holder.visible = false; continue; }
      a.from.copy(a.holder.position); a.yawFrom = a.holder.rotation.y;
      a.base.set(c.p[0], c.p[1], c.p[2]); a.sink = c.sink || 0; a.water = !!c.water;
      const look = c.look === 'cam' ? [F.camera.pos[0], F.camera.pos[2]] : c.look;
      a.yaw = Math.atan2(look[0] - c.p[0], look[1] - c.p[2]);
      a.hl = c.hl; a.moveT = instant ? 1 : 0;
      if (a.anim && c.mode && a.anim.setMode && a.anim.mode !== c.mode) a.anim.setMode(c.mode);
      if (a.tiger) { a.anim.from.set(0, 0, 0); a.anim.to.set(0, 0, 0.001); }
      a.setLayer(c.layer === 'front' ? 1 : 0);
      if (c.prop) {
        const pr = makeProp(c.prop, this.style, Math.sign(c.p[0]) || 1);
        // props sit under / beside the animal
        if (c.prop === 'tree') pr.position.set(c.p[0], c.p[1] - 0.06, c.p[2]); else if (c.prop.startsWith('branch')) pr.position.set(c.p[0], c.p[1], c.p[2]); else pr.position.set(c.p[0], 0, c.p[2]);
        if (c.prop === 'tree') { const tr = pr.children[0]; tr.position.y = -c.p[1] + 3; }
        pr.visible = a.visible; this.group.add(pr); this.props.push(pr); a.prop = pr; pr.traverse((o) => o.layers.set(c.layer === 'front' ? 1 : 0));
      } else a.prop = null;
      if (instant) { a.holder.position.copy(a.base).setY(a.base.y - a.sink); a.holder.rotation.y = a.yaw; }
    }
    (F.banana || []).forEach((p, i) => { const b = this.bananas[i]; if (b) { b.position.set(p[0], p[1], p[2]); b.rotation.y = i * 2.1; } });
    this.bananas.forEach((b, i) => { b.userData.on = i < (F.banana || []).length; });
    if (this.allIn) for (const a of Object.values(this.actors)) if (F.actors[a.id]) { a.holder.visible = true; if (a.prop) a.prop.visible = true; }
    this._updateBananas();
  }

  /** suggested photo camera for this formation (position, look-at, vertical fov), in herd-local space */
  photoCamera() { const c = this.formation.camera; return { position: new THREE.Vector3(...c.pos), target: new THREE.Vector3(...c.look), fov: c.fov }; }
  applyPhotoCamera(camera) { const c = this.photoCamera(); camera.position.copy(this.group.localToWorld(c.position.clone())); camera.lookAt(this.group.localToWorld(c.target.clone())); camera.fov = c.fov; camera.updateProjectionMatrix(); }

  /** metres from the canoe to the finish pier (GPS). Animals appear one by one when < 60 m */
  setDistance(m) {
    this.distance = m;
    if (m < 85 && this._fly && !this._fly.flight && !this._birdLanded) this._startBirdFlight();
    if (m < 60 && !this.revealing && !this.allIn) { this.revealing = true; this.revealClock = 0; this.onStage && this.onStage('reveal'); }
    if (m < 20 && !this._ready && this.allIn) { this._ready = true; this.onStage && this.onStage('ready'); }
    if (m > 150 && (this.revealing || this.allIn)) this.reset();
  }
  /** show everything now (e.g. photo mode button) */
  revealAll(instant = false) {
    this.revealing = true; this.allIn = true;
    for (const a of Object.values(this.actors)) if (this.formation.actors[a.id]) this._show(a, instant ? 1 : null);
    if (this._fly && !this._birdLanded) { if (instant) this._landBird(); else this._startBirdFlight(); }
  }
  reset() {
    this.revealing = false; this.allIn = false; this._ready = false; this._birdLanded = false;
    for (const a of Object.values(this.actors)) { a.visible = false; a.holder.visible = false; a.k = 0; a.revealT = -1; a._opDone = false; if (a.prop) a.prop.visible = false; }
    if (this._fly) { this._fly.flight = null; this._fly.holder.visible = false; }
    this._updateBananas();
  }
  _show(a, k = null) {
    if (a.visible) return; a.visible = true; a.revealT = 0; a.holder.visible = true; if (a.prop) a.prop.visible = true;
    if (k === 1) { a.k = 1; a.revealT = 99; }
    if (a.tiger) { a.anim.start(); a.anim.state = 'settle'; a.anim.t = 1.6; }
    this.onReveal && this.onReveal(a.id);
    const lp = a.holder.position.clone(); if (a.water) this.fx.splash(new THREE.Vector3(lp.x, this.waterY, lp.z), 26, 2.2);
    if (this.style === 'cute') this.fx.sparkle(lp.clone().add(new THREE.Vector3(0, 0.8, 0)), 0.8, 18);
    this._updateBananas();
  }
  _updateBananas() { const any = Object.values(this.actors).some((a) => a.visible); for (const b of this.bananas) b.visible = any && b.userData.on; }

  _perchPos() { const c = this.formation.actors.bird; return c ? new THREE.Vector3(c.p[0], c.p[1], c.p[2]) : null; }
  _startBirdFlight() {
    const target = this._perchPos(); if (!target || !this._fly) { this._landBird(); return; }
    const start = target.clone().add(new THREE.Vector3(target.x > 0 ? -7 : 7, 5, 9));
    this._fly.flight = new LandingFlight(start, target.clone().add(new THREE.Vector3(0, 0.05, 0)), { duration: 5.5, arc: 1.2, curve: target.x > 0 ? 1.5 : -1.5 });
    this._fly.holder.visible = true; this._fly.holder.traverse((o) => o.layers.set(1));
    this.onStage && this.onStage('bird');
  }
  _landBird() {
    this._birdLanded = true; if (this._fly) { this._fly.flight = null; this._fly.holder.visible = false; }
    const a = this.actors.bird; if (a) { a.visible = false; this._show(a, 1); }
  }

  /** every animal does its best pose together. Resolves at the peak (~1.1 s) -> take the photo then. */
  photoMoment() {
    if (!this.allIn) this.revealAll(true);
    for (const a of Object.values(this.actors)) {
      if (!a.visible || !a.anim) continue;
      const an = a.anim;
      if (a.id === 'mom') {
        if (a.hl === 'salute') an._go('lift', 0.85, { pitch: -16, yaw: 0, A: 165, bias: 0.85, tip: -30, tyaw: 0 });
        else an._go('lift', 0.85, { pitch: -16, yaw: 0, A: 150, bias: 0.8, tip: 0, tyaw: 0 });
      } else if (a.id === 'calfA' || a.id === 'calfB') {
        an._go('aim', 0.6, { pitch: -8, A: 125, bias: 0.9, tip: 0, tyaw: a.hl === 'arch' ? (a.id === 'calfA' ? 20 : -20) : 0 });
      } else if (a.id === 'gaur' || a.id === 'deer') {
        Object.assign(an._seq, { state: 'up', t: 0, dur: 0.6, from: an.pose.pitch, to: 0 });
        if (a.id === 'deer') setTimeout(() => this._deerSplash(a, 40), 850);
      } else if (a.tiger) { an.wake(); }
      else if (an.highlight) an.highlight();
    }
    if (this._fly && this._birdLanded) { // bird opens its wings on the perch
      const bird = this.actors.bird; this._flare = 1.6;
      if (bird) { bird.holder.visible = false; const f = this._fly.holder; f.visible = true; f.position.copy(bird.holder.position).add(new THREE.Vector3(0, 0.15, 0)); f.rotation.set(0, bird.holder.rotation.y, 0); this._fly.wings.mode = 'flare'; }
    }
    return new Promise((res) => setTimeout(() => {
      if (this.style === 'cute') this.fx.sparkle(new THREE.Vector3(0, 2.4, 10), 4, 90);
      res();
    }, 1100));
  }
  _deerSplash(a, n = 24) {
    const p = a.holder.localToWorld(new THREE.Vector3(0, 0, 0.35)); const lp = this.group.worldToLocal(p);
    this.fx.emit(new THREE.Vector3(lp.x, this.waterY + 0.05, lp.z), new THREE.Vector3(0, 1, 0), n, 2.4, 0.7); this.fx.ripple(new THREE.Vector3(lp.x, 0, lp.z), 0.8, 1.6);
  }

  /** dt seconds; camera optional (tiger and others look at it) */
  update(dt, camera) {
    dt = Math.min(dt, 0.05); this._time += dt;
    this.group.updateMatrixWorld(true);
    const wy = new THREE.Vector3(0, this.waterY, 0).applyMatrix4(this.group.matrixWorld).y;
    this.waterPlane.constant = -wy; this.fx.waterY = this.waterY;
    // reveal one by one
    if (this.revealing && !this.allIn) {
      this.revealClock += dt;
      const order = REVEAL_ORDER.filter((id) => this.actors[id] && this.formation.actors[id]);
      const n = Math.min(order.length, Math.floor(this.revealClock / 0.9) + 1);
      for (let i = 0; i < n; i++) this._show(this.actors[order[i]]);
      if (n >= order.length) { this.allIn = true; this.onStage && this.onStage('allIn'); }
    }
    const camLocal = camera ? this.group.worldToLocal(camera.getWorldPosition(new THREE.Vector3())) : null;
    for (const a of Object.values(this.actors)) {
      if (!a.visible) continue;
      // pop-in: cute = springy scale, real = fade + rise from below
      if (a.revealT >= 0 && a.k < 1) { a.revealT += dt; a.k = clamp01(a.revealT / (this.style === 'cute' ? 0.7 : 1.2)); }
      const kk = this.style === 'cute' ? Math.max(0.001, easeOutBack(a.k)) : 1;
      a.holder.scale.setScalar(kk);
      if (this.style !== 'cute' && !a.tiger && !a._opDone) { a.setOpacity(a.k); if (a.k >= 1) a._opDone = true; }
      // glide to formation spot
      if (a.moveT < 1) { a.moveT = Math.min(1, a.moveT + dt / 1.3); }
      const e = ease(a.moveT), target = a.base.clone(); target.y -= a.sink;
      const rise = this.style === 'cute' ? 0 : (1 - ease(a.k)) * -0.25;
      a.holder.position.lerpVectors(a.from, target, e).y += rise + (a.anim && a.anim.bob ? a.anim.bob : 0);
      if (a.moveT >= 1) a.holder.position.copy(target).y += rise + (a.anim && a.anim.bob ? a.anim.bob : 0);
      let dy = a.yaw - a.yawFrom; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      a.holder.rotation.y = a.moveT >= 1 ? a.yaw : a.yawFrom + dy * e;
      if (a.shadow) { a.shadow.position.y = (a.water ? a.sink : 0) + 0.01; a.shadow.material.opacity = (a.water ? 0.18 : 0.35) * Math.min(1, a.k * 2); }
      if (a.prop && a.moveT < 1) a.prop.visible = true;
      // animate
      if (a.tiger) { if (camera) a.anim.lookAt(camera.getWorldPosition(new THREE.Vector3())); a.anim.update(dt); if (a.anim.state === 'alert' && !this._tigerHold) { this._tigerHold = 6; } if (this._tigerHold > 0 && (this._tigerHold -= dt) <= 0) { a.anim.sleep(); this._tigerHold = 0; } }
      else if (a.anim) a.anim.update(dt);
      // water life: ripples around in-water animals, deer paw splashes
      if (a.water) { a._rip -= dt; if (a._rip <= 0) { a._rip = rnd(1.4, 2.4); const p = a.holder.position; this.fx.ripple(new THREE.Vector3(p.x, 0, p.z), (a.id === 'mom' ? 1.6 : 0.9), 2.2); } }
      if (a.id === 'deer' && a.water) { a._splashT -= dt; if (a._splashT <= 0) { a._splashT = rnd(3, 6); this._deerSplash(a); } }
    }
    // arriving bird
    if (this._fly && this._fly.flight) {
      const s = this._fly.flight.update(dt), h = this._fly.holder;
      h.position.copy(s.pos); h.lookAt(this.group.localToWorld(s.pos.clone().add(s.dir))); h.rotateX(-s.pitch * D2R);
      this._fly.wings.mode = s.mode; this._fly.wings.update(dt); h.position.y += this._fly.wings.bob;
      if (s.landed) this._landBird();
    }
    if (this._flare > 0) {
      this._flare -= dt; this._fly.wings.update(dt);
      if (this._flare <= 0) { this._fly.holder.visible = false; this._fly.wings.mode = 'glide'; if (this.actors.bird) this.actors.bird.holder.visible = true; }
    }
    this.fx.update(dt);
  }
}

// ---------------------------------------------------------------------------
// Photo compositor: background -> back animals -> people -> front animals -> frame
// ---------------------------------------------------------------------------
export class PhotoCompositor {
  /**
   * renderer: THREE.WebGLRenderer (alpha:true, preserveDrawingBuffer not needed)
   * out: a 2D <canvas> that shows the live preview / receives the photo
   */
  constructor(renderer, scene, camera, out) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.out = out; this.ctx = out.getContext('2d');
    renderer.localClippingEnabled = true;
  }
  /**
   * bg: 'scene' (draw the 3D environment) or any CanvasImageSource (rear-camera video, backdrop image)
   * people: [{ img: CanvasImageSource with transparent background, cx: 0..1, bottom: 0..1, h: 0..1 (of frame height) }]
   * frame: optional (ctx, w, h) => void to draw a border / caption
   */
  render({ bg = 'scene', people = [], frame = null, w = this.out.width, h = this.out.height } = {}) {
    const { r, scene, camera, ctx } = this;
    if (this.out.width !== w || this.out.height !== h) { this.out.width = w; this.out.height = h; }
    const size = r.getSize(new THREE.Vector2());
    if (Math.abs(size.x / size.y - w / h) > 0.01) { r.setSize(Math.round(size.y * w / h), size.y, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    ctx.clearRect(0, 0, w, h);
    if (!this._lit) { scene.traverse((o) => { if (o.isLight) o.layers.enableAll(); }); this._lit = true; }
    const bgTex = scene.background, prevAlpha = r.getClearAlpha(), prevColor = r.getClearColor(new THREE.Color());
    if (bg !== 'scene') { drawCover(ctx, bg, w, h); scene.background = null; r.setClearColor(0x000000, 0); }
    // pass 1: back layer (+ environment)
    camera.layers.set(0); r.render(scene, camera); ctx.drawImage(r.domElement, 0, 0, w, h);
    // people with a soft contact shadow
    for (const p of people) {
      if (!p.img) continue;
      const iw = p.img.videoWidth || p.img.naturalWidth || p.img.width, ih = p.img.videoHeight || p.img.naturalHeight || p.img.height;
      const ph = p.h * h, pw = ph * iw / ih, x = p.cx * w - pw / 2, y = h * (1 - p.bottom) - ph;
      ctx.save(); ctx.globalAlpha = 0.28; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(p.cx * w, y + ph * 0.985, pw * 0.38, ph * 0.03, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.drawImage(p.img, x, y, pw, ph);
    }
    // pass 2: front layer only, transparent
    scene.background = null; r.setClearColor(0x000000, 0);
    camera.layers.set(1); r.render(scene, camera); ctx.drawImage(r.domElement, 0, 0, w, h);
    camera.layers.set(0); scene.background = bgTex; r.setClearColor(prevColor, prevAlpha);
    if (frame) frame(ctx, w, h);
  }
}

export function drawCover(ctx, img, w, h) {
  const iw = img.videoWidth || img.naturalWidth || img.width, ih = img.videoHeight || img.naturalHeight || img.height; if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih), dw = iw * s, dh = ih * s; ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** metres between two GPS points */
export function gpsDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000, p1 = lat1 * D2R, p2 = lat2 * D2R, dp = (lat2 - lat1) * D2R, dl = (lon2 - lon1) * D2R;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
