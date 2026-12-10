// elephantScenes.js — ฉากช้าง 2 จุดเช็กพอยต์ (ใช้ ElephantAnimator จาก ./elephant.js)
//   elephant_banana : แม่ช้าง (mode 'banana') ข้างกอกล้วยป่า + ลูกช้างยืนข้างแม่
//                     onGrab → โชว์ใบกล้วยที่ปลายงวง (tipWorld), onEat → ซ่อน
//   elephant_play   : แม่ช้างในน้ำ (mode 'water') + ลูกช้าง 2 ตัว (mode 'calf') วิ่งไล่กันรอบสระ
//                     ลูกช้างหยุดเดินตอนตีน้ำ/พ่นน้ำ และหันหน้าหากันตอนพ่น
//                     onSpray → ละอองน้ำ (particles), onDip → วงน้ำกระเพื่อม
// ตำแหน่ง/ขนาดทั้งหมดเป็นหน่วยเมตร ในกรอบของฉาก: +Z = ทิศที่แม่ช้างหันหน้า
import * as THREE from 'three';
import { ElephantAnimator } from './elephant.js';

// ระยะวางฉากจากผู้เล่นไกลกว่ากระทิง (ช้างตัวใหญ่ + ต้องเห็นหลายตัวพร้อมกัน + ปลอดภัยแบบสัตว์ป่าจริง)
// มือถือแนวตั้งเห็นกว้างแค่ ±15° → ที่ 12 ม. เห็นกว้างราว 6 ม.
const PLANT_Z = 1.6;   // กอกล้วยอยู่ห่างหน้าแม่ช้างกี่เมตร — วัดจากปลายงวงด้วยค่า params เริ่มต้น (เอื้อมไกลสุด z=1.29 ม. ที่ y≈0.2) ถ้าใส่ params จริงให้วัดซ้ำ: node tools/elephant-reach.mjs
export const SCENES = {
  elephant_banana: {
    name: 'ช้างป่า', dist: 11, bearing: 0.35, turn: 1.45,
    cast: [
      { role: 'mom', animal: 'elephant', mode: 'banana', pos: [0, 0, 0], yaw: 0 },
      { role: 'calf', animal: 'elephant_calf', mode: 'manual', pos: [-1.7, 0, 0.5], yaw: 0.35 },
    ],
    props: [{ animal: 'wild_banana', pos: [0.3, 0, PLANT_Z], yaw: 0.2 }],
  },
  elephant_play: {
    name: 'ช้างเล่นน้ำ', dist: 13, bearing: 0.35, turn: 0.4, pool: { r: 3.9 },
    cast: [
      { role: 'mom', animal: 'elephant', mode: 'water', pos: [0, -0.2, 0], yaw: 0.5 },
      { role: 'calf', animal: 'elephant_calf', mode: 'calf', orbit: { r: 2.7, phase: 0 } },
      { role: 'calf', animal: 'elephant_calf', mode: 'calf', orbit: { r: 2.7, phase: Math.PI } },
    ],
  },
};

const PREFIXES = ['elephant:', 'elephant_calf:', 'wild_banana:'];   // คีย์แคชโมเดลที่ฉากนี้ใช้
const STOP_STATES = new Set(['slapUp', 'slapDown', 'aim', 'squirt']); // ลูกช้างหยุดเดินตอนตีน้ำ/พ่นน้ำ
const TAU = Math.PI * 2;
const wrap = (a) => ((a % TAU) + TAU) % TAU;
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
const CALF_SPEED = 1.6;   // เมตร/วินาที ตอนวิ่งรอบสระ
const MIN_GAP = 0.65;     // เรเดียน — ลูกช้างตัวหลังไม่วิ่งชนตัวหน้า

function softTexture(rgb, hardness = 0.0) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, `rgba(${rgb},1)`); grad.addColorStop(0.55 + hardness, `rgba(${rgb},0.55)`); grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// ใบกล้วย: แผ่นยาวเรียวปลายทั้งสองข้าง ห้อยลง ปลายงอเข้าหาตัวเล็กน้อย (ฐานอยู่ที่ปลายงวง)
function makeLeaf(L) {
  const n = 12, pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, w = 0.2 * L * Math.pow(Math.sin(Math.PI * Math.min(1, 0.04 + u * 0.96)), 0.65);
    const y = -u * L, z = u * u * 0.18 * L;
    pos.push(-w, y, z, w, y, z);
  }
  for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5aa83a, side: THREE.DoubleSide, roughness: 0.8 }));
  m.frustumCulled = false;
  return m;
}

