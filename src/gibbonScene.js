// gibbonScene.js — จุดลับ "ชะนีห้อยโหน" (สัตว์ลับ จุดที่ 9): ชะนีโหนกิ่งไม้เหนือน้ำ มือต่อมือ → หยุดห้อยแกว่งหันมองกล้อง → โหนต่อออกไป → วนซ้ำ
// ใช้ GibbonRig จาก ./gibbon.js (procedural ดัด vertex ไม่มีกระดูก) · กิ่งไม้สร้างด้วยโค้ด (ท่อสีน้ำตาล + พุ่มใบ)
// ไม่มี tracking ตำแหน่งจริง: กิ่งอยู่ห่างผู้เล่น DIST เมตร ตามทิศที่มองตอนถึงจุด สูงเหนือผิวน้ำ BRANCH_H ทอดเฉียงเข้าหาผู้เล่นเล็กน้อย
//   ชะนีเดินตามแนวกิ่งจากซ้ายไปขวา (ในมุมมองผู้เล่น) หน้าหันตามแนวกิ่ง ผู้เล่นจึงเห็นเฉียง 3/4
//   state: 'travel' (โหนมือต่อมือเข้า) → 'hang' (ห้อยแกว่งอยู่กับที่ ถ่ายภาพหายากได้) → 'exit' (โหนออก) → 'away' (หายไปครู่) → 'travel' ...
import * as THREE from 'three';
import { GibbonRig } from './gibbon.js';

export const GIBBON_SCENES = { gibbon_secret: { name: 'ชะนี', animals: ['gibbon'] } };

const DIST = 8;             // ระยะจากผู้เล่นถึงกลางกิ่ง (เมตร)
const BEARING = 0.15;       // เบี่ยงซ้ายของทิศที่มองตอนถึงจุด (เรเดียน)
const BRANCH_H = 3.0;       // กิ่งสูงเหนือผิวน้ำ (เมตร) — ค่าประมาณ ปรับตามหน้างาน
const HALF = 3.6;           // ครึ่งความยาวช่วงที่ชะนีโหน (เมตร)
const TILT = 0.5;           // กิ่งทอดเฉียงเข้าหาผู้เล่น (เรเดียน) ให้เห็นหน้าชะนี
const HANG_SEC = 8;         // เวลาห้อยอยู่กลางกิ่ง (วินาที) — ช่วงถ่ายภาพหายาก
const AWAY_SEC = 3;         // หายไปกี่วินาทีก่อนโหนเข้ามาใหม่
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function makeBranch(dir) {   // กิ่งไม้ + พุ่มใบ ตามทิศ dir (หน่วยเมตร ระบบพิกัดโลก สัมพัทธ์กับกึ่งกลางกิ่ง)
  const g = new THREE.Group();
  const bark = new THREE.MeshLambertMaterial({ color: 0x6b4a2a }), leaf = new THREE.MeshLambertMaterial({ color: 0x4f9a3a, flatShading: true }), leaf2 = new THREE.MeshLambertMaterial({ color: 0x6fb84a, flatShading: true });
  const pts = []; for (let i = 0; i <= 8; i++) { const u = -HALF - 2 + (i / 8) * (2 * HALF + 4); pts.push(new THREE.Vector3(dir.x * u, Math.sin(i * 1.7) * 0.05 + (i % 2) * 0.02, dir.z * u)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.07, 8), bark));
  for (const [u, up, r, m] of [[-HALF - 1.6, 0.35, 0.8, leaf], [-HALF - 1.0, 0.1, 0.55, leaf2], [HALF + 1.6, 0.4, 0.85, leaf], [HALF + 1.0, 0.05, 0.5, leaf2], [-1.5, 0.45, 0.4, leaf2], [2.2, 0.5, 0.45, leaf]]) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m); b.position.set(dir.x * u, up, dir.z * u); b.scale.y = 0.7; g.add(b);
  }
  return g;
}

