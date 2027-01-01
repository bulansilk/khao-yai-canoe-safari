// hobbitScene.js — จุดถ่ายรูป "บ้านฮ็อบบิท" ที่ทุ่งดอกไม้ (บ้านจริง + ตัวละครเทพนิยาย AR รอบบ้าน) — checkpoint { scene: 'hobbit_house' }
//   ลำดับ: ถึงจุด → ยืนหน้าบ้านห่าง ~8–12 ม. (กล้องแนวตั้งกว้างแค่ ~30–40° ต้องถอยไกลถึงเห็นทั้งบ้าน) เล็งวงกลมไปที่ "โคนประตู" แล้วแตะ → ตัวละครโผล่รอบบ้าน
//   นางฟ้า (fairy.js ของ BL) บินเลข 8 รอบบ้านแล้วลงนั่งบนหลังคา · คนแคระ 3 · ลูกยูนิคอร์น · ลูกมังกร ยืนข้างประตู/สนามหญ้า · ปุ่ม "ถ่ายรูปคู่" นับ 3-2-1 ทุกตัวหันหน้าเข้ากล้อง
//   ไม่มี tracking ผนังจริง: ตำแหน่งอิงจุดที่แตะ + ทิศเข็มทิศ (เดินรอบบ้านหรือหมุนเร็วอาจเยื้อง → ปุ่ม "จัดตำแหน่งใหม่")
//   ค่าตำแหน่ง/ขนาดตัวละคร = LAYOUT (หน่วยเมตร x ขวา(ของคนที่ยืนหน้าบ้าน) · z ออกจากบ้านมาหาคน · y สูง) — ปรับหน้างานได้ในโหมดทดสอบ (แผงปรับ) เก็บในมือถือที่ kyc_hobbit_layout
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { assetUrl } from './config.js';
import { FairyAnimator, FairyFlight, SparkleTrail } from './fairy.js';

export const HOBBIT_SCENES = { hobbit_house: { name: 'บ้านฮ็อบบิท', animals: [] } };

export const LAYOUT_DEFAULT = {
  house: { roofY: 3.0, roofZ: -1.2 },                       // ความสูงหลังคา (ม.) และระยะถอยเข้าไปจากหน้าบ้าน — วัดหน้างานแล้วแก้
  fairy: { h: 0.6, flyX: 0, flyZ: 0.8, flyR: 3.4, flyY: 3.6 },
  lantern: { x: -1.7, z: 0.9, h: 1.0 }, basket: { x: 1.7, z: 0.9, h: 1.0 }, sleepy: { x: -3.3, z: 1.3, h: 0.95 },
  unicorn: { x: 3.0, z: 2.6, h: 1.0 }, dragon: { x: -2.6, z: 2.4, h: 0.8 },
};
const KEY = 'kyc_hobbit_layout';
const FILES = (st) => ({
  fairyFly: `hobbit/fairy_fly_${st}.glb`, fairySit: `hobbit/fairy_sit_${st}.glb`, lantern: `hobbit/dwarf_lantern_${st}.glb`, basket: `hobbit/dwarf_basket_${st}.glb`,
  sleepy: `hobbit/dwarf_sleepy_${st}.glb`, unicorn: `hobbit/unicorn_baby_${st}.glb`, dragon: `hobbit/dragon_baby_${st}.glb`,
});
const NAMES = { lantern: 'คนแคระหมวกแดง', basket: 'คนแคระหมวกฟ้า', sleepy: 'คนแคระง่วง', unicorn: 'ลูกยูนิคอร์น', dragon: 'ลูกมังกร', fairy: 'นางฟ้า (วงบิน)', house: 'หลังคา' };
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const smoothstep = (k) => k * k * (3 - 2 * k);
export function loadLayout() {
  const L = JSON.parse(JSON.stringify(LAYOUT_DEFAULT));
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) for (const k in L) Object.assign(L[k], s[k] || {}); } catch { /* ใช้ค่าเริ่มต้น */ }
  return L;
}

function glow() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function blobShadow(tex) { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: 0 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.02; return m; }

