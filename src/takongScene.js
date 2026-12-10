// takongScene.js — จุด "ตะกองผึ่งแดดบนขอนไม้" (ก่อนถึงช่องแคบหัวมุด)
//
// ลำดับ: ถึงจุด → ผู้เล่นเล็งวงกลมกลางจอไปที่ขอนไม้จริงแล้วแตะ → ตะกอง AR ขึ้นไปเกาะ ณ จุดที่เล็ง (ผึ่งแดด ผงกหัว หางกระดิก)
//        → มีเวลา 8–10 วินาที หรือเข้าใกล้เกินระยะ → กระโดดลงน้ำหนี (น้ำกระเซ็น + วงน้ำ) แล้วหายไป
//        ถ่ายรูปทันตอนยังเกาะอยู่ในกรอบ = "ภาพหายาก"
// ไม่มี tracking ตำแหน่งจริง: ขอนไม้ = จุดที่ผู้เล่นเล็งตอนแตะ (ตามระนาบสูงเหนือผิวน้ำ LOG_H)
import * as THREE from 'three';
import { TakongAnimator } from './takong.js';

export const TAKONG_SCENES = { takong_log: { name: 'ตะกอง', animals: ['takong'] } };

const LOG_H = 0.45;          // ความสูงขอนไม้เหนือผิวน้ำ (เมตร) — ค่าประมาณ ปรับตามหน้างาน
const MIN_D = 2.5, MAX_D = 12;   // ระยะวางตะกองจากผู้เล่น (เมตร)
const STAY = [8, 10];        // เวลาที่ถ่ายได้ (วินาที) ก่อนตะกองหนีเอง
const JUMP_SEC = 0.55, JUMP_DIST = 1.6, JUMP_H = 0.5, DIVE_SEC = 0.7;
const rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

function softTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(235,248,255,1)'); grad.addColorStop(0.55, 'rgba(235,248,255,0.55)'); grad.addColorStop(1, 'rgba(235,248,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createTakongScene(ctx) {
  const { scene, camera, waterY } = ctx;
  const root = new THREE.Group(); scene.add(root);

  // ---- น้ำกระเซ็น (particles ในพิกัดโลก) ----
  const CAP = 100, sPos = new Float32Array(CAP * 3), sVel = new Float32Array(CAP * 3), sLife = new Float32Array(CAP);
  for (let i = 0; i < CAP; i++) sPos[i * 3 + 1] = -999;
  const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sPts = new THREE.Points(sGeo, new THREE.PointsMaterial({ size: 0.11, map: softTexture(), transparent: true, depthWrite: false, opacity: 0.95 }));
  sPts.frustumCulled = false; scene.add(sPts);
  function splash(p) {
    for (let j = 0; j < CAP; j++) {
      const a = Math.random() * Math.PI * 2, h = 0.8 + Math.random() * 1.8;
      sPos[j * 3] = p.x + Math.cos(a) * 0.1; sPos[j * 3 + 1] = p.y + 0.05; sPos[j * 3 + 2] = p.z + Math.sin(a) * 0.1;
      sVel[j * 3] = Math.cos(a) * h; sVel[j * 3 + 1] = 2.2 + Math.random() * 2.4; sVel[j * 3 + 2] = Math.sin(a) * h;
      sLife[j] = 0.6 + Math.random() * 0.6;
    }
  }
  function stepSplash(dt) {
    let any = false;
    for (let j = 0; j < CAP; j++) {
      if (sLife[j] <= 0) continue;
      sLife[j] -= dt; sVel[j * 3 + 1] -= 9 * dt;
      sPos[j * 3] += sVel[j * 3] * dt; sPos[j * 3 + 1] += sVel[j * 3 + 1] * dt; sPos[j * 3 + 2] += sVel[j * 3 + 2] * dt;
      if (sLife[j] <= 0 || sPos[j * 3 + 1] <= waterY + 0.01) { sLife[j] = 0; sPos[j * 3 + 1] = -999; }
      any = true;
    }
    if (any) sGeo.attributes.position.needsUpdate = true;
  }
  function clearSplash() { sLife.fill(0); for (let i = 0; i < CAP; i++) sPos[i * 3 + 1] = -999; sGeo.attributes.position.needsUpdate = true; }

  // ---- สถานะ ----
  // 'none' | 'await' (รอแตะที่ขอน) | 'bask' (ผึ่งแดด) | 'flee' (กระโดด) | 'dive' (จมน้ำ) | 'gone'
  let id = null, state = 'none', actor = null, token = 0, enterAt = -1, saved = null;
  const pos = new THREE.Vector3(), away = new THREE.Vector3(), v1 = new THREE.Vector3();
  let yaw = 0, remaining = 0, total = 9, jump = null, dive = 0, hold = false;   // hold = ตัวช่วยทดสอบ: หยุดนับเวลาถอยหลัง

  function clearActor() {
    token++;
    if (actor) { root.remove(actor.holder); ctx.disposeModel(actor.holder); actor = null; }
    enterAt = -1;
  }

  async function spawn() {
    const my = token, st = ctx.getStyle(), def = ctx.ANIMALS.takong.styles[st];
    let model;
    try { model = await ctx.loadModel('takong', st); } catch (e) { console.error(e); ctx.showToast('โหลดตะกองไม่สำเร็จ'); return; }
    if (my !== token) return;                               // ผู้เล่นออกจากจุด/สลับสไตล์ระหว่างโหลด
    const inst = model.clone(true); ctx.deinterleave(inst);
    const anim = new TakongAnimator(inst, (def.takong || {}).params || {});
    const fix = new THREE.Group(); fix.rotation.y = -Math.atan2(anim.F[0], anim.F[2]); fix.add(inst);   // หัว = +Z ของ holder
    const holder = new THREE.Group(); holder.rotation.order = 'YXZ'; holder.add(fix);
    holder.position.copy(pos); holder.rotation.y = yaw; holder.scale.setScalar(0.01);
    root.add(holder); actor = { holder, anim }; enterAt = ctx.now();
  }

  // เล็งกลางจอ → จุดที่ลำแสงตัดระนาบขอนไม้ (สูงเหนือผิวน้ำ LOG_H)
  function placeFromGaze() {
    const dir = v1.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const planeY = waterY + LOG_H;                         // ติดลบ (ต่ำกว่าสายตา)
    if (dir.y > -0.03) { ctx.showToast('เล็งลงไปที่ขอนไม้ แล้วแตะอีกครั้ง'); return false; }
    const t = planeY / dir.y, dh = Math.hypot(dir.x, dir.z) * t;
    const k = Math.min(Math.max(dh, MIN_D), MAX_D) / (Math.hypot(dir.x, dir.z) * t || 1);
    const hx = dir.x * t * k, hz = dir.z * t * k;
    pos.set(hx, planeY, hz);
    const toPlayer = v1.set(-hx, 0, -hz).normalize();
    yaw = Math.atan2(toPlayer.x, toPlayer.z) + 0.7;        // หันเฉียงเข้าหาผู้เล่น (3/4) เห็นหัวและลำตัว
    away.set(hx, 0, hz).normalize();
    return true;
  }

  function flee(reason) {
    if (state !== 'bask' || !actor) return false;
    state = 'flee'; ctx.setTimer(null);
    actor.anim.mode = 'flee';
    const from = actor.holder.position.clone(), to = from.clone().addScaledVector(away, JUMP_DIST); to.y = waterY;
    jump = { t: 0, from, to, yawFrom: actor.holder.rotation.y, yawTo: Math.atan2(away.x, away.z) };
    ctx.showToast(reason === 'close' ? 'เข้าใกล้เกินไป! ตะกองตกใจกระโดดลงน้ำ' : 'ตะกองกระโดดลงน้ำหนีไปแล้ว');
    return true;
  }

  return {
    has: (sid) => !!TAKONG_SCENES[sid],
    nameOf: (sid) => TAKONG_SCENES[sid].name,
    animalsOf: (sid) => TAKONG_SCENES[sid].animals,

    async show(sceneId, reuse = false) {
      clearActor(); id = sceneId; clearSplash();
      if (reuse && saved) {                                // สลับสไตล์กลางฉาก: กลับมาที่เดิม เวลาที่เหลือเดิม
        const s = saved; saved = null;
        state = s.state; pos.copy(s.pos); yaw = s.yaw; away.copy(s.away); remaining = s.remaining; total = s.total;
        if (state === 'bask') await spawn(); else if (state === 'await') ctx.setLogHint(true);
        return;
      }
      state = 'await'; ctx.setLogHint(true); ctx.setTimer(null);
    },
    needsTap: () => state === 'await',
    async tap() {
      if (state !== 'await') return false;
      if (!placeFromGaze()) return false;
      ctx.setLogHint(false); state = 'loading';
      total = remaining = rnd(STAY[0], STAY[1]);
      await spawn();
      if (id && actor) state = 'bask'; else if (state === 'loading') state = 'await';
      return true;
    },
    flee,
    fleeIfActive(reason) { return flee(reason); },

    hide() {
      clearActor(); id = null; state = 'none'; saved = null; clearSplash();
      ctx.setLogHint(false); ctx.setTimer(null); ctx.releaseCache(['takong:']);
    },
    hideKeepPlace() {
      const keep = state === 'bask' || state === 'await';
      saved = { state: keep ? state : 'gone', pos: pos.clone(), yaw, away: away.clone(), remaining, total };
      clearActor(); ctx.setLogHint(false); ctx.setTimer(null); ctx.releaseCache(['takong:']);
    },

    update(dt, t) {
      stepSplash(dt);
      if (!id || !actor) return;
      const h = actor.holder;
      if (enterAt >= 0) {                                   // โผล่: ขยายขึ้น 0.4 วินาที
        const k = Math.min((t - enterAt) / 0.4, 1); h.scale.setScalar(Math.max(0.01, k)); if (k >= 1) enterAt = -1;
      }
      if (state === 'bask') {
        if (!hold) remaining -= dt;
        ctx.setTimer(Math.max(0, remaining / total));
        if (remaining <= 0) flee('time');
      } else if (state === 'flee') {
        jump.t += dt; const k = Math.min(jump.t / JUMP_SEC, 1);
        h.position.lerpVectors(jump.from, jump.to, k); h.position.y += JUMP_H * 4 * k * (1 - k);   // วิถีโค้ง
        h.rotation.y = jump.yawFrom + angDiff(jump.yawFrom, jump.yawTo) * Math.min(1, k * 2.2);   // หันหลังให้ผู้เล่น
        h.rotation.x = k * 0.8;                              // หัวทิ่มลง
        if (k >= 1) {                                        // ถึงน้ำ: น้ำกระเซ็น + วงน้ำ
          const p = { x: jump.to.x, y: waterY, z: jump.to.z };
          splash(p); ctx.spawnRipple(p, 1.8); setTimeout(() => ctx.spawnRipple(p, 1.1), 200);
          state = 'dive'; dive = 0;
        }
      } else if (state === 'dive') {
        dive += dt; const k = Math.min(dive / DIVE_SEC, 1);
        h.position.y = jump.to.y - 0.4 * k; h.scale.setScalar(Math.max(0.01, 1 - 0.8 * k));
        if (k >= 1) { clearActor(); state = 'gone'; ctx.releaseCache(['takong:']); return; }
      }
      actor.anim.update(dt);
    },

    // ภาพหายาก: ตะกองยังเกาะผึ่งแดดอยู่และอยู่ในกรอบภาพ
    rareMoment() {
      if (state !== 'bask' || !actor) return null;
      v1.copy(actor.holder.position); v1.y += 0.2; v1.project(camera);
      return (v1.z < 1 && Math.abs(v1.x) < 1 && Math.abs(v1.y) < 1) ? { label: 'ตะกองผึ่งแดด' } : null;
    },

    activeId: () => (['await', 'loading', 'bask', 'flee', 'dive'].includes(state) ? id : null),
    shown: () => (['bask', 'flee', 'dive'].includes(state) && !!actor),
    spraying: () => false,
    targetWorld(out) { return out.set(pos.x, pos.y + 0.3, pos.z); },
    info: () => ({ state, remaining: +remaining.toFixed(1) }),
    animator: () => (actor ? actor.anim : null),
    debugHold(on) { hold = !!on; },
  };
}