export function createGibbonScene(ctx) {
  const { scene, camera, waterY } = ctx;
  const root = new THREE.Group(); scene.add(root);
  let id = null, state = 'none', actor = null, token = 0, lockedTh = null, th0 = 0, phase = 'travel', phaseT = 0, enterAt = -1, shown = false;
  let dirV = new THREE.Vector3(1, 0, 0), center = new THREE.Vector3();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), proj = new THREE.Vector3();

  function layout() {
    const a = th0 + BEARING, f = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const right = new THREE.Vector3(-Math.cos(a), 0, Math.sin(a));                   // ขวาของผู้เล่น (ซ้าย = (cos a, −sin a) ตามที่ฉากเสือใช้)
    dirV = right.clone().multiplyScalar(Math.cos(TILT)).addScaledVector(f, -Math.sin(TILT)).normalize();   // ทอดเฉียงเข้าหาผู้เล่น
    center = f.clone().multiplyScalar(DIST); center.y = waterY + BRANCH_H;
  }
  function clearActor() {
    token++; shown = false;
    if (actor) { root.remove(actor.holder); ctx.disposeModel(actor.holder); actor = null; }
  }
  function place() {
    const g = actor.rig.group;
    g.position.copy(center).addScaledVector(dirV, actor.rig.u);
    g.rotation.y = Math.atan2(dirV.x, dirV.z);        // หน้าชะนี (+Z ของโมเดล) หันตามทิศเดิน
  }
  function startTravel() { actor.rig.u = -HALF; actor.rig.startTravel(); phase = 'travel'; phaseT = 0; actor.rig.group.visible = true; }

  async function spawn() {
    const my = token, st = ctx.getStyle(), def = ctx.ANIMALS.gibbon.styles[st];
    let model;
    try { model = await ctx.loadModel('gibbon', st); } catch (e) { console.error(e); ctx.showToast('โหลดชะนีไม่สำเร็จ'); state = 'none'; return; }
    if (my !== token) return;                                          // ผู้เล่นออกจากจุด/สลับสไตล์ระหว่างโหลด
    const inst = model.clone(true); ctx.deinterleave(inst);
    const rig = new GibbonRig(inst, { params: (def.gibbon || {}).params || {} });
    const holder = new THREE.Group(); holder.add(rig.group); holder.add(makeBranch(dirV).translateX(center.x).translateY(center.y).translateZ(center.z));
    root.add(holder);
    actor = { holder, rig };
    startTravel(); place(); state = 'run'; enterAt = ctx.now(); shown = true;
  }

  return {
    has: (sid) => !!GIBBON_SCENES[sid],
    nameOf: (sid) => GIBBON_SCENES[sid].name,
    animalsOf: (sid) => GIBBON_SCENES[sid].animals,
    lockPlace() { const f = ctx.gazeDir(); lockedTh = Math.atan2(f.x, f.z); },   // ล็อกทิศตอนถึงจุด (เหมือนนก/ช้าง)
    async show(sceneId, reuse = false) {
      clearActor(); id = sceneId; state = 'loading';
      if (!reuse || lockedTh != null) { if (lockedTh != null) th0 = lockedTh; else { const f = ctx.gazeDir(); th0 = Math.atan2(f.x, f.z); } lockedTh = null; }
      layout(); await spawn();
    },
    hide() { clearActor(); id = null; state = 'none'; ctx.releaseCache(['gibbon:']); },
    hideKeepPlace() { clearActor(); ctx.releaseCache(['gibbon:']); },

    update(dt, t) {
      if (!actor) return;
      const rig = actor.rig; phaseT += dt;
      if (enterAt >= 0) { const k = Math.min((t - enterAt) / 0.8, 1); actor.holder.scale.setScalar(Math.max(0.01, k)); if (k >= 1) enterAt = -1; }
      if (phase === 'travel' && rig.u >= -0.7 && rig.phase < 0.05) { rig.startHang(); phase = 'hang'; phaseT = 0; }      // ถึงกลางกิ่งตอนเพิ่งสลับมือ → หยุดห้อย
      else if (phase === 'hang' && phaseT >= HANG_SEC) { rig.startTravel(); phase = 'exit'; phaseT = 0; }
      else if (phase === 'exit' && rig.u > HALF) { phase = 'away'; phaseT = 0; rig.group.visible = false; shown = false; }
      else if (phase === 'away' && phaseT >= AWAY_SEC) { startTravel(); shown = true; }
      if (phase === 'away') return;
      if (phase === 'hang') {                                           // หันหน้ามองกล้อง (มุมเทียบทิศที่ตัวหันอยู่)
        v1.copy(camera.position).sub(rig.group.position); v1.y = 0;
        const yaw = rig.group.rotation.y, zx = Math.sin(yaw), zz = Math.cos(yaw), xx = Math.cos(yaw), xz = -Math.sin(yaw);
        rig.lookAtYaw(Math.atan2(v1.x * xx + v1.z * xz, v1.x * zx + v1.z * zz));
      } else rig.lookAtYaw(0);
      rig.update(dt, null);
      place();
    },

    // ภาพหายาก: ชะนีห้อยอยู่กลางกิ่ง หันหน้ามองกล้อง และทั้งตัวอยู่ในกรอบ
    rareMoment() {
      if (!actor || phase !== 'hang' || phaseT < 1 || enterAt >= 0 || Math.abs(actor.rig.headYaw) > 0.5 * actor.rig.p.lookMax + 0.2) return null;
      const p = actor.rig.group.position;
      for (const dy of [0.1, -1.3]) for (const dx of [-0.4, 0.4]) {
        proj.set(p.x + dx, p.y + dy, p.z).project(camera);
        if (proj.z >= 1 || Math.abs(proj.x) > 1 || Math.abs(proj.y) > 1) return null;
      }
      return { label: 'ชะนีห้อยโหนมองกล้อง' };
    },
    activeId: () => (id && state === 'run' ? id : null),
    shown: () => state === 'run' && shown,
    spraying: () => false,
    targetWorld(out) { if (!actor) return out.set(0, 0, 0); const p = actor.rig.group.position; return out.set(p.x, p.y - 0.7, p.z); },
    info: () => ({ state: phase, scene: state, u: actor ? +actor.rig.u.toFixed(2) : null, th: actor ? +actor.rig.theta.toFixed(2) : null }),
    gibbonRig: () => (actor ? actor.rig : null),
    gibbonSkipToHang() { if (actor) { actor.rig.u = -0.6; actor.rig.startHang(); phase = 'hang'; phaseT = 0; actor.rig.group.visible = true; shown = true; } },   // ปุ่มทดสอบ
  };
}
