// endScene.js — ฉาก AR ที่ "จุดสิ้นสุด ก่อนกลับเรือ" (checkpoint { "scene": "pier_finish" }): โชว์สัตว์ครบชุดบนผิวน้ำตรงหน้าเรือ ในมุมมองกล้องหลังจริง
//   ช้างแม่ลูกเล่นน้ำตรงกลาง · กระทิงกินน้ำซ้าย · กวางกินน้ำขวา · เสือเดินมา(ลิงแม่ลูกขี่หลัง) · ชะนีโหนกิ่งไม้ · ขอนไม้ลอยมาพร้อมตะกอง ·
//   นกกก 3 ตัวบินวน แล้วแฮ็คส์โก้บินลงเกาะขอนไม้กับตะกอง · มีเพลงประกอบ (finaleAudio) · ท้ายฉากมีปุ่มไปดู "โชว์อำลา" บนเวที
//   พิกัดในฉากเป็นเมตรสัมพัทธ์กับผู้เล่น: x บวก = ซ้าย, z = ไปข้างหน้า (ตามทิศที่มองตอนถึงจุด) · ฉากวางบนผิวน้ำ waterY
//   ไม่นับเป็นการ "พบสัตว์" ในสมุดภาคสนาม (animalsOf = []) — ไม่งั้นถ่ายภาพเดียวจะปลดล็อกสัตว์ครบทุกชนิด
//   เริ่มด้วยการแตะ (ปลดล็อกเสียงบน iOS) → ไทม์ไลน์: 0 ช้างเล่นน้ำ · 2 กระทิง/กวางมากินน้ำ · 5 ชะนี · 7 เสือ+ลิง · 10 นกกกวน · 12 ขอนไม้ลอยมา · 22 แฮ็คส์โก้ลงเกาะ · 36 ปุ่มไปโชว์อำลา
import * as THREE from 'three';
import { QuadrupedAnimator } from './drink.js';
import { AlertBehavior, EarPerk, fixAxis, limitHeadByHeight, setMuzzle } from './alert.js';
import { ElephantAnimator } from './elephant.js';
import { WingFlapper, LandingFlight } from './wings.js';
import { TigerScene } from './tiger.js';
import { MacaqueFamily } from './macaque.js';
import { TakongAnimator } from './takong.js';
import { GibbonRig } from './gibbon.js';
import * as snd from './finaleAudio.js';

export const END_SCENES = { pier_finish: { name: 'จุดสิ้นสุด', animals: [] } };

// ตำแหน่ง/เวลา (เมตร / วินาที) — ปรับตามหน้างานได้ที่นี่
const L = {
  mom: [0, 10.5], calf: [-1.5, 9.3], gaur: [4.6, 8.6], deer: [-4.6, 8.9],
  tigerFrom: [11, 13.5], tigerA: [6.0, 7.2], tigerB: [1.4, 7.2],
  gibbon: [6.5, 13.2], gibbonUp: 1.3, gibbonSpan: 3.2,
  logFrom: [-12, 8.6], logTo: [-2.4, 6.9], flock: [0, 9.8], flockR: 3.4, flockH: 2.5,
};
const T = { gaur: 2, deer: 3, gibbon: 5, tiger: 7, flock: 10, log: 12, logSec: 13, mascot: 22, after: 36 };
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

function softSprite(color) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31); gr.addColorStop(0, `rgba(${color},1)`); gr.addColorStop(0.4, `rgba(${color},.45)`); gr.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function setFade(root, o) { root.traverse((m) => { if (!m.isMesh) return; for (const x of [].concat(m.material)) { x.transparent = o < 1; x.opacity = o; x.depthWrite = o >= 1; x.needsUpdate = true; } }); }