export function createScenes(ctx) {
  const { scene, camera, waterY } = ctx;
  const root = new THREE.Group(); root.visible = false; scene.add(root);

  // ---- ละอองน้ำ (particles) อยู่ในพิกัดโลก ----
  const CAP = 600, pPos = new Float32Array(CAP * 3).fill(0), pVel = new Float32Array(CAP * 3), pLife = new Float32Array(CAP);
  for (let i = 0; i < CAP; i++) pPos[i * 3 + 1] = -999;
  const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.24, map: softTexture('230,246,255'), transparent: true, depthWrite: false, opacity: 0.95 }));
  pts.frustumCulled = false; scene.add(pts);
  let pNext = 0;
  function emit(tip, dir, k = 1) {
    const n = Math.max(2, Math.round(9 * k));
    for (let i = 0; i < n; i++) {
      const j = pNext; pNext = (pNext + 1) % CAP;
      const sp = 3.0 + Math.random() * 1.6;
      pPos[j * 3] = tip.x; pPos[j * 3 + 1] = tip.y; pPos[j * 3 + 2] = tip.z;
      pVel[j * 3] = dir.x * sp + (Math.random() - 0.5) * 0.9;
      pVel[j * 3 + 1] = dir.y * sp + 0.6 + (Math.random() - 0.5) * 0.6;
      pVel[j * 3 + 2] = dir.z * sp + (Math.random() - 0.5) * 0.9;
      pLife[j] = 0.7 + Math.random() * 0.5;
    }
  }
  function stepParticles(dt) {
    for (let j = 0; j < CAP; j++) {
      if (pLife[j] <= 0) continue;
      pLife[j] -= dt; pVel[j * 3 + 1] -= 7 * dt;
      pPos[j * 3] += pVel[j * 3] * dt; pPos[j * 3 + 1] += pVel[j * 3 + 1] * dt; pPos[j * 3 + 2] += pVel[j * 3 + 2] * dt;
      if (pLife[j] <= 0 || pPos[j * 3 + 1] <= waterY + 0.02) {
        const hit = pLife[j] > 0; pLife[j] = 0;
        if (hit && Math.random() < 0.15) ctx.spawnRipple({ x: pPos[j * 3], z: pPos[j * 3 + 2] }, 0.45);
        pPos[j * 3 + 1] = -999;
      }
    }
    pGeo.attributes.position.needsUpdate = true;
  }
  function clearParticles() { pLife.fill(0); for (let i = 0; i < CAP; i++) pPos[i * 3 + 1] = -999; pGeo.attributes.position.needsUpdate = true; }

  // ---- สถานะฉาก ----
  let id = null, place = null, token = 0, enterAt = -1;
  let actors = [], extras = [], leaf = null, momEle = null;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

  function computePlace(def) {
    const f = ctx.gazeDir();
    const ang = Math.atan2(f.x, f.z) + def.bearing;
    const px = Math.sin(ang) * def.dist, pz = Math.cos(ang) * def.dist;
    const toPlayer = v1.set(-px, 0, -pz).normalize();
    return { px, pz, yaw: Math.atan2(toPlayer.x, toPlayer.z) + def.turn };
  }

  function clearActors() {
    token++;
    for (const a of actors) { root.remove(a.holder); ctx.disposeModel(a.holder); }
    for (const e of extras) { root.remove(e); ctx.disposeModel(e); }
    actors = []; extras = []; momEle = null;
    if (leaf) { scene.remove(leaf); leaf.geometry.dispose(); leaf.material.dispose(); leaf = null; }
    clearParticles();
    root.visible = false;
  }

  async function show(sceneId, reuse = false) {
    const def = SCENES[sceneId]; if (!def) return;
    const st = ctx.getStyle();
    clearActors(); const my = token;
    if (!reuse) place = null;
    id = sceneId;
    if (!place) place = computePlace(def);
    root.position.set(place.px, waterY, place.pz); root.rotation.y = place.yaw;

    const animalIds = [...new Set([...def.cast.map((c) => c.animal), ...(def.props || []).map((p) => p.animal)])];
    let models;
    try { models = Object.fromEntries(await Promise.all(animalIds.map(async (a) => [a, await ctx.loadModel(a, st)]))); }
    catch (e) { console.error(e); ctx.showToast('โหลดฉากไม่สำเร็จ'); id = null; return; }
    if (my !== token) return;   // ผู้เล่นออกจากจุด/สลับสไตล์ระหว่างโหลด

    // สระน้ำ (วงน้ำจางๆ ให้รู้ว่าเป็นสระ)
    if (def.pool) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(def.pool.r, 56),
        new THREE.MeshBasicMaterial({ map: softTexture('120,200,230', 0.3), transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
      disc.rotation.x = -Math.PI / 2; disc.position.y = 0.015; disc.renderOrder = 5;
      root.add(disc); extras.push(disc);
    }
    for (const pr of def.props || []) {
      const inst = models[pr.animal].clone(true);
      const g = new THREE.Group(); g.add(inst); g.position.set(...pr.pos); g.rotation.y = pr.yaw || 0;
      root.add(g); extras.push(g);
    }

    const calves = [];
    for (const c of def.cast) {
      const inst = models[c.animal].clone(true);
      ctx.deinterleave(inst);                                   // GLB จาก gltf-transform เป็น interleaved — ElephantAnimator ต้องการแบบเรียงติดกัน
      const params = (ctx.ANIMALS[c.animal].styles[st].ele || {}).params || {};
      const ele = new ElephantAnimator(inst, params);
      ele.setMode(c.mode);
      const fix = new THREE.Group(); fix.rotation.y = -Math.atan2(ele.F[0], ele.F[2]); fix.add(inst);   // หมุนให้หน้าช้าง = +Z ของ holder
      const holder = new THREE.Group(); holder.add(fix);
      const sh = ctx.createShadow(); const fp = models[c.animal].userData.footprint;
      const r = Math.max(fp.x, fp.z) * 0.5; sh.scale.set(r, r, 1); holder.add(sh);
      const a = { role: c.role, ele, holder, fix, def: c, height: ctx.ANIMALS[c.animal].styles[st].height, theta: c.orbit ? c.orbit.phase : 0, yaw: c.yaw || 0, bob: Math.random() * 6 };
      if (c.pos) holder.position.set(...c.pos);
      holder.rotation.y = a.yaw;
      if (c.role === 'mom') momEle = ele;
      if (c.orbit) calves.push(a);
      root.add(holder); actors.push(a);
      // ชุดอีเวนต์
      ele.onSpray = (tip, dir, k) => emit(tip, dir, k || 1);
      ele.onDip = (tip, k) => ctx.spawnRipple(tip, k ? 0.8 : 1.0);
      if (c.mode === 'banana') {
        leaf = makeLeaf(0.55 * a.height / 2.5); leaf.visible = false; scene.add(leaf);
        ele.onGrab = () => { if (leaf) leaf.visible = true; };     // โชว์ใบกล้วยที่ปลายงวง
        ele.onEat = () => { if (leaf) leaf.visible = false; };     // ซ่อนใบกล้วย
      }
    }
    // ลูกช้างวิ่งไล่กัน: จับคู่กัน
    if (calves.length === 2) { calves[0].buddy = calves[1]; calves[1].buddy = calves[0]; }
    root.visible = true; root.scale.setScalar(0.01); enterAt = ctx.now();
  }

  function hide() {
    const had = !!id;
    clearActors(); id = null; place = null; enterAt = -1;
    if (had) ctx.releaseCache(PREFIXES);   // ถ้ายังไม่เคยโชว์ (แค่โหลดล่วงหน้า) คงแคชไว้ใช้ตอนถึงจุด
  }
  function hideKeepPlace() { const keepId = id, keepPlace = place; clearActors(); ctx.releaseCache(PREFIXES); id = keepId; place = keepPlace; enterAt = -1; }

  function update(dt, t) {
    if (!id || !root.visible) return;
    if (enterAt >= 0) {
      const k = Math.min((t - enterAt) / 0.9, 1), c1 = 1.70158;
      root.scale.setScalar(Math.max(0.01, 1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2)));
      if (k >= 1) enterAt = -1;
    }
    for (const a of actors) {
      a.ele.update(dt);
      if (a.def.mode === 'manual') {            // ลูกช้างยืนข้างแม่: ขยับหูกับหางเบาๆ เอง
        a.ele.pose.ear = a.ele.p.earFlap * 0.4 * (0.5 + 0.5 * Math.sin(t * 2.7 + a.bob));
        a.ele.pose.tail = a.ele.p.tailSwing * 0.5 * Math.sin(t * 2.1 + a.bob);
        a.holder.position.y = 0; a.holder.rotation.y = a.yaw;
      }
      if (a.def.orbit) moveCalf(a, dt, t);
    }
    // ใบกล้วยตามปลายงวง
    if (leaf && momEle) {
      if (leaf.visible) {
        momEle.tipWorld(v2); leaf.position.copy(v2);
        leaf.rotation.set(0, Math.sin(t * 2.2) * 0.4, Math.sin(t * 3.1) * 0.12);
      }
    }
    stepParticles(dt);
  }

  // ลูกช้างวิ่งวนรอบสระ: หยุดตอนตีน้ำ/พ่นน้ำ, หันหน้าหากันตอนพ่น, ไม่วิ่งชนกัน
  function moveCalf(a, dt, t) {
    const o = a.def.orbit, state = a.ele._q.state, stopped = STOP_STATES.has(state);
    let moving = !stopped;
    if (moving && a.buddy) {
      const gap = wrap(a.buddy.theta - a.theta);       // ตัวคู่อยู่ข้างหน้ากี่เรเดียน (วิ่งทวนเข็ม)
      if (gap < MIN_GAP) moving = false;               // ใกล้เกิน รอก่อน
    }
    if (moving) a.theta += (CALF_SPEED / o.r) * dt;
    const x = Math.cos(a.theta) * o.r, z = Math.sin(a.theta) * o.r;
    // ทิศหัน: ปกติหันตามทางวิ่ง, ตอนเล็ง/พ่นน้ำหันหน้าหาตัวคู่
    let target = Math.atan2(-Math.sin(a.theta), Math.cos(a.theta));
    if ((state === 'aim' || state === 'squirt') && a.buddy) {
      target = Math.atan2(Math.cos(a.buddy.theta) * o.r - x, Math.sin(a.buddy.theta) * o.r - z);
    }
    a.yaw += angDiff(a.yaw, target) * Math.min(1, dt * 6);
    // วิ่งแล้วตัวเด้งเบาๆ แทนการก้าวขา (ไม่มี rig)
    const bob = moving ? Math.abs(Math.sin(t * 9 + a.bob)) * 0.05 * (a.height / 1.2) : 0;
    a.holder.position.set(x, bob - 0.15, z);   // จมในน้ำนิดหน่อย
    a.holder.rotation.y = a.yaw;
    a.fix.rotation.z = moving ? Math.sin(t * 9 + a.bob) * 0.04 : 0;
  }

  // ภาพหายาก: ถ้ามีช้างกำลังพ่นน้ำ (spraying) และปลายงวงอยู่ในกรอบภาพ
  function rareMoment() {
    for (const a of actors) {
      if (!a.ele.spraying) continue;
      a.ele.tipWorld(v1); v1.project(camera);
      if (v1.z < 1 && Math.abs(v1.x) < 1 && Math.abs(v1.y) < 1) return { label: a.role === 'mom' ? 'แม่ช้างพ่นน้ำ' : 'ลูกช้างพ่นน้ำ' };
    }
    return null;
  }

  return {
    has: (sid) => !!SCENES[sid],
    nameOf: (sid) => SCENES[sid].name,
    animalsOf: (sid) => [...new Set([...SCENES[sid].cast.map((c) => c.animal), ...(SCENES[sid].props || []).map((p) => p.animal)])],
    show, hide, hideKeepPlace, update, rareMoment,
    lockPlace(sceneId) { place = computePlace(SCENES[sceneId]); },
    activeId: () => id,
    shown: () => !!id && root.visible,
    spraying: () => actors.some((a) => a.ele.spraying),
    // สถานะของช้างแต่ละตัว (ใช้ตรวจ/ทดสอบ)
    info: () => actors.map((a) => {
      a.ele.tipWorld(v2); const tl = root.worldToLocal(v2.clone());   // ปลายงวงในกรอบของฉาก (เมตร, +Z = หน้าแม่ช้าง)
      return { role: a.role, mode: a.ele.mode, state: a.ele._q.state, carrying: !!a.ele.carrying, spraying: !!a.ele.spraying, tip: [tl.x, tl.y, tl.z].map((n) => +n.toFixed(2)), pos: [+a.holder.position.x.toFixed(2), +a.holder.position.z.toFixed(2)], yaw: +a.yaw.toFixed(2) };
    }),
    targetWorld(out) { return out.set(root.position.x, root.position.y + 0.9, root.position.z); },
  };
}