export function createHobbitScene(ctx) {
  const { scene, camera, waterY } = ctx;
  const root = new THREE.Group(); root.visible = false; scene.add(root);     // กลุ่มของบ้านทั้งหมด: ตำแหน่ง = โคนประตู, +Z = หันออกมาหาคนที่ยืนถ่าย
  const loader = new GLTFLoader(), glowTex = glow();
  let id = null, state = 'none', token = 0, L = loadLayout(), anchor = null, saved = null, ui = null;
  const chars = {};                                 // key → { holder, body, update(dt,t), base:{x,z}, sway }
  let fairy = null, trail = null, flight = null, sitModel = null, sitAnim = null, fairyState = 'fly', landT = 0, landFrom = new THREE.Vector3(), burst = 0, poseUntil = 0, shotBusy = false;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

  const load = (f) => new Promise((res, rej) => loader.load(assetUrl('models', f), (g) => { ctx.deinterleave(g.scene); res(g.scene); }, undefined, rej));
  function normalize(model, h) {          // เท้าที่ y=0 กึ่งกลาง x/z=0 สูง h เมตร
    const g = new THREE.Group(); g.add(model); g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(model), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    model.position.set(-c.x, -b.min.y, -c.z); const k = h / (s.y || 1); const out = new THREE.Group(); out.add(g); g.scale.setScalar(k); return { group: out, k };
  }

  // ---- วางบ้านจากจุดที่เล็ง (ระนาบพื้น = waterY เหมือนฉากตะกอง) ----
  function placeFromGaze() {
    const dir = v1.set(0, 0, -1).applyQuaternion(camera.quaternion);
    if (dir.y > -0.03) { ctx.showToast('เล็งลงไปที่โคนประตูบ้าน แล้วแตะอีกครั้ง'); return false; }
    const t = waterY / dir.y, hd = Math.hypot(dir.x, dir.z) * t, k = Math.min(Math.max(hd, 4), 25) / (hd || 1);
    const hx = dir.x * t * k, hz = dir.z * t * k;
    anchor = { x: hx, z: hz, yaw: Math.atan2(-hx, -hz) };              // +Z ของกลุ่ม → ชี้กลับมาหาคนที่ยืนอยู่
    applyAnchor(); return true;
  }
  function applyAnchor() { root.position.set(anchor.x, waterY, anchor.z); root.rotation.y = anchor.yaw; }

  // ---- ตัวละครแต่ละตัว ----
  function faceCamera(c, dt, strength) {      // หันเข้าหากล้องช้าๆ (จำกัดไม่เกิน ±75° จากหน้าบ้าน)
    root.updateMatrixWorld(); c.holder.getWorldPosition(v2);
    const want = Math.atan2(camera.position.x - v2.x, camera.position.z - v2.z) - root.rotation.y;
    const lim = strength >= 1 ? Math.PI : 1.3, t = Math.max(-lim, Math.min(lim, angDiff(0, want)));
    c.holder.rotation.y += angDiff(c.holder.rotation.y, t) * Math.min(1, dt * (strength >= 1 ? 6 : 2));
  }
  function makeChar(key, model, L0, extra) {
    const { group } = normalize(model, L0.h); const holder = new THREE.Group(), body = new THREE.Group(); body.add(group); holder.add(body);
    holder.position.set(L0.x, 0, L0.z); root.add(holder);
    const sh = blobShadow(shadowTex); sh.scale.setScalar(L0.h * 0.45); holder.add(sh);
    const c = { key, holder, body, h: L0.h, t0: Math.random() * 10, ev: 0, evT: 2 + Math.random() * 4, ...extra }; chars[key] = c; return c;
  }
  function idle(c, t, dt) {
    const s = Math.sin(t + c.t0);
    c.evT -= dt; if (c.evT <= 0 && c.ev <= 0) { c.ev = 1.4; c.evT = 5 + Math.random() * 5; } c.ev = Math.max(0, c.ev - dt);
    const e = c.ev > 0 ? Math.sin((1 - c.ev / 1.4) * Math.PI) : 0;            // 0→1→0 ตามจังหวะท่า
    const b = c.body; b.rotation.set(0, 0, 0); b.position.y = 0; b.scale.set(1, 1, 1);
    if (c.key === 'lantern') { b.rotation.z = Math.sin(t * 1.6 + c.t0) * 0.03 - e * 0.13 * Math.sin(t * 9); b.position.y = Math.abs(Math.sin(t * 1.6)) * 0.015 + e * 0.05; }         // โบกต้อนรับ: ตัวเอียงโยก
    else if (c.key === 'basket') { b.position.y = Math.sin(t * 2 + c.t0) * 0.012 + e * 0.06; b.rotation.x = e * 0.16; b.rotation.z = Math.sin(t * 1.3) * 0.02; }                                // ยกตะกร้า: โน้มตัวยื่นให้ดู
    else if (c.key === 'sleepy') {
      if (c.startle > 0) { c.startle -= dt; const k = Math.max(0, c.startle) / 0.9; b.position.y = Math.sin((1 - k) * Math.PI) * 0.3; b.scale.set(1 - 0.06 * Math.sin((1 - k) * Math.PI), 1 + 0.08 * Math.sin((1 - k) * Math.PI), 1); }
      else { b.scale.y = 1 + 0.012 * Math.sin(t * 1.2); b.rotation.x = 0.05 + 0.04 * Math.sin(t * 0.7); b.rotation.z = Math.sin(t * 0.5) * 0.02; }                                              // หลับ: หายใจ+พยักหน้าง่วง
    } else if (c.key === 'unicorn') { b.rotation.z = Math.sin(t * 2.2) * 0.025; b.rotation.x = e * 0.28; b.position.y = -e * 0.05; }                                                              // ก้มดมดอกไม้
    else if (c.key === 'dragon') { b.position.y = Math.abs(Math.sin(t * 2.4)) * 0.01; b.rotation.z = Math.sin(t * 1.1) * 0.03; if (c.wings) c.wings.update(dt, 0.3); if (e > 0.99 || (c.ev > 0 && c.ev < 0.02)) puff(c); }
  }
  // ควันวิ้งของลูกมังกร
  const puffs = []; function puff(c) {
    for (let i = 0; i < 6; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xd9c8ff, transparent: true, depthWrite: false, opacity: 0.8, blending: THREE.AdditiveBlending })); sp.scale.setScalar(0.12); c.holder.localToWorld(sp.position.set((Math.random() - 0.5) * 0.1, c.h * 0.62, c.h * 0.35)); scene.add(sp); puffs.push({ sp, v: new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.3 + Math.random() * 0.3, (Math.random() - 0.5) * 0.3), age: 0 }); }
  }
  function stepPuffs(dt) { for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.age += dt; p.sp.position.addScaledVector(p.v, dt); p.sp.scale.setScalar(0.12 + p.age * 0.25); p.sp.material.opacity = Math.max(0, 0.8 - p.age * 0.6); if (p.age > 1.4) { scene.remove(p.sp); p.sp.material.dispose(); puffs.splice(i, 1); } } }

  function clearAll() {
    token++;
    for (const k in chars) { ctx.disposeModel(chars[k].holder); root.remove(chars[k].holder); delete chars[k]; }
    if (fairy) { root.remove(fairy.holder); ctx.disposeModel(fairy.holder); }
    if (trail) { scene.remove(trail.points); trail.points.geometry.dispose(); trail = null; }
    for (const p of puffs) scene.remove(p.sp); puffs.length = 0;
    fairy = null; flight = null; sitModel = null; sitAnim = null; root.visible = false; removeUi();
  }

  async function spawn() {
    const my = token, st = ctx.getStyle() === 'real' ? 'real' : 'cute', F = FILES(st), M = {};
    L = loadLayout(); setUiState('load');
    try { await Promise.all(Object.entries(F).map(async ([k, f]) => { M[k] = await load(f); })); } catch (e) { console.error('[hobbit]', e); ctx.showToast('โหลดตัวละครไม่สำเร็จ'); return false; }
    if (my !== token) return false;
    makeChar('lantern', M.lantern, L.lantern); makeChar('basket', M.basket, L.basket); makeChar('sleepy', M.sleepy, L.sleepy, { startle: 0 });
    makeChar('unicorn', M.unicorn, L.unicorn);
    const dr = makeChar('dragon', M.dragon, L.dragon); try { dr.wings = new FairyAnimator(dr.body, { amp: 22, bias: 8, freq: 1.6, bob: 0, wingStart: 0.3, wingFull: 0.55 }); } catch (e) { console.warn('[hobbit] ปีกมังกร', e); }
    // นางฟ้า: โมเดลบิน + โมเดลนั่ง (สลับตอนลงเกาะ)
    const holder = new THREE.Group(), fly = normalize(M.fairyFly, L.fairy.h).group, sit = normalize(M.fairySit, L.fairy.h).group;
    holder.add(fly); holder.add(sit); sit.visible = false; root.add(holder); sitModel = sit;
    fairy = { holder, fly, sit, animFly: new FairyAnimator(fly, { freq: 3.2 }), animSit: new FairyAnimator(sit, { wingStart: 0.3 }) };
    sitAnim = fairy.animSit;
    flight = new FairyFlight(holder, { center: new THREE.Vector3(L.fairy.flyX, 0, L.fairy.flyZ), radius: L.fairy.flyR, height: L.fairy.flyY, speed: 0.4 });
    trail = new SparkleTrail(scene); fairyState = 'fly'; root.visible = true;
    applyAnchor(); setUiState('run');
    return true;
  }

  // ---- ปุ่ม/หน้าจอ ----
  function removeUi() { if (ui) { ui.el.remove(); ui = null; } }
  function makeUi() {
    removeUi();
    const el = document.createElement('div'); el.id = 'hobUi';
    el.innerHTML = `<div class="hbLoad"><b>กำลังเตรียมตัวละครบ้านฮ็อบบิท…</b></div>
      <div class="hbBtns" hidden><button class="hb orange" data-act="shot">📸 ถ่ายรูปคู่</button><button class="hb" data-act="fairy">🧚 นางฟ้า บิน/นั่ง</button><button class="hb wood" data-act="again">↺ จัดตำแหน่งใหม่</button></div>
      <div class="hbCount" hidden></div>`;
    document.body.append(el);
    el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.act; if (a === 'shot') shoot(); else if (a === 'fairy') toggleFairy(); else if (a === 'again') replace(); });
    ui = { el, load: el.querySelector('.hbLoad'), btns: el.querySelector('.hbBtns'), count: el.querySelector('.hbCount') };
  }
  function setUiState(s) { if (!ui) return; ui.load.hidden = s !== 'load'; ui.btns.hidden = s !== 'run'; }
  function replace() { if (state !== 'run') return; state = 'await'; root.visible = false; if (ui) ui.btns.hidden = true; ctx.setLogHint(true, 'ยืนห่างบ้านราว 8–12 ม. เล็งวงกลมไปที่<b>โคนประตู</b> แล้วแตะ<br />ตัวละครจะโผล่รอบบ้าน'); }
  function toggleFairy() {
    if (!fairy) return;
    if (fairyState === 'fly') { fairyState = 'landing'; landT = 0; landFrom.copy(fairy.holder.position); } else { fairyState = 'fly'; fairy.sit.visible = false; fairy.fly.visible = true; }
  }
  async function shoot() {
    if (shotBusy || state !== 'run') return; shotBusy = true; if (ui) ui.btns.hidden = true;
    if (fairyState === 'fly') { toggleFairy(); await new Promise((r) => setTimeout(r, 3300)); }
    const cnt = ui && ui.count; poseUntil = ctx.now() + 4.5;
    for (const n of ['3', '2', '1']) { if (cnt) { cnt.hidden = false; cnt.textContent = n; } if (n === '1' && chars.sleepy) chars.sleepy.startle = 0.9; await new Promise((r) => setTimeout(r, 800)); }
    if (cnt) cnt.hidden = true; burst = 1.6; if (fairy) { fairy.animSit.cheer(); } 
    await new Promise((r) => setTimeout(r, 450));
    const sh = document.getElementById('shutter'); if (sh && !sh.hidden) sh.click();        // ถ่ายผ่านปุ่มชัตเตอร์ปกติ → แต่งรูป/แชร์
    setTimeout(() => { shotBusy = false; if (ui && state === 'run') ui.btns.hidden = false; }, 1500);
  }

  return {
    has: (sid) => !!HOBBIT_SCENES[sid],
    nameOf: (sid) => HOBBIT_SCENES[sid].name,
    animalsOf: () => [],
    lockPlace() { /* ตำแหน่งบ้านวางด้วยการแตะ ไม่ใช้ทิศตอนถึงจุด */ },
    async show(sceneId, reuse = false) {
      clearAll(); id = sceneId; makeUi();
      if (reuse && saved) { anchor = saved; saved = null; state = 'loading'; await spawn(); if (id && fairy) state = 'run'; return; }
      state = 'await'; setUiState('none'); ctx.setLogHint(true, 'ยืนห่างบ้านราว 8–12 ม. เล็งวงกลมไปที่<b>โคนประตู</b> แล้วแตะ<br />ตัวละครจะโผล่รอบบ้าน');
    },
    needsTap: () => state === 'await',
    async tap() {
      if (state !== 'await' || !placeFromGaze()) return false;
      ctx.setLogHint(false); state = 'loading'; await spawn(); if (id && fairy) state = 'run'; else if (state === 'loading') state = 'await';
      return true;
    },
    hide() { clearAll(); id = null; state = 'none'; saved = null; ctx.setLogHint(false); },
    hideKeepPlace() { saved = state === 'run' || state === 'loading' ? anchor : null; clearAll(); state = 'none'; ctx.setLogHint(false); },
    update(dt, t) {
      stepPuffs(dt);
      if (state !== 'run' || !fairy) return;
      const pose = ctx.now() < poseUntil;
      for (const k in chars) { const c = chars[k]; idle(c, t, dt); faceCamera(c, dt, pose ? 1 : 0.35); }
      // นางฟ้า
      let mode = 'fly';
      if (fairyState === 'fly') { mode = flight.update(dt); }
      else if (fairyState === 'landing') {
        landT += dt / 3; const k = Math.min(1, landT), e = smoothstep(k), roof = v1.set(0, L.house.roofY + 0.02, L.house.roofZ);
        const mid = landFrom.clone().lerp(roof, 0.5); mid.y += 1.2; const a = landFrom.clone().lerp(mid, e), b = mid.clone().lerp(roof, e); fairy.holder.position.copy(a.lerp(b, e));
        fairy.holder.rotation.z *= 0.9; fairy.holder.rotation.x *= 0.9; mode = 'hover';
        root.updateMatrixWorld(); fairy.holder.getWorldPosition(v2); const want = Math.atan2(camera.position.x - v2.x, camera.position.z - v2.z) - root.rotation.y; fairy.holder.rotation.y += angDiff(fairy.holder.rotation.y, want) * Math.min(1, dt * 3);
        if (k >= 1) { fairyState = 'perched'; fairy.fly.visible = false; fairy.sit.visible = true; burst = 0.8; }
      } else {                                                                      // นั่งบนหลังคา หันหน้ามองผู้เล่นตลอด
        mode = 'perch'; fairy.holder.position.set(0, L.house.roofY + 0.02, L.house.roofZ);
        root.updateMatrixWorld(); fairy.holder.getWorldPosition(v2); const want = Math.atan2(camera.position.x - v2.x, camera.position.z - v2.z) - root.rotation.y;
        fairy.holder.rotation.y += angDiff(fairy.holder.rotation.y, want) * Math.min(1, dt * 2); fairy.holder.rotation.z = Math.sin(t / 1.4) * 0.04; fairy.holder.rotation.x = 0;
      }
      if (fairyState === 'perched') { sitAnim.mode = 'perch'; sitAnim.update(dt, 0); } else { fairy.animFly.mode = mode; fairy.animFly.update(dt, fairyState === 'fly' ? flight.speed : 0); }
      burst = Math.max(0, burst - dt);
      const src = fairyState === 'perched' ? sitAnim : fairy.animFly;
      trail.update(dt, src.wandWorld(), (fairyState === 'perched' ? 8 : 40) + burst * 200);
    },
    rareMoment: () => null,
    activeId: () => (['await', 'loading', 'run'].includes(state) ? id : null),
    shown: () => state === 'run' && !!fairy,
    spraying: () => false,
    targetWorld(out) { return out.set(root.position.x, root.position.y + 1.2, root.position.z); },
    info: () => ({ state, anchor, fairy: fairyState, chars: Object.fromEntries(Object.entries(chars).map(([k, c]) => { const w = c.holder.getWorldPosition(new THREE.Vector3()), n = w.clone().project(camera), bb = new THREE.Box3().setFromObject(c.holder), sz = bb.getSize(new THREE.Vector3()); return [k, { w: w.toArray().map((x) => +x.toFixed(2)), ndc: n.toArray().map((x) => +x.toFixed(2)), size: sz.toArray().map((x) => +x.toFixed(2)), vis: c.holder.visible }]; })) }),
    // ---- ปรับหน้างาน (โหมดทดสอบ) ----
    layout: () => L, names: NAMES,
    setLayout(key, patch) { L[key] = { ...L[key], ...patch }; try { localStorage.setItem(KEY, JSON.stringify(L)); } catch { /* เต็ม */ }
      if (key === 'house') return;                                                   // ความสูงหลังคาใช้ทันที
      const c = chars[key]; if (c) { c.holder.position.set(L[key].x, 0, L[key].z); if (patch.h) c.body.parent && c.holder.scale.setScalar(L[key].h / c.h); }
      if (key === 'fairy' && flight) { flight.center.set(L.fairy.flyX, 0, L.fairy.flyZ); flight.r = L.fairy.flyR; flight.y = L.fairy.flyY; } },
    resetLayout() { localStorage.removeItem(KEY); L = loadLayout(); },
    debugShoot: shoot, debugFairy: toggleFairy,
  };
}
