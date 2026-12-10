// tigerScene.js — จุดเสือโคร่ง (จุดลับ "รอยเท้าเสือ"): เสือเดินจากตลิ่งมานอนหลับ ผู้เล่นเข้าใกล้แล้วตื่นขึ้นมามองกล้อง
// ใช้ TigerScene จาก ./tiger.js (BL เขียน): เดิน → หมอบ → ครอสเฟดเป็นโมเดลนอนหลับ → (ผู้เล่นเข้าใกล้) ครอสเฟดเป็นโมเดลตื่น หันหัวตามกล้อง
//   โมเดล 3 ท่า: tiger_{cute,real}.glb (เดิน) / tiger_sleep_*.glb / tiger_alert_*.glb (สลับตามสไตล์) — normalize เท้า y=0, กึ่งกลาง x/z=0 แล้วห่อ Group ก่อนส่ง
//   t.state: 'idle' | 'walk' | 'settle' | 'sleep' | 'waking' | 'alert' | 'dozing' ; ภาพหายาก = ถ่ายตอน state === 'alert'
//   ตื่น/หลับด้วยระยะ GPS จริง (setGpsDistance จาก main.js) เพราะใน AR เสืออยู่ห่างคงที่ ไม่มีการติดตามตำแหน่งผู้เล่น
// ไม่มี tracking ตำแหน่งจริง: จุดนอน (to) อยู่ห่างผู้เล่น DIST เมตร เบี่ยงซ้ายของทิศที่มองตอนถึงจุด บนตลิ่ง (สูงกว่าผิวน้ำ BANK_H — ไม่ใช่ในน้ำ)
//                             จุดเริ่มเดิน (from) ห่าง WALK_LEN เมตรบนตลิ่ง (ซ้ายและไกลกว่า) เดินเฉียงเข้าหาผู้เล่น จึงนอนเอียง 3/4 เห็นหน้าตอนเลียมือ
import * as THREE from 'three';
import { TigerScene } from './tiger.js';

export const TIGER_SCENES = { tiger_secret: { name: 'เสือโคร่ง', animals: ['tiger'] } };

const DIST = 13;            // ระยะจากผู้เล่นถึงจุดนอน (เมตร) — ไกลพอให้ปลอดภัยแบบสัตว์ป่า
const BEARING = 0.3;        // เบี่ยงซ้ายของทิศที่มองตอนถึงจุด (เรเดียน ≈17°)
const WALK_LEN = 4.5;       // เสือเดินกี่เมตรก่อนนอน
const BANK_H = 0.6;         // ตลิ่งสูงกว่าผิวน้ำ (เมตร) — ค่าประมาณ ปรับตามหน้างาน
const DUSK = new THREE.Color(0.86, 0.89, 0.98);   // โทนเย็นเล็กน้อย (จุดลับตอนเย็น-ค่ำ)

