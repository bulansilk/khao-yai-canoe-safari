// signLock.js — "ล็อกตำแหน่งด้วยป้าย": GPS บอกว่าใกล้จุดไหน → เปิดกล้องหาป้ายของจุดนั้น → เจอป้ายแล้ววางโมเดลสัตว์จริง (.glb + animator เดิม) ให้ยืนที่ป้ายตำแหน่งเดิมเสมอ
// ต้นแบบของ BL: assets/sign_ar_lock/sign-ar/index.html (MindAR image tracking) · ป้าย A4 กว้าง 0.21 ม. = 1 หน่วยในเนื้อหา
// ตั้งค่าต่อจุดในแอดมิน: checkpoint.sign = { id: <ชื่อสัตว์ของป้าย>, ox: ซ้าย-ขวา, oz: ยื่นจากป้าย, sc: ตัวคูณขนาด }  (ox/oz หน่วยเป็น "ความกว้างป้าย")
// หาป้ายไม่เจอใน 10 วินาที → แสดงสัตว์แบบไม่ล็อก (วางข้างหน้ากล้อง) พร้อมคำแนะนำ "ส่องไปที่ป้ายไม้" และยังหาต่อ เจอเมื่อไรก็ล็อก
import * as THREE from 'three';
import { QuadrupedAnimator } from './drink.js';
import { AlertBehavior, EarPerk, fixAxis, limitHeadByHeight, setMuzzle } from './alert.js';
import { ElephantAnimator } from './elephant.js';
import { MacaqueFamily } from './macaque.js';
import { TakongAnimator } from './takong.js';
import { MOTIONS } from './animals.js';

export const SIGN_IDS = ['elephant', 'gaur', 'tiger', 'hornbill', 'deer', 'macaque', 'takong', 'gibbon'];      // ลำดับ = ลำดับป้ายใน targets.bin
export const SIGN_W = 0.21;                                  // ความกว้างป้าย A4 (เมตร) = 1 หน่วยเนื้อหา
export const SIGN_DEFAULTS = { ox: 0.75, oz: 0.35, sc: 1 };
const FALLBACK_MS = 10000, LOST_HOLD_S = 1.2;
const SIDE_TURN = 1.05;                                      // เอียงข้าง ~60° ตอนล็อกกับป้าย
const BASE = import.meta.env.BASE_URL;

