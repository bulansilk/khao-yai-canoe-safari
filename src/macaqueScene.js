// macaqueScene.js — ฉาก "แม่ลิงหาเหาให้ลูก" ที่เช็กพอยต์ลิงกัง (checkpoint {"scene":"macaque_family"})
// แม่+ลูกอยู่ในโมเดลเดียว (macaque_grooming_{cute,real}.glb) ขยับด้วย MacaqueFamily (src/macaque.js): แม่แหวกขนลูกซ้าย-ขวา
// หยิบเหากินเป็นระยะ หัวแม่ก้มเงย ลูกหายใจ  ถ่ายรูปได้ "ภาพครอบครัวลิง" (แม่+ลูกอยู่ในกรอบครบ) = ภาพหายาก
// ไม่มี tracking ตำแหน่งจริง: ฉากวางห่างผู้เล่น DIST เมตร เบี่ยงซ้ายของทิศที่มองตอนถึงจุด บนตลิ่ง (สูงกว่าผิวน้ำ BANK_H) หันหน้าเข้าหาผู้เล่น
import * as THREE from 'three';
import { MacaqueFamily } from './macaque.js';

export const MACAQUE_SCENES = { macaque_family: { name: 'ลิงกัง', animals: ['macaque'] } };

const BEARING = 0.3;     // เบี่ยงซ้ายของทิศที่มองตอนถึงจุด (เรเดียน)
const BANK_H = 0.6;      // ตลิ่งสูงกว่าผิวน้ำ (เมตร) — ค่าประมาณ
const FACE_TURN = 0.25;  // หันเฉียงจากการมองตรงเล็กน้อย (เห็นแม่และลูกชัด ไม่แบนเกินไป)

export function createMacaqueScene(ctx) {
  const { scene, camera, waterY } = ctx;
  const root = new THREE.Group(); scene.add(root);
  let id = null, state = 'none', actor = null, token = 0, enterAt = -1, lockedTh = null, th0 = 0, size = { w: 0.6, h: 0.9 };
  const corner = new THREE.Vector3();

  function clearActor() { token++; if (actor) { root.remove(actor.holder); ctx.disposeModel(actor.holder); actor = null; } enterAt = -1; }

  async function spawn() {
    const my = token, st = ctx.getStyle(), def = ctx.ANIMALS.macaque.styles[st];
    let model;
    try { model = await ctx.loadModel('macaque', st); } catch (e) { console.error(e); ctx.showToast('โหลดครอบครัวลิงไม่สำเร็จ'); state = 'none'; return; }
    if (my !== token) return;                                          // ผู้เล่นออกจากจุด/สลับสไตล์ระหว่างโหลด
    const inst = model.clone(true); ctx.deinterleave(inst);
    const anim = new MacaqueFamily(inst, (def.macaque || {}).params || {});
    const holder = new THREE.Group(); holder.add(inst);
    const dist = def.dist || 5.5, a = th0 + BEARING, px = Math.sin(a) * dist, pz = Math.cos(a) * dist;
    holder.position.set(px, waterY + BANK_H, pz);
    holder.rotation.y = Math.atan2(-px, -pz) + FACE_TURN;              // หน้าแม่ลิง (+Z ของโมเดล) หันเข้าหาผู้เล่นเฉียงเล็กน้อย
    const fp = model.userData.footprint; size = { w: Math.max(fp.x, fp.z), h: def.height };
    const sh = ctx.createShadow(); const r = Math.max(fp.x, fp.z) * 0.55; sh.scale.set(r, r, 1); holder.add(sh);
    holder.scale.setScalar(0.01); root.add(holder); actor = { holder, anim }; enterAt = ctx.now(); state = 'run';
  }

  return {
    has: (sid) => !!MACAQUE_SCENES[sid],
    nameOf: (sid) => MACAQUE_SCENES[sid].name,
    animalsOf: (sid) => MACAQUE_SCENES[sid].animals,
    lockPlace() { const f = ctx.gazeDir(); lockedTh = Math.atan2(f.x, f.z); },   // ล็อกทิศตอนถึงจุด (เหมือนนก/ช้าง)
    async show(sceneId, reuse = false) {
      clearActor(); id = sceneId; state = 'loading';
      if (!reuse || lockedTh != null) { if (lockedTh != null) th0 = lockedTh; else { const f = ctx.gazeDir(); th0 = Math.atan2(f.x, f.z); } lockedTh = null; }
      await spawn();
    },
    hide() { clearActor(); id = null; state = 'none'; ctx.releaseCache(['macaque:']); },
    hideKeepPlace() { clearActor(); ctx.releaseCache(['macaque:']); },

    update(dt, t) {
      if (!actor) return;
      if (enterAt >= 0) {                                              // โผล่: ขยายขึ้น 0.8 วิ (เด้งนิดๆ)
        const k = Math.min((t - enterAt) / 0.8, 1), c1 = 1.70158;
        actor.holder.scale.setScalar(Math.max(0.01, 1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2)));
        if (k >= 1) enterAt = -1;
      }
      actor.anim.update(dt);
    },

    // ภาพครอบครัวลิง: กรอบตัวแม่+ลูกทั้งหมด (8 มุมกล่อง) อยู่ในภาพครบ — ถ่ายเห็นครอบครัวครบทั้งแม่และลูก
    rareMoment() {
      if (!actor || state !== 'run' || enterAt >= 0) return null;
      const p = actor.holder.position, hw = size.w / 2, h = size.h;
      for (const dx of [-hw, hw]) for (const dy of [0, h]) for (const dz of [-hw, hw]) {
        corner.set(p.x + dx, p.y + dy, p.z + dz).project(camera);
        if (corner.z >= 1 || Math.abs(corner.x) > 1 || Math.abs(corner.y) > 1) return null;
      }
      return { label: 'ภาพครอบครัวลิง' };
    },
    activeId: () => (id && state === 'run' ? id : null),
    shown: () => state === 'run' && !!actor,
    spraying: () => false,
    targetWorld(out) { return actor ? out.copy(actor.holder.position).setY(actor.holder.position.y + size.h * 0.5) : out.set(0, 0, 0); },
    info: () => ({ state, eat: actor ? { ...actor.anim._eat } : null, pose: actor ? { ...actor.anim.pose } : null }),
    macaque: () => (actor ? actor.anim : null),
  };
}