export function createTigerScene(ctx) {
  const { scene, camera, waterY } = ctx;
  const root = new THREE.Group(); scene.add(root);
  let id = null, state = 'none', t = null, th0 = 0, lockedTh = null, saved = null, token = 0, fade = 1, lay = null, near = null, wakes = 0, prevState = '-';
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

  // from/to ในพิกัดโลก (ผู้เล่นอยู่ที่ 0,0) จากทิศที่มองตอนถึงจุด
  function layout(theta0) {
    const a = theta0 + BEARING, y = waterY + BANK_H;
    const to = new THREE.Vector3(Math.sin(a) * DIST, y, Math.cos(a) * DIST);
    const left = [Math.cos(a), -Math.sin(a)], away = [Math.sin(a), Math.cos(a)];   // ทิศซ้ายตามตลิ่ง / ทิศออกห่างผู้เล่น
    const from = to.clone().add(new THREE.Vector3((left[0] * 0.8 + away[0] * 0.6) * WALK_LEN, 0, (left[1] * 0.8 + away[1] * 0.6) * WALK_LEN));
    return { from, to };
  }

  function clearActor() {
    token++;
    if (t) { root.remove(t.group); ctx.disposeModel(t.group); t = null; }
  }

  // ทำให้เสืออยู่ในท่านอนทันที (ใช้ตอนสลับสไตล์กลางฉาก / ปุ่มทดสอบ) — awake = true ให้นอนตื่น (alert) แทนนอนหลับ
  function finishNow(awake = false) {
    t.group.position.copy(t.to); t.state = awake ? 'alert' : 'sleep'; t.t = 0; fade = 1;
    t.models.walk.setOpacity(0); t.models.sleep.setOpacity(awake ? 0 : 1); t.models.alert.setOpacity(awake ? 1 : 0);
  }

  async function spawn(resumeState) {
    const my = token, st = ctx.getStyle(), def = ctx.ANIMALS.tiger.styles[st];
    let walkM, sleepM, alertM;
    try { [walkM, sleepM, alertM] = await Promise.all([ctx.loadModel('tiger', st, 'stand'), ctx.loadModel('tiger', st, 'sleep'), ctx.loadModel('tiger', st, 'alert')]); }
    catch (e) { console.error(e); ctx.showToast('โหลดเสือไม่สำเร็จ'); state = 'none'; return; }
    if (my !== token) return;                                          // ผู้เล่นออกจากจุด/สลับสไตล์ระหว่างโหลด
    // โมเดลที่ normalize แล้ว (ขนาด/เท้า y=0/กึ่งกลาง) ห่อด้วย Group ก่อนส่งให้ TigerScene; แปลง interleaved ก่อน (Deformer เรียก position.setUsage)
    const wrap = (m) => { const c = m.clone(true); ctx.deinterleave(c); const g = new THREE.Group(); g.add(c); return g; };
    t = new TigerScene(wrap(walkM), wrap(sleepM), wrap(alertM), { from: lay.from, to: lay.to, params: (def.tiger || {}).params || {} });
    prevState = '-';
    for (const d of Object.values(t.models)) for (const p of d.parts) [].concat(p.mesh.material).forEach((m) => m.color.multiply(DUSK));
    const sh = ctx.createShadow(), fp = walkM.userData.footprint, r = Math.max(fp.x, fp.z) * 0.45; sh.scale.set(r, r, 1); t.group.add(sh);
    root.add(t.group); t.start(); fade = 0; t.models.walk.setOpacity(0);      // จางเข้า 1.2 วินาที (ใน update)
    state = 'run';
    if (resumeState) finishNow(resumeState === 'alert');
  }

  return {
    has: (sid) => !!TIGER_SCENES[sid],
    nameOf: (sid) => TIGER_SCENES[sid].name,
    animalsOf: (sid) => TIGER_SCENES[sid].animals,
    lockPlace() { const f = ctx.gazeDir(); lockedTh = Math.atan2(f.x, f.z); },   // ล็อกทิศตอนถึงจุด (เหมือนนก/ช้าง)
    async show(sceneId, reuse = false) {
      clearActor(); id = sceneId; wakes = 0;
      let resumeState = null;
      if (reuse && saved) { th0 = saved.th0; resumeState = saved.pose; saved = null; }
      else { if (lockedTh != null) th0 = lockedTh; else { const f = ctx.gazeDir(); th0 = Math.atan2(f.x, f.z); } lockedTh = null; }
      lay = layout(th0); state = 'loading';
      await spawn(resumeState);
    },
    hide() { clearActor(); id = null; state = 'none'; saved = null; near = null; ctx.releaseCache(['tiger:']); },
    // GPS: ระยะถึงจุดเสือ (เมตร) — ใกล้กว่า wakeRadius = ตื่น, ไกลกว่า sleepRadius = กลับไปหลับ (ระหว่างสองค่า = คงเดิม)
    setGpsDistance(d) {
      const tg = (ctx.ANIMALS.tiger.styles[ctx.getStyle()].tiger) || {};
      if (d <= (tg.wakeRadius ?? 15)) near = true; else if (d >= (tg.sleepRadius ?? 23)) near = false;
    },
    hideKeepPlace() { saved = { th0, pose: t && (t.state === 'alert' || t.state === 'waking') ? 'alert' : (t && ['sleep', 'dozing', 'settle'].includes(t.state) ? 'sleep' : null) }; clearActor(); ctx.releaseCache(['tiger:']); },

    update(dt) {
      if (!t) return;
      if (t.state === 'walk' && fade < 1) { fade = Math.min(1, fade + dt / 1.2); t.models.walk.setOpacity(fade); }
      if (near === true) t.wake(); else if (near === false) t.sleep();     // no-op ถ้าสถานะยังไม่ถึง (เช่น ยังเดินอยู่) — เรียกซ้ำทุกเฟรมได้
      t.lookAt(ctx.camera.getWorldPosition(v2));                            // ตัวตื่นหันหัวตามกล้อง (จำกัดมุมใน TigerScene)
      t.update(dt);
      if (t.state !== prevState) { if (t.state === 'waking') wakes++; prevState = t.state; };
    },

    // ภาพหายาก: ถ่ายตอนเสือตื่น (state 'alert') มองกล้อง และอยู่ในกรอบภาพ
    rareMoment() {
      if (!t || t.state !== 'alert') return null;
      v1.copy(t.group.position); v1.y += 0.5; v1.project(camera);
      return (v1.z < 1 && Math.abs(v1.x) < 1 && Math.abs(v1.y) < 1) ? { label: 'เสือโคร่งตื่นมองกล้อง' } : null;
    },
    activeId: () => (id && state === 'run' ? id : null),
    shown: () => state === 'run' && !!t && t.state !== 'idle',
    spraying: () => false,
    targetWorld(out) { return t ? out.copy(t.group.position).setY(t.group.position.y + 0.6) : out.set(0, 0, 0); },
    info: () => ({ state: t ? t.state : '-', scene: state, wakes, near, pos: t ? [+t.group.position.x.toFixed(1), +t.group.position.z.toFixed(1)] : null, opacityWalk: t ? +t.models.walk.parts[0].mesh.material.opacity.toFixed(2) : null }),
    skipToSleep() { if (t) finishNow(false); },
    forceNear(v) { near = v; },     // ปุ่มทดสอบ: บังคับตื่น (true) / หลับ (false) โดยไม่ต้องใช้ GPS
    tigerAnimator: () => t,
  };
}
