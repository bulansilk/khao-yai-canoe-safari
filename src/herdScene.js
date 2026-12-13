// herdScene.js — ฉาก AR ที่ "จุดสิ้นสุด ก่อนกลับเรือ" (checkpoint { scene: 'pier_finish' }) ใช้ HerdScene จาก finale.js (ของ BL) ต่อเข้ากับเกม
// แทน endScene.js เดิม · ขั้นตอน: โหลดโมเดล → กด "เริ่มโชว์" → สัตว์โผล่ทีละตัว + แฮ็คส์โก้บินเข้ามา → ปุ่ม "ท่าถ่ายรูป" (photoMoment แล้วกดชัตเตอร์ให้) / "เปลี่ยนท่าจัด" / "ดูโชว์อำลา" (เวที finaleShow.js)
// ต้องเข้ากับ sceneHub.js (has/show/hide/update/... ) และมี subjects() ให้แตะทักทาย/ถ่ายรูปสัตว์ได้ทีละตัว
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HerdScene, FINALE_FILES, FORMATIONS, FORMATION_NAMES } from './finale.js';
import * as snd from './finaleAudio.js';
import { assetUrl } from './config.js';
import { uiUrl } from './collection.js';

export const HERD_SCENES = { pier_finish: { name: 'จุดสิ้นสุด', animals: [] } };
// ชื่อ actor ใน finale.js → id สัตว์ในเกม (สมุด/คะแนน/เสียง)
const SPECIES_OF = { mom: 'elephant', calfA: 'elephant', calfB: 'elephant', gaur: 'gaur', deer: 'deer', takong: 'takong', macaque: 'macaque', gibbon: 'gibbon', tiger: 'tiger', bird: 'hornbill' };