export function createEndScene(ctx) {
  const { scene, camera, waterY } = ctx;
  const world = new THREE.Group(); scene.add(world);                       // ค้ำทิศ/พื้นของฉาก (หมุนตามทิศที่มองตอนถึงจุด)
  const root = new THREE.Group(); world.add(root);
  let id = null, state = 'none', th0 = 0, lockedTh = null, token = 0;
  let A = null;                                                           // ตัวแสดงทั้งหมด + สถานะไทม์ไลน์ (null = ยังไม่โหลด/ถูกล้าง)
  let ui = null;

  // ---------- อนุภาคน้ำ (โลกจริง) ----------
  function makeDrops() {
    const CAP = 320, pos = new Float32Array(CAP * 3), vel = new Float32Array(CAP * 3), life = new Float32Array(CAP); let n = 0;
    for (let i = 0; i < CAP; i++) pos[i * 3 + 1] = -50;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.14, map: softSprite('225,243,255'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); pts.frustumCulled = false; scene.add(pts);
    return { pts,
      emit(tip, dir, k) { const c = Math.max(2, Math.round(8 * k)); for (let i = 0; i < c; i++) { const j = n, sp = 3 + Math.random() * 1.6; n = (n + 1) % CAP; pos.set([tip.x, tip.y, tip.z], j * 3); vel.set([dir.x * sp + rnd(-0.45, 0.45), dir.y * sp + 0.7 + rnd(-0.3, 0.3), dir.z * sp + rnd(-0.45, 0.45)], j * 3); life[j] = 0.8 + Math.random() * 0.5; } },
      update(dt) { for (let j = 0; j < CAP; j++) { if (life[j] <= 0) { pos[j * 3 + 1] = -50; continue; } life[j] -= dt; vel[j * 3 + 1] -= 9 * dt; pos[j * 3] += vel[j * 3] * dt; pos[j * 3 + 1] += vel[j * 3 + 1] * dt; pos[j * 3 + 2] += vel[j * 3 + 2] * dt; } geo.attributes.position.needsUpdate = true; },
    };
  }

  const loadClone = async (key, variant) => { const m = await ctx.loadModel(key, ctx.getStyle(), variant); const inst = m.clone(true); ctx.deinterleave(inst); return { m, inst }; };
  const head = (x, z, off = 0) => Math.atan2(-x, -z) + off;               // ทิศหันเข้าหาผู้เล่น (ผู้เล่นอยู่ที่ 0,0)

  // ---------- สร้างตัวแสดงทั้งหมด ----------
  async function build(my) {
    const st = ctx.getStyle(), defs = ctx.ANIMALS, a = { actors: [], drops: makeDrops(), t0: -1, tl: -1, st };
    const prog = (n) => ui && ui.setProgress(n);
    // ช้างแม่ + ลูก: เล่นน้ำ
    const mkEle = async (key, pos, yaw, scale = 1) => {
      const { m, inst } = await loadClone(key); const d = defs[key].styles[st];
      const ele = new ElephantAnimator(inst, (d.ele || {}).params || {}); ele.setMode('manual');
      const fix = new THREE.Group(); fix.rotation.y = -Math.atan2(ele.F[0], ele.F[2]); fix.add(inst);
      const holder = new THREE.Group(); holder.add(fix); holder.position.set(pos[0], 0, pos[1]); holder.rotation.y = yaw; holder.scale.setScalar(scale); holder.visible = false; root.add(holder);
      const sh = ctx.createShadow(), fp = m.userData.footprint, r = Math.max(fp.x, fp.z) * 0.5 * scale; sh.scale.set(r, r, 1); holder.add(sh);
      ele.onSpray = (tip, dir, k) => a.drops.emit(tip, dir, k || 1);
      ele.onDip = (tip, k) => ctx.spawnRipple(tip, k ? 0.8 : 1.0);
      return { holder, update: (dt) => ele.update(dt), start: () => { holder.visible = true; ele.setMode('water'); }, ele };
    };
    const [mom, calf] = await Promise.all([mkEle('elephant', L.mom, head(...L.mom, 0.25)), mkEle('elephant_calf', L.calf, head(...L.calf, -0.35), 1.3)]);
    if (my !== token) return null; prog(1); a.actors.push(mom, calf); a.mom = mom; a.calf = calf;

    // กระทิง / กวาง: กินน้ำที่ผิวน้ำ (เหมือนจุดกวางม้า) มาถึงที่แล้วคืนท่ากินน้ำอัตโนมัติ
    const mkDrink = async (key, pos, yawOff, enterFrom, tIn) => {
      const { m, inst } = await loadClone(key); const dd = defs[key].styles[st].drink || {};
      const anim = new QuadrupedAnimator(inst, dd.params || {}); anim.onSip = (p) => ctx.spawnRipple(p);
      if (dd.axis) fixAxis(anim, dd.axis); if (dd.headMinY != null) limitHeadByHeight(anim, dd.headMinY); if (dd.muzzleYMax != null) setMuzzle(anim, dd.muzzleYMax);
      const beh = dd.alert ? new AlertBehavior(anim, new EarPerk(anim, dd.ears || {}), dd.alert) : null;
      const holder = new THREE.Group(); holder.add(inst); holder.visible = false; root.add(holder);
      let baseY = 0;
      if (dd.sink === 'muzzle' && anim.muzzle) {                           // หัวสูงเกินกว่าจะก้มถึงน้ำ: ยืนจมลงจนจมูกแตะผิวน้ำพอดีตอนก้มสุด
        holder.updateMatrixWorld(true); const keep = { ...anim.pose }, was = anim.auto; anim.auto = false; anim.pose.pitch = anim.p.maxPitch; anim.pose.yaw = 0; anim.update(0); holder.updateMatrixWorld(true);
        const sink = anim.muzzleWorld(new THREE.Vector3()).y - waterY; Object.assign(anim.pose, keep); anim.auto = was; baseY = -sink + 0.03;
      }
      const want = head(...pos, yawOff), yaw = want - Math.atan2(anim.F[0], anim.F[2]);
      const sh = ctx.createShadow(), fp = m.userData.footprint; sh.scale.set(Math.max(fp.x, fp.z) * 0.55, Math.max(fp.x, fp.z) * 0.55, 1); holder.add(sh);
      return { holder, tIn, update: (dt, tl) => {
        if (tl < tIn) return; const k = sm((tl - tIn) / 3.5); holder.visible = true;
        holder.position.set(enterFrom[0] + (pos[0] - enterFrom[0]) * k, baseY, enterFrom[1] + (pos[1] - enterFrom[1]) * k);
        holder.rotation.y = yaw + (1 - k) * (enterFrom[0] > pos[0] ? -1.2 : 1.2) * 0.35;
        anim.update(dt); if (beh && k >= 1) beh.update(dt, 0);
      } };
    };
    const [gaur, deer] = await Promise.all([mkDrink('gaur', L.gaur, 0.7, [L.gaur[0] + 7, L.gaur[1] + 1], T.gaur), mkDrink('deer', L.deer, -0.7, [L.deer[0] - 7, L.deer[1] + 1], T.deer)]);
    if (my !== token) return null; prog(2); a.actors.push(gaur, deer);

    // เสือ + แม่ลูกลิงขี่หลัง
    {
      const [w, sl, al] = await Promise.all([loadClone('tiger'), loadClone('tiger', 'sleep'), loadClone('tiger', 'alert')]);
      const wrap = (c) => { const g = new THREE.Group(); g.add(c.inst); return g; };
      const ts = new TigerScene(wrap(w), wrap(sl), wrap(al), { from: new THREE.Vector3(L.tigerFrom[0], 0, L.tigerFrom[1]), to: new THREE.Vector3(L.tigerA[0], 0, L.tigerA[1]), params: (defs.tiger.styles[st].tiger || {}).params || {} });
      ts.setParams({ walkSpeed: 0.9 });
      const holder = new THREE.Group(); holder.add(ts.group); holder.visible = false; root.add(holder);
      const mm = await loadClone('macaque'); const mac = new MacaqueFamily(mm.inst, (defs.macaque.styles[st].macaque || {}).params || {});
      const th = new THREE.Box3().setFromObject(w.m).getSize(new THREE.Vector3()).y || 0.8, mh = defs.macaque.styles[st].height || 1.2, ms = (th * 0.95) / mh;
      const mh2 = new THREE.Group(); mh2.add(mm.inst); mh2.scale.setScalar(ms); mh2.position.set(0, th * 0.82, -0.05); ts.group.add(mh2);         // แม่ลูกลิงนั่งบนหลังเสือ
      const sh = ctx.createShadow(); const fp = w.m.userData.footprint; sh.scale.set(Math.max(fp.x, fp.z) * 0.6, Math.max(fp.x, fp.z) * 0.6, 1); holder.add(sh);
      let cur = L.tigerA, pass = 0, started = false;
      a.actors.push({ holder, update: (dt, tl) => {
        if (tl < T.tiger) return; if (!started) { started = true; holder.visible = true; ts.start(); }
        ts.update(dt); mac.update(dt);
        if (ts.state === 'settle' || ts.state === 'sleep') { const nxt = (pass % 2 === 0) ? L.tigerB : L.tigerA; ts.from.set(cur[0], 0, cur[1]); ts.to.set(nxt[0], 0, nxt[1]); cur = nxt; pass++; ts.start(); }   // ถึงแล้วเดินสลับไป-กลับหน้าเรือ
        sh.position.copy(ts.group.position); sh.position.y = 0.01;
      } });
    }
    if (my !== token) return null; prog(3);

    // ชะนี: โหนกิ่งไม้เหนือน้ำ ไป-กลับตามกิ่ง
    {
      const { m, inst } = await loadClone('gibbon'); const rig = new GibbonRig(inst, { params: (defs.gibbon.styles[st].gibbon || {}).params || {} });
      const rigH = defs.gibbon.styles[st].height || 1.1, pivot = rig.L + 0.74 * rigH + 0.05 + L.gibbonUp;
      const holder = new THREE.Group(); holder.position.set(L.gibbon[0], 0, L.gibbon[1]); holder.add(rig.group); holder.visible = false; root.add(holder);
      rig.group.position.y = pivot;
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2 * L.gibbonSpan + 2.2, 8), new THREE.MeshLambertMaterial({ color: 0x5b4028 })); branch.rotation.z = Math.PI / 2; branch.position.y = pivot; holder.add(branch);
      const leaf = new THREE.MeshLambertMaterial({ color: 0x3f7a35, flatShading: true });
      for (const [dx, dy, r] of [[-L.gibbonSpan - 0.9, 0.05, 0.4], [L.gibbonSpan + 0.9, 0.08, 0.45], [-1.2, 0.18, 0.3], [2, 0.15, 0.32]]) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaf); b.position.set(dx, pivot + dy, 0); b.scale.y = 0.7; holder.add(b); }
      let phase = 'wait', dir = 1, x = -L.gibbonSpan, anchor = 0;
      a.actors.push({ holder, update: (dt, tl) => {
        if (tl < T.gibbon) return; holder.visible = true;
        if (phase === 'wait') { rig.u = 0; anchor = 0; x = -L.gibbonSpan; dir = 1; rig.startTravel(); phase = 'go'; }
        const ux = x + dir * (rig.u - anchor);
        if (((dir > 0 && ux > L.gibbonSpan) || (dir < 0 && ux < -L.gibbonSpan)) && rig.phase < 0.08) { x = ux; anchor = rig.u; dir = -dir; }
        rig.group.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2; rig.group.position.x = x + dir * (rig.u - anchor); rig.update(dt, null);
      } });
    }
    if (my !== token) return null; prog(4);

    // ขอนไม้ลอยมา + ตะกองบนขอน
    {
      const { m, inst } = await loadClone('takong'); const tk = new TakongAnimator(inst, (defs.takong.styles[st].takong || {}).params || {});
      const log = new THREE.Group();
      const bark = new THREE.MeshLambertMaterial({ color: 0x5a4330, flatShading: true });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 2.8, 10), bark); body.rotation.z = Math.PI / 2; log.add(body);
      const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.7, 6), bark); stub.position.set(0.5, 0.35, 0.05); stub.rotation.z = -0.5; log.add(stub);
      const moss = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshLambertMaterial({ color: 0x4b7a3a, flatShading: true })); moss.scale.set(1.4, 0.35, 0.9); moss.position.set(-0.7, 0.28, 0); log.add(moss);
      const th = new THREE.Group(); th.add(inst); th.position.set(-0.45, 0.36, 0); th.rotation.y = Math.PI / 2 + 0.2; log.add(th);                 // ตะกองนั่งบนขอน หันหน้าเข้าหาผู้เล่น
      log.visible = false; log.position.set(L.logFrom[0], 0, L.logFrom[1]); root.add(log);
      const sh = ctx.createShadow(); sh.scale.set(1.5, 0.7, 1); root.add(sh); sh.visible = false;
      a.log = log; a.logTop = new THREE.Vector3();
      a.actors.push({ holder: log, update: (dt, tl) => {
        if (tl < T.log) return; log.visible = true; sh.visible = true; const k = 1 - Math.pow(1 - clamp((tl - T.log) / T.logSec, 0, 1), 2.2);
        log.position.x = L.logFrom[0] + (L.logTo[0] - L.logFrom[0]) * k; log.position.z = L.logFrom[1] + (L.logTo[1] - L.logFrom[1]) * k;
        log.position.y = Math.sin(tl * 1.7) * 0.035 - 0.12; log.rotation.z = Math.sin(tl * 1.3) * 0.03; log.rotation.y = -0.15 + Math.sin(tl * 0.5) * 0.06 + (1 - k) * 0.25;
        sh.position.set(log.position.x, 0.015, log.position.z); tk.update(dt);
        a.logTop.set(log.position.x + 0.55, 0.36, log.position.z + 0.05);
      } });
    }
    if (my !== token) return null; prog(5);

    // นกกก 3 ตัวบินวน + แฮ็คส์โก้ลงเกาะขอนไม้
    {
      const [flyM, perchM, flockM] = await Promise.all([ctx.loadModel('hornbill', st, 'fly'), ctx.loadModel('hornbill', st), ctx.loadModel('hornbill', st, 'flock')]);
      const def = defs.hornbill.styles[st], wp = (def.fly && def.fly.wings && def.fly.wings.params) || {}, fwp = (def.flock && def.flock.wings && def.flock.wings.params) || {};
      const mkBird = (scale, model = flyM, params = wp) => {
        const inst = model.clone(true); ctx.deinterleave(inst);
        const wings = new WingFlapper(inst, params), fix = new THREE.Group(); fix.quaternion.copy(wings.forwardFix()); fix.add(inst);
        const g = new THREE.Group(), pitch = new THREE.Group(), bob = new THREE.Group(); bob.add(fix); pitch.add(bob); g.add(pitch); g.scale.setScalar(scale); g.visible = false; root.add(g);
        return { g, pitch, bob, wings, inst };
      };
      const birds = [0, 1, 2].map((i) => Object.assign(mkBird(1, flockM, fwp), { ph: i * 2.1 }));      // นกกกฝูง (ไม่ใช่แฮ็คส์โก้)
      const dummy = new THREE.Object3D(), at = (th) => new THREE.Vector3(L.flock[0] + Math.cos(th) * L.flockR, L.flockH + Math.sin(th * 2) * 0.35, L.flock[1] + Math.sin(th) * L.flockR * 0.8);
      // แฮ็คส์โก้: บินลงเกาะขอนไม้ (ท่าบินกางปีก → ครอสเฟดเป็นท่าเกาะตัวแฮ็คส์โก้)
      const fl = mkBird(1), perch = perchM.clone(true); perch.traverse((o) => { if (o.isMesh) o.material = o.material.clone(); }); const ph = new THREE.Group(); ph.add(perch); ph.visible = false; root.add(ph);
      let lf = null, landed = -1; const dm = new THREE.Object3D();
      a.mascot = { say: '', pos: new THREE.Vector3() };
      a.actors.push({ holder: root, update: (dt, tl) => {
        for (const b of birds) {
          b.g.visible = tl >= T.flock; if (!b.g.visible) continue; const th = (tl - T.flock) * 0.5 + b.ph, p = at(th), q = at(th + 0.06);
          b.g.position.copy(p); dummy.position.copy(p); dummy.lookAt(q); b.g.quaternion.copy(dummy.quaternion); b.pitch.rotation.z = -0.4 * Math.cos(th);
          b.wings.mode = 'flap'; b.wings.freqMul = (snd.bpm() / 60) / 2.4; b.wings.update(dt); b.bob.position.y = b.wings.bob * b.inst.scale.x;
        }
        if (tl >= T.mascot && !lf) { const land = a.logTop.clone().add(new THREE.Vector3(0, def.height * 0.5, 0)); lf = new LandingFlight(new THREE.Vector3(land.x + 6, land.y + 3.2, land.z - 2), land, { duration: 5, curve: 0.8 }); fl.g.visible = true; }
        if (lf && !lf.landed) {
          const s = lf.update(dt); fl.wings.mode = s.mode; fl.wings.freqMul = s.freq || 1; fl.wings.update(dt); fl.g.position.copy(s.pos); dm.position.copy(s.pos); dm.lookAt(s.pos.clone().add(s.dir));
          fl.g.quaternion.copy(dm.quaternion).slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)), sm((s.t - 0.82) / 0.18)); fl.pitch.rotation.x = -s.pitch * Math.PI / 180; fl.bob.position.y = fl.wings.bob * fl.inst.scale.x;
          if (s.landed) { landed = tl; ph.visible = true; }
        }
        if (landed >= 0) {
          const k = clamp((tl - landed) / 0.4, 0, 1); setFade(fl.g, 1 - k); setFade(perch, k); if (k >= 1) fl.g.visible = false;
          ph.position.set(a.logTop.x, a.logTop.y, a.logTop.z); ph.rotation.y = Math.PI; a.mascot.pos.copy(ph.position).add(new THREE.Vector3(0, 0.9, 0)).applyMatrix4(root.matrixWorld);
          a.mascot.say = tl < landed + 5 ? 'เก่งมากเลย นักสำรวจ!' : (tl < landed + 12 ? 'แล้วพบกันใหม่ทริปหน้านะ' : '');
        }
      } });
    }
    prog(6);
    return a;
  }

  // ---------- UI (ปุ่มเริ่ม + บอลลูน + ปุ่มท้ายฉาก) ----------
  function makeUi() {
    const el = document.createElement('div'); el.id = 'endUi';
    el.innerHTML = `<div class="enLoad"><b>กำลังเตรียมโชว์ที่จุดสิ้นสุด…</b><i><u></u></i></div>
      <div class="enStart" hidden><button class="plank orange"><span>แตะเพื่อเริ่มโชว์</span></button><p>ยกกล้องมองไปที่ผิวน้ำข้างหน้า แล้วดูสัตว์ทั้งหมดมาร่ำลา</p></div>
      <div class="enSay" hidden></div>
      <div class="enAfter" hidden><button class="plank green" data-act="show"><span>ดูโชว์อำลา</span></button><button class="plank wood" data-act="close"><span>ปิด</span></button></div>`;
    document.body.append(el);
    const u = { el, load: el.querySelector('.enLoad'), start: el.querySelector('.enStart'), say: el.querySelector('.enSay'), after: el.querySelector('.enAfter'), bar: el.querySelector('.enLoad u'),
      setProgress(n) { this.bar.style.width = (n / 6 * 100) + '%'; } };
    return u;
  }
  function begin() {
    if (!A || A.t0 >= 0) return;
    snd.unlock(); snd.startMusic(); A.t0 = ctx.now(); ui.start.hidden = true;
    A.mom.start(); A.calf.start();
  }
  function destroy() {
    token++; state = 'none';
    snd.stopMusic();
    if (A) { scene.remove(A.drops.pts); A.drops.pts.geometry.dispose(); A = null; }
    while (root.children.length) { const c = root.children[0]; root.remove(c); ctx.disposeModel(c); }
    if (ui) { ui.el.remove(); ui = null; }
  }

  return {
    has: (sid) => !!END_SCENES[sid],
    nameOf: (sid) => END_SCENES[sid].name,
    animalsOf: (sid) => END_SCENES[sid].animals,
    lockPlace() { const f = ctx.gazeDir(); lockedTh = Math.atan2(f.x, f.z); },
    async show(sceneId, reuse = false) {
      destroy(); id = sceneId; state = 'loading'; const my = token;
      if (!reuse || lockedTh != null) { if (lockedTh != null) th0 = lockedTh; else { const f = ctx.gazeDir(); th0 = Math.atan2(f.x, f.z); } lockedTh = null; }
      world.rotation.y = th0; world.position.set(0, waterY, 0);               // แกน +z ของ root ชี้ไปทางที่มองตอนถึงจุด ; +x = ซ้าย
      ui = makeUi();
      ui.el.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.closest('.enStart')) begin();
        else if (b.dataset.act === 'show') { window.dispatchEvent(new CustomEvent('kyc:finale')); }
        else if (b.dataset.act === 'close') ui.after.hidden = true;
      });
      try { A = await build(my); } catch (e) { console.error(e); ctx.showToast('โหลดโชว์จุดสิ้นสุดไม่สำเร็จ'); destroy(); return; }
      if (!A || my !== token) return;
      ui.load.hidden = true; ui.start.hidden = false; state = 'run';
    },
    hide() { destroy(); id = null; ctx.releaseCache(['elephant:', 'elephant_calf:', 'gaur:', 'deer:', 'tiger:', 'macaque:', 'gibbon:', 'takong:']); },
    hideKeepPlace() { destroy(); },
    update(dt, t) {
      if (!A || state !== 'run') return;
      A.drops.update(dt);
      if (A.t0 < 0) return;
      const tl = ctx.now() - A.t0; A.tl = tl;
      for (const x of A.actors) x.update(dt, tl);
      // บอลลูนคำพูดของแฮ็คส์โก้
      const say = A.mascot && A.mascot.say;
      if (say) { const p = A.mascot.pos.clone().project(camera); ui.say.hidden = p.z > 1; ui.say.textContent = say; ui.say.style.left = ((p.x + 1) / 2 * 100) + '%'; ui.say.style.top = ((1 - p.y) / 2 * 100) + '%'; } else ui.say.hidden = true;
      if (tl >= T.after && ui.after.hidden && !A.afterShown) { ui.after.hidden = false; A.afterShown = true; }
    },
    rareMoment() { return null; },
    activeId: () => (id && state === 'run' ? id : null),
    shown: () => state === 'run' && !!A && A.t0 >= 0,
    spraying: () => false,
    targetWorld(out) { return out.set(Math.sin(th0) * 9, waterY + 1, Math.cos(th0) * 9); },
    info: () => ({ state, tl: A ? +A.tl.toFixed(1) : null }),
    endBegin: () => begin(),                                                   // ปุ่มทดสอบ: เริ่มโดยไม่ต้องแตะ
    endState: () => A,
  };
}
