// tigerScene.js — จุดลับ "รอยเท้าเสือ" (เสือโคร่ง ตำนาน): ฉากเดียวจบประมาณ 27 วินาที
//
// ลำดับ (ตามแผนเกม: เดินย่อง → หยุดหันมามอง → คำรามต่ำ → เดินหายเข้าพุ่มไม้):
//   0–1.2 โผล่จางเข้ามา → 1.2–4.4 ก้มดมรอยเท้า → 4.4–5.8 เงยหน้า หูตั้ง (กวาดหัวมอง) → 5.8–12.8 ย่องเดินช้าๆ ตามริมตลิ่ง
//   → 12.8–13.6 หยุด หันตัวเข้าหาผู้เล่น → 13.6–17.1 **มองกล้อง (ช่วงภาพหายาก)** → 17.1–18.8 คำรามต่ำ (ก้มหัว สั่นตัว + เสียง)
//   → 18.8–27 หันหลังเดินหายไป จางตามระยะ
// ทั้งหมดเป็นฟังก์ชันของเวลา T (กำหนดตายตัว) — สลับสไตล์/หยุดชั่วคราวแล้วต่อจากจุดเดิมได้
// ปลอดภัย: ไกลกว่าช้าง (16–24 ม.) ; ไม่มีเสียงจริงถ้าไม่มีไฟล์ ; เสือเป็นสัตว์ตำนาน "สมจริงเท่านั้น" (แผนเกม)
import * as THREE from 'three';
import { TigerAnimator } from './tiger.js';

export const TIGER_SCENES = { tiger_secret: { name: 'เสือโคร่ง', animals: ['tiger'] } };

const STYLE = 'real';                 // จุดลับเสือ = สมจริงเท่านั้น
const R0 = 16, R1 = 24;               // ระยะจากผู้เล่น (เมตร) ตอนอยู่นิ่ง / ตอนเดินหาย
const BANK_H = 0.6;                   // ตลิ่งสูงกว่าผิวน้ำ (เมตร) — ค่าประมาณ
const PHI = { start: 0.55, mid: 0.08, end: -0.7 };   // มุมเทียบทิศที่มองตอนถึงจุด (+ = ซ้าย)
const T_WALK = [5.8, 12.8], T_LEAVE = [19.6, 27], END = 27;   // T_LEAVE เริ่มเดินจริงหลังหันตัว 0.8 วินาที
const PHASES = [['fadeIn', 0, 1.2], ['sniff', 1.2, 4.4], ['alert', 4.4, 5.8], ['walk', 5.8, 12.8], ['stop', 12.8, 13.6], ['look', 13.6, 17.1], ['growl', 17.1, 18.8], ['leave', 18.8, 27]];
const DUSK = new THREE.Color(0.8, 0.84, 0.97);   // โทนค่ำ: ฟ้าอมเทาเล็กน้อย (ฉากสว่างเกินไปจะดูแปลกกับแสงเย็น)

const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const phaseAt = (T) => { for (const [n, a, b] of PHASES) if (T >= a && T < b) return n; return 'done'; };