export function createSignLock(ctx) {
  const { scene, camera, video } = ctx;
  let controller = null, dims = null, loading = null;       // ตัวตรวจป้าย (โหลดครั้งเดียว ใช้ต่อได้)
  let S = null;                                              // สถานะจุดที่กำลังทำงาน
  const anchor = new THREE.Group(); anchor.matrixAutoUpdate = false; camera.add(anchor);      // อยู่ในกรอบกล้อง: พิกัด MindAR เป็นพิกัดเทียบกล้อง
  if (!camera.parent) scene.add(camera);
  const baseFov = camera.fov, tmpA = new THREE.Matrix4(), tmpB = new THREE.Matrix4(), box = new THREE.Box3();

  // ---------- โหลดตัวตรวจจับป้าย ----------
  async function ensureController() {
    if (controller) return controller;
    if (loading) return loading;
    loading = (async () => {
      await import(/* @vite-ignore */ new URL(BASE + 'vendor/mind-ar/mindar-image.prod.js', location.href).href);
      const { Controller } = window.MINDAR.IMAGE;
      video.setAttribute('width', video.videoWidth); video.setAttribute('height', video.videoHeight);      // MindAR อ่านค่านี้
      const c = new Controller({ inputWidth: video.videoWidth, inputHeight: video.videoHeight, filterMinCF: 0.001, filterBeta: 1000, warmupTolerance: 3, missTolerance: 6, maxTrack: 1,
        onUpdate: (d) => { if (d.type === 'updateMatrix') onMatrix(d.targetIndex, d.worldMatrix); } });
      const r = await c.addImageTargets(new URL(BASE + 'sign-ar/targets.bin', location.href).href); dims = r.dimensions;
      await c.dummyRun(video);
      controller = c; return c;
    })().finally(() => { loading = null; });
    return loading;
  }
  function onMatrix(i, wm) {
    if (!S || i !== S.index || !wm) return;
    const [w, h] = dims[i];
    // M = S(0.21/w) * worldMatrix * post(จุดกำเนิดกลางป้าย, 1 หน่วย = ความกว้างป้าย)
    tmpA.makeScale(SIGN_W / w, SIGN_W / w, SIGN_W / w); tmpB.fromArray(wm);
    const post = new THREE.Matrix4().compose(new THREE.Vector3(w / 2, h / 2, 0), new THREE.Quaternion(), new THREE.Vector3(w, w, w));
    anchor.matrix.copy(tmpA).multiply(tmpB).multiply(post); anchor.matrixWorldNeedsUpdate = true;
    S.lastSeen = performance.now(); S.ratio = h / w;
    if (!S.locked) lockOn();
  }

  // ---------- โมเดลสัตว์ (เหมือนตัวที่ใช้ในฉากอื่น) ----------
  async function buildAnimal(id) {
    const def = ctx.ANIMALS[id].styles[ctx.getStyle() === 'real' ? 'real' : 'cute'];
    const src = await ctx.loadModel(id, ctx.getStyle() === 'real' ? 'real' : 'cute');
    const model = src.clone(true); ctx.deinterleave(model);
    const holder = new THREE.Group(), face = new THREE.Group(), pivot = new THREE.Group(); pivot.add(model); face.add(pivot); holder.add(face);
    let update = () => {}, F = null;
    const dd = def.drink;
    if ((id === 'gaur' || id === 'deer') && dd) {
      const anim = new QuadrupedAnimator(model, dd.params || {});
      if (dd.axis) fixAxis(anim, dd.axis); if (dd.headMinY != null) limitHeadByHeight(anim, dd.headMinY); if (dd.muzzleYMax != null) setMuzzle(anim, dd.muzzleYMax);
      const beh = dd.alert ? new AlertBehavior(anim, new EarPerk(anim, dd.ears || {}), dd.alert) : null; F = anim.F;
      update = (dt) => { if (beh) beh.update(dt, 0); anim.update(dt); };
    } else if (id === 'elephant') { const a = new ElephantAnimator(model, (def.ele || {}).params || {}); F = a.F; update = (dt) => a.update(dt); }
    else if (id === 'macaque') { const a = new MacaqueFamily(model, (def.macaque || {}).params || {}); update = (dt) => a.update(dt); }
    else if (id === 'takong') { const a = new TakongAnimator(model, (def.takong || {}).params || {}); update = (dt) => a.update(dt); }
    else { const m = MOTIONS[id === 'hornbill' ? 'bouncy' : 'calm']; update = (dt, t) => m(pivot, t); }
    if (F) face.rotation.y = -Math.atan2(F[0], F[2]);                                       // หันหัวออกจากป้าย (เข้าหาคนส่อง)
    return { holder, update, height: def.height || def.length || 1 };
  }

  function lockOn() {
    S.locked = true; S.everLocked = true; if (S.animal) { place(); ctx.playVoice(S.species, 200); }
  }
  // วางสัตว์: ล็อกกับป้าย (ลูกของ anchor, หน่วย = ความกว้างป้าย) หรือไม่ล็อก (อยู่ในโลก ข้างหน้ากล้อง)
  function place() {
    const a = S.animal, o = S.opts; if (!a) return;
    if (S.locked) {
      // ยืนเอียงข้าง หัวหันเข้าหากลางป้าย และให้จุดที่ใกล้คนส่องที่สุดอยู่ที่ระยะ oz (ไม่งั้นตัวยาว 1–2 ม. ยื่นมาชนกล้อง)
      const k = o.sc / SIGN_W, h = a.holder;                                  // โมเดลเป็นเมตร → หน่วยป้าย
      h.parent && h.parent.remove(h); h.position.set(0, 0, 0); h.scale.setScalar(1); h.rotation.set(0, o.ox < 0 ? SIDE_TURN : -SIDE_TURN, 0);
      h.updateWorldMatrix(false, true); const front = box.setFromObject(h).max.z;
      h.position.set(o.ox, -(S.ratio || 1.414) / 2 + 0.05, o.oz - front * k); h.scale.setScalar(k); anchor.add(h);
    } else {
      scene.add(a.holder);
      const f = ctx.gazeDir(), d = Math.max(2.2, Math.min(7, a.height * 2.4));
      a.holder.position.set(f.x * d, ctx.waterY, f.z * d); a.holder.rotation.set(0, Math.atan2(-f.x, -f.z), 0); a.holder.scale.setScalar(o.sc);
    }
    a.holder.visible = true;
  }

  // ---------- เปิด/ปิด ----------
  function makeUi() {
    const el = document.createElement('div'); el.id = 'signUi';
    el.innerHTML = '<div class="sgFrame"><span>ส่องให้ป้ายอยู่ในกรอบ</span></div><div class="sgHint"><b></b></div>';
    document.body.append(el); return { el, frame: el.querySelector('.sgFrame'), hint: el.querySelector('.sgHint b') };
  }
  function fit() {                                                     // ปรับ fov กล้อง 3D ให้ตรงกับกล้องจริง (ภาพวิดีโอแบบ cover เต็มจอ)
    if (!controller) return;
    const W = innerWidth, H = innerHeight, vr = video.videoWidth / video.videoHeight;
    const vh = vr > W / H ? H : W / vr, proj = controller.getProjectionMatrix();
    camera.fov = 2 * Math.atan((1 / proj[5]) * (H / vh)) * 180 / Math.PI; camera.updateProjectionMatrix();
  }
  async function start(cp) {
    stop();
    const sg = cp.sign || {}, index = SIGN_IDS.indexOf(sg.id); if (index < 0) return;
    S = { index, species: sg.id, opts: { ...SIGN_DEFAULTS, ...sg }, t0: performance.now(), lastSeen: -1e9, locked: false, animal: null, ui: makeUi(), fallback: false, ratio: 1.414, tracking: false };
    const me = S;
    buildAnimal(S.species).then((a) => { if (S !== me) return; S.animal = a; a.holder.visible = false; if (S.locked) { place(); ctx.playVoice(S.species, 200); } }).catch((e) => console.error('[sign] โมเดล', e));
    try {
      await ensureController(); if (S !== me) return;
      fit(); controller.processVideo(video); me.tracking = true;
    } catch (e) { console.error('[sign] เปิดตัวตรวจป้ายไม่ได้', e); if (S === me) me.t0 = -1e9; }        // เปิดไม่ได้ → ไปโหมดไม่ล็อกทันที
  }
  function stop() {
    if (!S) return; const s = S; S = null;
    if (controller && s.tracking) controller.stopProcessVideo();
    if (s.animal) { const h = s.animal.holder; h.parent && h.parent.remove(h); h.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    s.ui.el.remove(); camera.fov = baseFov; camera.updateProjectionMatrix();
  }
  function update(dt, t) {
    if (!S) return;
    const now = performance.now(), since = (now - S.lastSeen) / 1000;
    if (S.locked && since > LOST_HOLD_S) { S.locked = false; S.fallback = false; S.t0 = now; if (S.animal) S.animal.holder.visible = false; }     // หลุดนาน → กลับไปหาป้าย
    if (!S.locked && !S.fallback && now - S.t0 > FALLBACK_MS && S.animal) { S.fallback = true; place(); ctx.playVoice(S.species, 200); }
    if (S.animal && S.animal.holder.visible) S.animal.update(dt, t);
    S.ui.frame.hidden = S.locked;
    S.ui.hint.textContent = S.locked ? '✓ ล็อกกับป้ายแล้ว' : S.fallback ? 'ส่องไปที่ป้ายไม้' : 'กำลังหาป้าย…';
    S.ui.el.classList.toggle('locked', S.locked);
  }
  return {
    start, stop, update,
    active: () => !!S,
    state: () => (S ? { species: S.species, locked: S.locked, fallback: S.fallback, visible: !!(S.animal && S.animal.holder.visible), tracking: S.tracking } : null),
    subjects() { if (!S || !S.animal || !S.animal.holder.visible) return null; S.animal.holder.updateWorldMatrix(true, true); box.setFromObject(S.animal.holder); return box.isEmpty() ? null : [{ id: S.species, box: box.clone() }]; },
    fit: () => { if (S) fit(); },
  };
}