export function createHerdScene(ctx) {
  const { scene, camera, waterY, renderer } = ctx;
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const loader = new GLTFLoader(), box = new THREE.Box3();
  let id = null, state = 'idle', herd = null, ui = null, token = 0, th0 = 0, lockedTh = null, started = false, lastVoice = 0, momentUntil = 0, mounted = [];

  const load = (file) => new Promise((res, rej) => loader.load(assetUrl('models', file), (g) => { ctx.deinterleave(g.scene); res(g.scene); }, undefined, rej));

  function makeUi() {
    const el = document.createElement('div'); el.id = 'endUi';
    el.innerHTML = `<div class="enLoad"><b>กำลังเตรียมโชว์ที่จุดสิ้นสุด…</b><i><u></u></i></div>
      <div class="enStart" hidden><button class="plank orange" data-act="start"><span>แตะเพื่อเริ่มโชว์</span></button><p>ยกกล้องมองไปที่ผิวน้ำข้างหน้าเรือ</p></div>
      <div class="enAfter herd" hidden><button class="hbtn" data-act="pose">📸 ท่าถ่ายรูป</button><button class="hbtn orange" data-act="form">🔀 ท่าจัด</button><button class="hbtn" data-act="show">🎉 โชว์อำลา</button><button class="hbtn wood" data-act="close">✕</button></div>`;
    document.body.append(el);
    const u = { el, load: el.querySelector('.enLoad'), start: el.querySelector('.enStart'), after: el.querySelector('.enAfter'), bar: el.querySelector('.enLoad u') };
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; const act = b.dataset.act;
      if (act === 'start') begin();
      else if (act === 'show') window.dispatchEvent(new CustomEvent('kyc:finale'));
      else if (act === 'close') u.after.hidden = true;
      else if (act === 'form') nextFormation();
      else if (act === 'pose') pose(b);
    });
    return u;
  }

  function nextFormation() {
    if (!herd) return; const keys = Object.keys(FORMATIONS), n = keys[(keys.indexOf(herd.formationName) + 1) % keys.length];
    herd.setFormation(n); ctx.showToast('จัดท่า: ' + FORMATION_NAMES[n]);
  }
  async function pose(btn) {
    if (!herd) return; btn.disabled = true; snd.pop();
    try {
      await herd.photoMoment(); momentUntil = ctx.now() + 1.4;                        // ช่วงนี้ถ่าย = ภาพหายาก "ทั้งฝูงโพสท่า"
      const sh = document.getElementById('shutter'); if (sh && !sh.hidden) sh.click();  // ถ่ายตอนจังหวะพีค (ผ่านปุ่มชัตเตอร์ปกติ → ได้กรอบ/สติกเกอร์/คะแนน)
    } finally { setTimeout(() => { btn.disabled = false; }, 1500); }
  }
  function begin() {
    if (!herd || started) return; started = true; ui.start.hidden = true; snd.unlock(); snd.startMusic();
    herd.setDistance(50);                                                              // < 85 ม. นกบินเข้า · < 60 ม. สัตว์โผล่ทีละตัว
    setTimeout(() => { if (ui && started) ui.after.hidden = false; }, 9000);
  }

  function destroy() {
    token++; state = 'idle'; started = false;
    if (herd) { root.remove(herd.group); herd.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); }); herd = null; }
    root.visible = false; camera.layers.disable(1); snd.stopMusic();
    if (ui) { ui.el.remove(); ui = null; }
  }

  return {
    has: (sid) => !!HERD_SCENES[sid],
    nameOf: (sid) => HERD_SCENES[sid].name,
    animalsOf: (sid) => HERD_SCENES[sid].animals,
    lockPlace() { const f = ctx.gazeDir(); lockedTh = Math.atan2(f.x, f.z); },
    async show(sceneId, reuse = false) {
      destroy(); id = sceneId; state = 'loading'; const my = token;
      if (!reuse || lockedTh != null) { if (lockedTh != null) th0 = lockedTh; else { const f = ctx.gazeDir(); th0 = Math.atan2(f.x, f.z); } lockedTh = null; }
      root.rotation.y = th0; root.position.set(0, waterY, 0); root.visible = true;
      ui = makeUi();
      const style = ctx.getStyle() === 'real' ? 'real' : 'cute', files = FINALE_FILES[style], models = {};
      try {
        const keys = Object.keys(files); let done = 0;
        await Promise.all(keys.map(async (k) => { try { models[k] = await load(files[k]); } catch (e) { console.warn('[herd] โหลดไม่สำเร็จ', files[k], e); } done++; if (ui) ui.bar.style.width = (done / keys.length * 100) + '%'; }));
        if (my !== token) return;
        herd = new HerdScene(models, { style, formation: 'water_party' });
        herd.onReveal = (actor) => { const sp = SPECIES_OF[actor], t = ctx.now(); if (sp && t - lastVoice > 0.8) { lastVoice = t; ctx.playVoice(sp); } };
        herd.onStage = (s) => { if (s === 'bird') ctx.sound('hornbill_call'); };
        root.add(herd.group); renderer.localClippingEnabled = true; camera.layers.enable(1);       // สัตว์ชั้นหน้า (layer 1) ต้องมองเห็น · ตัดส่วนใต้น้ำ
      } catch (e) { console.error(e); ctx.showToast('โหลดโชว์จุดสิ้นสุดไม่สำเร็จ'); destroy(); return; }
      ui.load.hidden = true; ui.start.hidden = false; state = 'run';
    },
    hide() { destroy(); id = null; },
    hideKeepPlace() { destroy(); },
    update(dt) { if (!herd || state !== 'run') return; herd.update(dt, camera); },
    // กรอบ (world) ของสัตว์ที่มองเห็น ให้แตะ/ถ่ายรูปได้ทีละตัว
    subjects() {
      if (!herd || !started) return null;
      const out = [];
      for (const a of Object.values(herd.actors)) {
        const sp = SPECIES_OF[a.id]; if (!sp || !a.visible || !a.holder.visible || a.k < 0.6) continue;
        box.setFromObject(a.face || a.holder); if (box.isEmpty()) continue;
        out.push({ id: sp, box: box.clone() });
      }
      return out;
    },
    rareMoment() { return herd && ctx.now() < momentUntil ? { label: 'ทั้งฝูงโพสท่า' } : null; },
    activeId: () => (id && state === 'run' ? id : null),
    shown: () => state === 'run' && !!herd && started,
    spraying: () => false,
    targetWorld(out) { return out.set(Math.sin(th0) * 9, waterY + 1, Math.cos(th0) * 9); },
    info: () => ({ state, formation: herd ? herd.formationName : null }),
    endBegin: () => begin(),                                                   // ปุ่มทดสอบ: เริ่มโดยไม่ต้องแตะ
  };
}