export function createTigerScene(ctx) {
  const { scene, camera, waterY } = ctx;
  const root = new THREE.Group(); scene.add(root);
  let id = null, state = 'none', actor = null, token = 0, T = 0, th0 = 0, hold = false, growled = false, saved = null, lockedTh = null;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), cur = { x: 0, z: 0, y: 0, yaw: 0, opacity: 1, phase: 'fadeIn', moving: false, relYaw: 0 };

  // ตำแหน่งบนริมตลิ่ง ณ เวลา T (พิกัดโลก ผู้เล่นอยู่ที่ 0,0)
  function xzAt(t) {
    let phi, r;
    if (t < T_WALK[0]) { phi = PHI.start; r = R0; }
    else if (t < T_WALK[1]) { const k = smooth(0, 1, (t - T_WALK[0]) / (T_WALK[1] - T_WALK[0])); phi = lerp(PHI.start, PHI.mid, k); r = R0; }
    else if (t < T_LEAVE[0]) { phi = PHI.mid; r = R0; }
    else { const k = smooth(0, 1, (t - T_LEAVE[0]) / (T_LEAVE[1] - T_LEAVE[0])); phi = lerp(PHI.mid, PHI.end, k); r = lerp(R0, R1, k); }
    const th = th0 + phi;
    return [Math.sin(th) * r, Math.cos(th) * r];
  }
  function headingAt(t) { const a = xzAt(t), b = xzAt(t + 0.1); return Math.atan2(b[0] - a[0], b[1] - a[1]); }
  const towardPlayer = (x, z) => Math.atan2(-x, -z);

  function bodyYawAt(t, x, z) {
    const face = towardPlayer(x, z);
    if (t < T_WALK[0]) return headingAt(6.2);
    if (t < T_WALK[1]) return headingAt(Math.max(t, 6.2));
    const hEnd = headingAt(12.5), toward = hEnd + angDiff(hEnd, face) * 0.55;      // หันตัวเข้าหาผู้เล่นแค่ครึ่งทาง ที่เหลือใช้หัวหัน
    if (t < 18.8) return hEnd + angDiff(hEnd, toward) * smooth(12.8, 13.6, t);
    const hL = headingAt(21);
    if (t < T_LEAVE[0]) return toward + angDiff(toward, hL) * smooth(18.8, 19.6, t);
    return headingAt(t);
  }

  // ท่าของหัว/หาง ตามช่วงเวลา (เป้าหมาย — ตัวเล่นจริงจะไหลเข้าหาเป้าอย่างนุ่ม)
  function target(t, bodyYaw, x, z) {
    const ph = phaseAt(t), rel = clamp(angDiff(bodyYaw, towardPlayer(x, z)), -1.05, 1.05) * 180 / Math.PI;   // มุมที่หัวต้องหันไปหากล้อง (จำกัด ±60°)
    let pitch = 0, yaw = 0, tailMul = 1, shake = 0;
    if (ph === 'fadeIn') { pitch = 0; }
    else if (ph === 'sniff') { const env = smooth(1.2, 2.0, t) * (1 - smooth(3.6, 4.4, t)); pitch = 34 * env + 3 * env * Math.sin(t * 2 * Math.PI * 2.2); yaw = 6 * Math.sin(t * 1.1); }
    else if (ph === 'alert') { pitch = -3; yaw = 22 * Math.sin((t - 4.4) * 2 * Math.PI / 2.8); }
    else if (ph === 'walk') { pitch = 8; yaw = 0; tailMul = 0.7; }
    else if (ph === 'stop') { pitch = lerp(8, -2, smooth(12.8, 13.6, t)); yaw = rel * 0.4 * smooth(13.0, 13.6, t); }
    else if (ph === 'look') { pitch = -2; yaw = rel * smooth(13.6, 14.3, t); tailMul = 0.4; }
    else if (ph === 'growl') { pitch = lerp(-2, 10, smooth(17.1, 17.6, t)); yaw = rel; tailMul = 2.2; shake = 1; }
    else if (ph === 'leave') { pitch = lerp(10, 4, smooth(18.8, 19.6, t)); yaw = rel * (1 - smooth(18.8, 19.5, t)); }
    return { pitch, yaw, tailMul, shake };
  }

  function evalAt(t) {
    const p = xzAt(t), x = p[0], z = p[1], bodyYaw = bodyYawAt(t, x, z), q = xzAt(t + 0.1);
    cur.x = x; cur.z = z; cur.y = waterY + BANK_H; cur.yaw = bodyYaw; cur.phase = phaseAt(t);
    cur.moving = Math.hypot(q[0] - x, q[1] - z) / 0.1 > 0.12;
    cur.opacity = smooth(0, 1.2, t) * (1 - smooth(22.5, END, t));
    return target(t, bodyYaw, x, z);
  }

  function clearActor() { token++; if (actor) { root.remove(actor.holder); ctx.disposeModel(actor.holder); actor = null; } }

  async function spawn() {
    const my = token; let model;
    try { model = await ctx.loadModel('tiger', STYLE); } catch (e) { console.error(e); ctx.showToast('โหลดเสือไม่สำเร็จ'); return; }
    if (my !== token) return;
    const def = ctx.ANIMALS.tiger.styles[STYLE], inst = model.clone(true); ctx.deinterleave(inst);
    const anim = new TigerAnimator(inst, (def.tiger || {}).params || {});
    anim.parts.forEach((pt) => pt.mats.forEach((m) => { m.transparent = true; m.color.multiply(DUSK); }));   // โปร่งได้ (จางเข้า/จางหาย) + โทนค่ำ
    const fix = new THREE.Group(); fix.rotation.y = -Math.atan2(anim.F[0], anim.F[2]); fix.add(inst);
    const holder = new THREE.Group(); holder.rotation.order = 'YXZ'; holder.add(fix);
    const sh = ctx.createShadow(); const fp = model.userData.footprint; const r = Math.max(fp.x, fp.z) * 0.5; sh.scale.set(r, r, 1); holder.add(sh);
    root.add(holder); actor = { holder, anim, fix, mats: anim.parts.flatMap((pt) => pt.mats), lastOp: -1 };
    state = 'run';
  }

  return {
    has: (sid) => !!TIGER_SCENES[sid],
    nameOf: (sid) => TIGER_SCENES[sid].name,
    animalsOf: (sid) => TIGER_SCENES[sid].animals,
    lockPlace() { const f = ctx.gazeDir(); lockedTh = Math.atan2(f.x, f.z); },   // ล็อกทิศตอนถึงจุด (เหมือนนก/ช้าง) ไม่ใช่ตอนฉากเริ่ม
    async show(sceneId, reuse = false) {
      clearActor(); id = sceneId; growled = false;
      if (reuse && saved) { T = saved.T; th0 = saved.th0; growled = saved.growled; saved = null; if (T >= END) { state = 'gone'; return; } }
      else { T = 0; if (lockedTh != null) th0 = lockedTh; else { const f = ctx.gazeDir(); th0 = Math.atan2(f.x, f.z); } lockedTh = null; }
      await spawn();
    },
    hide() { clearActor(); id = null; state = 'none'; saved = null; ctx.releaseCache(['tiger:']); },
    hideKeepPlace() { saved = { T, th0, growled }; clearActor(); ctx.releaseCache(['tiger:']); },

    update(dt, t) {
      if (!id || !actor) return;
      if (!hold) T += dt;
      if (T >= END) { clearActor(); state = 'gone'; ctx.releaseCache(['tiger:']); return; }
      const tg = evalAt(T), { anim, holder, fix, mats } = actor, k = Math.min(1, dt * 6);
      anim.pose.pitch += (tg.pitch - anim.pose.pitch) * k; anim.pose.yaw += (tg.yaw - anim.pose.yaw) * k;
      anim.tailMul += (tg.tailMul - anim.tailMul) * k; anim.shake = tg.shake;
      if (cur.phase === 'growl' && !growled) { growled = true; if (ctx.sound) ctx.sound('tiger_growl'); }
      // เดิน: ตัวโยกต่ำ + เอียงสลับ (ขาไม่ก้าว เพราะโมเดลไม่มีกระดูก)
      const bob = cur.moving ? Math.abs(Math.sin(T * 2 * Math.PI * 0.9)) * 0.045 : 0;
      holder.position.set(cur.x, cur.y + bob, cur.z); holder.rotation.y = cur.yaw;
      holder.rotation.x = cur.moving ? Math.sin(T * 2 * Math.PI * 0.9) * 0.015 : 0;
      fix.rotation.z = cur.moving ? Math.sin(T * 2 * Math.PI * 0.45) * 0.03 : 0;
      if (Math.abs(cur.opacity - actor.lastOp) > 0.005) { actor.lastOp = cur.opacity; mats.forEach((m) => { m.opacity = cur.opacity; }); holder.visible = cur.opacity > 0.01; }
      anim.update(dt);
    },

    // ภาพหายาก: ช่วง "มองกล้อง" (หยุด หันมา คำราม) และเสืออยู่ในกรอบภาพ
    rareMoment() {
      if (!actor || !['look', 'growl'].includes(cur.phase)) return null;
      v1.set(cur.x, cur.y + 0.8, cur.z).project(camera);
      return (v1.z < 1 && Math.abs(v1.x) < 1 && Math.abs(v1.y) < 1) ? { label: 'เสือโคร่งหันมามอง' } : null;
    },
    activeId: () => (id && (state === 'run') ? id : null),
    shown: () => state === 'run' && !!actor && cur.opacity > 0.05,
    spraying: () => false,
    targetWorld(out) { return out.set(cur.x, cur.y + 0.8, cur.z); },
    info: () => ({ state, T: +T.toFixed(1), phase: cur.phase, opacity: +cur.opacity.toFixed(2), phiDeg: +(Math.atan2(Math.sin(Math.atan2(cur.x, cur.z) - th0), Math.cos(Math.atan2(cur.x, cur.z) - th0)) * 180 / Math.PI).toFixed(0), moving: cur.moving }),
    debugT(sec) { T = sec; },
    debugHold(on) { hold = !!on; },
    tigerAnimator: () => (actor ? actor.anim : null),
  };
}
