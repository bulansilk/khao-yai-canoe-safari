import { refreshConfig, configVersion, assetUrl } from './config.js';
import * as PG from './progress.js';
import * as TL from './telemetry.js';
import { feature } from './features.js';
import { showAnimalCard, notify, isCardOpen } from './progressUI.js';   // ต้องมาก่อนโมดูลอื่น: ทับ ANIMALS/ไอเทมด้วย config ที่แคชไว้
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import '@fontsource/mitr/thai-500.css';
import '@fontsource/mitr/latin-500.css';
import '@fontsource/mitr/thai-600.css';
import '@fontsource/mitr/latin-600.css';
import '@fontsource/noto-sans-thai/thai-400.css';
import '@fontsource/noto-sans-thai/latin-400.css';
import '@fontsource/noto-sans-thai/thai-600.css';
import '@fontsource/noto-sans-thai/latin-600.css';
import '@fontsource/noto-sans-thai/thai-700.css';
import { QuadrupedAnimator } from './drink.js';
import { createScenes } from './elephantScenes.js';
import { createTakongScene } from './takongScene.js';
import { createTigerScene } from './tigerScene.js';
import { createGibbonScene } from './gibbonScene.js';
import { createHerdScene } from './herdScene.js';
import { createHobbitScene } from './hobbitScene.js';
import { createSignLock } from './signLock.js';
import { initOffline } from './offline.js';
import { initSurvey } from './survey.js';
import * as ZN from './zone.js';
import { startFinaleShow, isFinaleRunning } from './finaleShow.js';
import { initMenu, setMenuVisible } from './menu.js';
import { openDecorate } from './decorate.js';
import { collectAll, clearAll } from './collection.js';
import { SPECIES, PHOTO_W, PHOTO_H, recordShot, seedDemo, clearGuide, guideData } from './guide.js';
import { createMacaqueScene } from './macaqueScene.js';
import { fixAxis, limitHeadByHeight, setMuzzle, EarPerk, AlertBehavior } from './alert.js';
import { createHub } from './sceneHub.js';
import { WingFlapper, LandingFlight } from './wings.js';
import { ANIMALS, MOTIONS, STYLES } from './animals.js';
import { readTestPointFromUrl, loadCheckpoints, startGps, createAudio, saveTestPoint, getPositionOnce } from './gps.js';

const $ = (id) => document.getElementById(id);
const video = $('cam'), canvas = $('scene');
const intro = $('intro'), msg = $('msg'), shutter = $('shutter'), toast = $('toast');
const placeLayer = $('place'), replaceBtn = $('replace');
const gpsChip = $('gps'), arrive = $('arrive'), styleSwitch = $('styleSwitch'), gaurArrow = $('gaurArrow');
initMenu();
// "ถ่ายรูปกับฉาก" ใช้กล้องหน้า — iPhone เปิดกล้องหน้ากับกล้องหลังพร้อมกันไม่ได้ จึงปล่อยกล้องหลังของเกมตอนเข้าหน้านั้น แล้วเปิดคืนตอนออก
{
  let released = false, pausedHere = false;
  window.addEventListener('kyc:selfie', async (e) => {
    if (e.detail === 'open') {
      signLock.stop();                                        // ปล่อยกล้องให้โชว์อำลา/เซลฟี่ → เลิกตรวจป้าย
      const s = video.srcObject; if (s) { s.getTracks().forEach((t) => t.stop()); video.srcObject = null; released = true; }
      if (!paused) { paused = true; pausedHere = true; }                      // พักวงวาดของเกม (ประหยัดเครื่องตอนอยู่หน้าถ่ายรูป/โชว์อำลา)
    } else if (e.detail === 'close') {
      if (pausedHere) { pausedHere = false; if (!straitOn) paused = false; }
      if (released) { released = false; try { await startCamera(); } catch { showToast('เปิดกล้องหลังไม่สำเร็จ ลองกดวางนกใหม่หรือรีเฟรชหน้านะ'); } }
    }
  });
  // โชว์อำลา (finaleShow.js): เริ่มจากอีเวนต์ 'kyc:finale' (เช็กอินจุด type:'finale' / ปุ่ม "จบทริป" / ปุ่มทดสอบ)
  window.addEventListener('kyc:finale', () => { if (!feature('finale')) { showToast('ยังไม่เปิดให้ชมโชว์อำลา'); return; } if (!isFinaleRunning()) startFinaleShow({ ANIMALS, getStyle: () => style, loadModel, deinterleave, disposeModel, createShadow, releaseCache: sceneCtx.releaseCache }); });
}
readTestPointFromUrl();
// สแกน QR ที่เรือ: เปิดลิงก์ ?boat=B07 → จำรหัสเรือไว้ (ใช้ตอนส่งข้อมูลนิรนาม ถ้าผู้เล่นยินยอม) แล้วลบพารามิเตอร์ออกจาก URL
{
  const b = new URLSearchParams(location.search).get('boat');
  if (b && feature('boatCode')) {
    const code = TL.setBoat(b); if (code) ZN.setZone('kayak');       // สแกน QR หัวเรือ = โซนพายคายัค
    history.replaceState(null, '', location.pathname + location.search.replace(/[?&]boat=[^&]*/, '').replace(/^&/, '?'));
    if (code) setTimeout(() => showToast(`ลงเรือ ${code} แล้ว 🛶 พายให้สนุกนะ`), 600);
  }
  // กล่องยินยอมส่งข้อมูลนิรนามหน้าแรก (แสดงเมื่อเกมเชื่อมกับเซิร์ฟเวอร์แอดมิน) — ต้องติ๊กเอง ไม่ติ๊กไว้ล่วงหน้า
  if (!feature('scoring')) { const pb = $('openProgress'); if (pb) pb.hidden = true; }      // ปิดคะแนน = ซ่อนปุ่ม 🏆
  if (TL.available() && feature('telemetry')) {
    const opt = $('telOpt'), chk = $('telCheck'), more = $('telMore'), chip = $('boatChip');
    opt.hidden = false; chk.checked = TL.hasConsent();
    chk.addEventListener('change', () => TL.setConsent(chk.checked));
    $('telMoreBtn').addEventListener('click', (e) => { e.preventDefault(); more.hidden = !more.hidden; });
    const bc = TL.boat(); if (bc) { chip.hidden = false; chip.textContent = '🛶 เรือ ' + bc; }
    TL.initTelemetry();
  }
}

// QR หน้างานของโซน: ?zone=hobbit → เข้าโซนนั้น (ลบพารามิเตอร์ออกจาก URL)
{
  const zp = new URLSearchParams(location.search).get('zone');
  if (zp) { if (ZN.ZONES[zp]) ZN.setZone(zp); history.replaceState(null, '', location.pathname + location.search.replace(/[?&]zone=[^&]*/, '').replace(/^&/, '?')); }
}
// หน้าแรก: ยังไม่รู้โซน → ให้เลือก · รู้แล้ว → ป้ายโซน + ลิงก์เปลี่ยน
function refreshZoneUi() {
  const z = ZN.zone(), pick = $('zonePick'), chip = $('zoneChip'), st = $('start');
  pick.hidden = !!z; st.hidden = !z; chip.hidden = !z;
  if (z) { chip.innerHTML = `โซน: ${ZN.ZONES[z].icon} ${ZN.ZONES[z].name} · <u id="zoneChange">เปลี่ยน</u>`; $('zoneChange').addEventListener('click', () => { ZN.clearZone(); refreshZoneUi(); }); }
  const b = $('boatChip'); if (b && z && z !== 'kayak') b.hidden = true;
  if (offline) offline.refresh();
}
$('zKayak').addEventListener('click', () => { ZN.setZone('kayak'); refreshZoneUi(); });
$('zHobbit').addEventListener('click', () => { ZN.setZone('hobbit'); refreshZoneUi(); });
refreshZoneUi();

// สแกน QR โซนอื่น: เปิดลิงก์ ?claim=cafe|minizoo|flower|atv → ได้ไอเทม/แสตมป์ของโซนนั้น แล้วลบพารามิเตอร์ออกจาก URL
{
  const q = new URLSearchParams(location.search).get('claim');
  if (q && !feature('claims')) { history.replaceState(null, '', location.pathname + location.search.replace(/[?&]claim=[^&]*/, '').replace(/^&/, '?')); setTimeout(() => showToast('QR นี้ยังไม่เปิดใช้งาน'), 600); }
  else if (q) {
    const r = PG.claim(q);
    history.replaceState(null, '', location.pathname + location.search.replace(/[?&]claim=[^&]*/, '').replace(/^&/, '?'));
    if (r.ok) { setTimeout(() => { showToast(r.first ? `ยินดีต้อนรับสู่${r.name}! ได้ของสะสมจากโซนนี้แล้ว` : `${r.name}: เคยรับของโซนนี้แล้ว`); notify(r.events); }, 600); }
    else setTimeout(() => showToast('QR นี้ไม่ถูกต้อง'), 600);
  }
}
refreshConfig();   // ดึง config ใหม่เงียบๆ เก็บไว้ใช้รอบหน้า

// โหมดทดสอบ: เปิดด้วย ?debug=1 (ปิดด้วย ?debug=0) — ใช้งานจริงไม่แสดงข้อมูลระบบ (GPS/fps/ปุ่มจำลอง)
{
  const dp = new URLSearchParams(location.search).get('debug');
  if (dp === '1') localStorage.setItem('kyc_debug', '1');
  if (dp === '0') localStorage.removeItem('kyc_debug');
}
const DEBUG = !!localStorage.getItem('kyc_debug');
{ const b = document.getElementById('build'); if (b) b.textContent = 'เวอร์ชัน ' + __BUILD__ + (configVersion() ? ' · config ' + configVersion() : '') + (DEBUG ? ' · โหมดทดสอบ: เปิด' : ''); }   // ไว้เช็คว่าแอปเป็นของล่าสุด + เปิดโหมดทดสอบอยู่ไหม
// แอปที่เซฟไว้หน้าโฮม (iPhone) ใช้ที่เก็บแยกจาก Safari และเปิดโดยไม่มี ?debug=1 → เปิด/ปิดโหมดทดสอบจากหน้าแรก (แล้วโหลดหน้าใหม่) 2 วิธี:
//   (1) แตะโลโก้หรือบรรทัดเวอร์ชันครบ 5 ครั้งใน 3 วินาที  (2) กดโลโก้หรือบรรทัดเวอร์ชันค้าง 1.5 วินาที
//   ใช้ pointer events (ไม่พึ่ง click ที่ iOS บางครั้งไม่ส่ง) และให้บรรทัดเวอร์ชันนับแตะให้เห็นทีละครั้ง
{
  let taps = [], hold = null;
  const buildEl = document.getElementById('build');
  const label = () => 'เวอร์ชัน ' + __BUILD__ + (configVersion() ? ' · config ' + configVersion() : '') + (DEBUG ? ' · โหมดทดสอบ: เปิด' : '');
  const toggle = () => {
    const turnOn = !localStorage.getItem('kyc_debug');
    if (turnOn) localStorage.setItem('kyc_debug', '1'); else localStorage.removeItem('kyc_debug');
    if (buildEl) buildEl.textContent = turnOn ? 'เปิดโหมดทดสอบแล้ว กำลังโหลดใหม่…' : 'ปิดโหมดทดสอบแล้ว กำลังโหลดใหม่…';
    showToast(turnOn ? 'เปิดโหมดทดสอบแล้ว กำลังโหลดใหม่…' : 'ปิดโหมดทดสอบแล้ว กำลังโหลดใหม่…');
    setTimeout(() => location.reload(), 900);
  };
  const down = () => {
    const now = Date.now(); taps = taps.filter((t) => now - t < 3000); taps.push(now);
    if (taps.length >= 5) { clearTimeout(hold); toggle(); return; }
    if (taps.length >= 2 && buildEl) buildEl.textContent = `แตะอีก ${5 - taps.length} ครั้ง…`;      // ให้เห็นว่านับแล้ว
    clearTimeout(hold); hold = setTimeout(toggle, 1500);
  };
  const up = () => { clearTimeout(hold); if (buildEl && taps.length < 5) setTimeout(() => { if (buildEl.textContent.startsWith('แตะอีก')) buildEl.textContent = label(); }, 3000); };
  for (const el of [document.getElementById('logo'), buildEl]) if (el) {
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());      // กันเมนูกดค้างของ iOS บนรูป
  }
}

const EYE_HEIGHT = 1.4;    // สมมติว่าถือมือถือสูงจากพื้นประมาณ (เมตร)
const MIN_DIST = 1.2;      // วางนกใกล้สุด (เมตร)
const MAX_DIST = 3.5;      // วางนกไกลสุด (เมตร) ไกลกว่านี้นกจะเล็กเกินไป

// ---------- three.js ----------
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 50);
scene.add(new THREE.HemisphereLight(0xffffff, 0x446644, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(2, 4, 2);
scene.add(sun);

const flyGroup = new THREE.Group(); // ตำแหน่ง+ทิศทางตอนบิน
const flyBob = new THREE.Group();   // ตัวสั่นปีก (หลอกว่ากระพือ)
const flyPitch = new THREE.Group(); // เงยหัว/ก้มหัวตาม LandingFlight (pitch)
flyBob.add(flyPitch);
flyGroup.add(flyBob);
flyGroup.visible = false;
scene.add(flyGroup);

// ---------- สัตว์สี่ขาที่จุดเช็คพอยต์ (กระทิงกินน้ำ) ----------
const WATER_Y = -1.2;        // ผิวน้ำต่ำกว่าสายตาประมาณ (เมตร) — นั่งเรือ
const GAUR_DIST = 6;         // ระยะห่าง (เมตร) — ไกลพอให้ปลอดภัยแบบสัตว์ป่าจริง
const GAUR_DELAY_MS = 1500;  // นกลงเกาะแล้วรอกี่มิลลิวินาที กระทิงถึงจะโผล่
const GAUR_BEARING = 0.35;   // เบี่ยงไปทางซ้ายของทิศที่มอง (เรเดียน ≈20°) — มือถือแนวตั้งเห็นกว้างแค่ ±15° จึงมีลูกศรบอกทิศ
const gaurHolder = new THREE.Group();
gaurHolder.visible = false;
scene.add(gaurHolder);
let gaurShown = null, gaurAnim = null, gaurShadow = null, gaurBehavior = null;   // gaurBehavior = ท่าระวังภัยของสัตว์ที่มี alert (กวาง)
let gaurTimer = null, gaurEnterAt = -1;   // หน่วงให้กระทิงมาหลังนกลงเกาะ + จังหวะโผล่ (ค่อยๆ ขยายขึ้น)
let scenes = null, pendingScene = null;   // ฉากช้าง (สร้างหลัง ripple/shadow พร้อม) — ต้องประกาศก่อน showStyle ถูกเรียกครั้งแรก
let gaurPlace = null;        // ตำแหน่ง/ทิศที่วางไว้ตอนถึงจุด — สลับสไตล์แล้วต้องอยู่ที่เดิม
const ripples = [];          // วงน้ำกระเพื่อม (วงแหวนแบนบนผิวน้ำ)
for (let i = 0; i < 14; i++) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.88, 1, 48),
    new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
  );
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  scene.add(m);
  ripples.push({ mesh: m, start: 0, active: false, size: 1 });
}

const birdPivot = new THREE.Group(); // ตัวนี้ขยับ (โยก/กระโดด)
const birdHolder = new THREE.Group(); // ตัวนี้อยู่กับที่ในโลก
birdHolder.add(birdPivot);
scene.add(birdHolder);
birdHolder.visible = false; // ซ่อนจนกว่าผู้เล่นจะแตะวางบนพื้น

// เงากลมใต้เท้านก ช่วยให้ดูยืนบนพื้น
function createShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.7)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.01;
  return mesh;
}
const shadow = createShadow();
birdHolder.add(shadow); // อยู่กับ holder ไม่ขยับตามท่ากระโดด

// ---------- โหลดโมเดลจากรายชื่อสัตว์ (src/animals.js) ----------
const CURRENT_ANIMAL = 'hornbill'; // เฟสนี้มีสัตว์ตัวเดียว
let style = localStorage.getItem('kyc_style');
if (!STYLES.includes(style)) style = 'cute';
const offline = initOffline($('offlineBtn'), () => style, () => ZN.zone() || 'kayak');        // ปุ่มเก็บเกมไว้เล่นออฟไลน์ (หน้าแรก)
const modelCache = {};   // style -> Group (โหลดครั้งเดียวต่อสไตล์)
let activeModel = null;
let activeMotion = MOTIONS.bouncy;
const loader = new GLTFLoader();

const scaleCache = {};   // 'animal:style' -> สเกลของท่ายืน (ท่าบินใช้สเกลเดียวกัน)
const flyOffset = {};   // 'animal:style' -> ตำแหน่งกึ่งกลางของท่าบินท่ากลาง (ท่าปีกขึ้น/ลงใช้ค่าเดียวกัน ลำตัวจะไม่กระตุก)
// variant: 'stand' (ท่าเกาะ/ยืน) | 'fly' (ท่ากางปีก ใช้กับ WingFlapper)
async function loadModel(animalId, st, variant = 'stand') {
  const key = animalId + ':' + st + ':' + variant;
  if (modelCache[key]) return modelCache[key];
  const styleDef = ANIMALS[animalId].styles[st];
  const sKey = animalId + ':' + st;
  const flying = variant === 'fly' || variant === 'flock';           // ท่ากางปีก: fly = แฮ็คส์โก้ (นกนำทาง) · flock = นกกกที่บินวนในฉากจบ (ใช้สเกลเดียวกับท่ายืน)
  if (flying && !scaleCache[sKey]) await loadModel(animalId, st, 'stand');
  const file = variant === 'stand' ? styleDef.file : styleDef[variant].file;   // sleep / alert = โมเดลท่านอนหลับ / นอนตื่น (เสือ)
  return new Promise((resolve, reject) => {
    loader.load(assetUrl('models', file), (gltf) => {
      const model = gltf.scene;
      if (styleDef.tint != null && !flying) {   // ปรับโทนสี: คูณสีพื้นผิว (ใช้กับตะกองสมจริง ให้เขียวเข้มขึ้น)
        const tint = new THREE.Color(styleDef.tint);
        model.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.color && m.color.multiply(tint)); });
      }
      if (flying) {
        model.scale.setScalar(scaleCache[sKey]);
        flyOffset[key] = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
        const c = flyOffset[key];
        model.position.set(-c.x, -c.y, -c.z);
      } else {
        // ท่ายืน: ปรับให้สูงตาม height เมตร วางเท้าไว้ที่ y=0 กึ่งกลางที่ x,z=0
        const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
        // length = ความยาวแนวนอน (ตัวแบนอย่างตะกอง) / height = ความสูง (สัตว์ทั่วไป)
        const sc = styleDef.length ? styleDef.length / Math.max(size.x, size.z) : styleDef.height / (size.y || 1);
        model.scale.setScalar(sc);
        if (variant === 'stand') scaleCache[sKey] = sc;   // โมเดลนอน normalize เองตามความยาว ไม่แตะสเกลของท่ายืน/ท่าบิน
        const box = new THREE.Box3().setFromObject(model);
        const c = box.getCenter(new THREE.Vector3());
        model.position.set(-c.x, -box.min.y, -c.z);
        const fp = box.getSize(new THREE.Vector3());
        model.userData.footprint = { x: fp.x, z: fp.z };
      }
      modelCache[key] = model;
      resolve(model);
    }, undefined, reject);
  });
}

// โหลดโมเดลท่าบิน (ท่ากางปีกท่าเดียว — WingFlapper ดัดปีกให้กระพือเอง) คืนค่า { mid }
async function loadFlySet(animalId, st) {
  return { mid: await loadModel(animalId, st, 'fly') };
}

// คืนหน่วยความจำจอการ์ด (โมเดลละ ~64 MB) — iPhone มีจำกัด เก็บไว้ทีละโมเดลเดียว
function disposeModel(model) {
  model.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach((m) => {
      for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose();
      m.dispose();
    });
  });
}

let activeKey = null, switching = false, flight = null;
async function showStyle(st) {
  if (switching) return;
  switching = true;
  const def = ANIMALS[CURRENT_ANIMAL].styles[st];
  try {
    if (flight) { showToast('รอนกลงเกาะก่อนนะ'); return; }
    const rescene = scenes && scenes.activeId(); if (rescene) scenes.hideKeepPlace();   // ฉากช้างก็ต้องปล่อยก่อนเคลียร์แคช
    const regaur = gaurShown; hideGaur(true);   // กระทิงใช้โมเดลที่แก้ vertex เอง ต้องปล่อยก่อนเคลียร์แคช (เก็บตำแหน่งไว้)
    if (activeModel) birdPivot.remove(activeModel);
    flyPitch.clear();
    for (const k in modelCache) { disposeModel(modelCache[k]); delete modelCache[k]; } // ปล่อยทั้งท่ายืนและท่าบิน
    activeModel = null;
    const model = await loadModel(CURRENT_ANIMAL, st);
    birdPivot.add(model);       // ใช้ birdHolder เดิม -> นกอยู่ที่ตำแหน่งเดิม
    activeModel = model;
    activeKey = CURRENT_ANIMAL + ':' + st;
    activeMotion = MOTIONS[def.motion] || MOTIONS.bouncy;
    // เงาตามขนาดฐานตัวนก (วงรีตามความยาวตัว)
    const fp = model.userData.footprint;
    shadow.scale.set(Math.max(fp.x * 0.7, 0.25), Math.max(fp.z * 0.5, 0.3), 1);
    style = st;
    localStorage.setItem('kyc_style', st);
    document.querySelectorAll('#styleSwitch button').forEach((b) => b.classList.toggle('on', b.dataset.style === st));
    if (regaur) showGaur(regaur, true);
    if (rescene) scenes.show(rescene, true);
  } catch (e) {
    console.error(e);
    showToast('โหลดโมเดลไม่สำเร็จ');
  } finally {
    switching = false;
  }
}
showStyle(style);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- เซนเซอร์หมุน ----------
const euler = new THREE.Euler();
const q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2); // หมุนให้กล้องมองออกหลังเครื่อง
const q0 = new THREE.Quaternion();
const zee = new THREE.Vector3(0, 0, 1);
const yawOffset = new THREE.Quaternion();
let orient = null;      // {alpha, beta, gamma}
let haveYawOffset = false;

function deviceQuat(out, o) {
  const d = THREE.MathUtils.degToRad;
  const screenAngle = d((screen.orientation && screen.orientation.angle) || window.orientation || 0);
  euler.set(d(o.beta), d(o.alpha), -d(o.gamma), 'YXZ');
  out.setFromEuler(euler);
  out.multiply(q1);
  out.multiply(q0.setFromAxisAngle(zee, -screenAngle));
  return out;
}

let orientEvents = 0, frames = 0, ctxState = 'ok';
window.addEventListener('deviceorientation', (e) => {
  if (e.alpha == null) return;
  orientEvents++;
  orient = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
});

const tmp = new THREE.Quaternion();
function updateCamera() {
  if (!orient) return;
  deviceQuat(tmp, orient);
  if (!haveYawOffset) {
    // ทิศที่มือถือหันอยู่ตอนเริ่ม -> ให้เป็นทิศ -Z ของโลก (ที่นกยืนอยู่)
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(tmp);
    const yaw = Math.atan2(-f.x, -f.z);
    yawOffset.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    haveYawOffset = true;
  }
  camera.quaternion.copy(yawOffset).multiply(tmp);
}

// ---------- นกขยับเอง ----------
const clock = new THREE.Clock();
let lastT = 0;
function animateBird(t) {
  activeMotion(birdPivot, t);
}

function loop() {
  requestAnimationFrame(loop);
  if (paused) return;                      // ช่องแคบ: หยุดเรนเดอร์ทั้งหมด (ประหยัดแบตด้วย)
  frames++;
  updateCamera();
  const now = clock.getElapsedTime(), dt = Math.min(now - lastT, 1 / 30);   // ก้าวเวลาต่อเฟรมไม่เกิน 1/30 วินาที
  lastT = now;
  animateBird(now);
  updateFlight(now, dt);
  if (gaurBehavior) gaurBehavior.update(dt, gaurPlace ? gaurPlace.faceDeg : 0);   // ก่อน anim.update (ปรับท่าหัว/หูให้ animator)
  if (gaurAnim) gaurAnim.update(dt);
  if (gaurMotion && gaurMotionPivot) gaurMotion(gaurMotionPivot, now);
  if (scenes) scenes.update(dt, now);
  signLock.update(dt, now);
  updateRipples(now);
  updateGaurArrow();
  if (gaurEnterAt >= 0) {                      // โผล่: ขยายจากเท้า 0.8 วินาที (เด้งนิดๆ)
    const k = Math.min((now - gaurEnterAt) / 0.8, 1), c1 = 1.70158;
    gaurHolder.scale.setScalar(Math.max(0.01, 1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2)));
    if (k >= 1) gaurEnterAt = -1;
  }
  renderer.render(scene, camera);
}

// ---------- เริ่มสำรวจ ----------
async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
}

async function askMotion() {
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === 'function') {
    const r = await D.requestPermission();
    if (r !== 'granted') throw new Error('motion-denied');
  }
}

$('start').addEventListener('click', async () => {
  msg.textContent = '';
  const audio = createAudio(); // ต้องสร้างทันทีที่กดปุ่ม ไม่งั้น iOS ไม่ให้เล่นเสียง
  try {
    // ต้องขอสิทธิ์เซนเซอร์ก่อน (iOS ต้องเรียกจากการกดปุ่มทันที)
    await askMotion();
  } catch {
    msg.textContent = 'ต้องอนุญาตเซนเซอร์การหมุนก่อน ไปที่ ตั้งค่า > Safari แล้วลองใหม่';
    return;
  }
  try {
    await startCamera();
  } catch {
    msg.textContent = 'ต้องอนุญาตให้ใช้กล้องหลังก่อน แล้วลองกดใหม่';
    return;
  }
  haveYawOffset = false;
  intro.hidden = true;
  shutter.hidden = false; setMenuVisible(true);
  styleSwitch.hidden = false;
  const garden = ZN.zone() === 'hobbit';          // โซนสวน: ไม่วางนก ไม่ใช้ GPS (ไม่มีกติกาพายเรือ)
  if (!garden) { startPlacing(); setTimeout(() => showBanner({ icon: 'canoe', title: 'ก่อนออกพาย', sub: 'ใส่ชูชีพ · มือถืออยู่ในซองกันน้ำ · พายตามสตาฟนำ', cls: 'arrive' }, 6000), 900); }
  loop();
  if (feature('scoring')) { const t = PG.startTrip(); notify(t.events); } else PG.startTrip();   // ปิดคะแนน = ไม่แสดงรางวัล (ยังสร้างทริปไว้ให้ระบบนับเรือ)
  TL.track('start');   // เริ่มทริป: สุ่มภารกิจ 5 ข้อ (ดูได้ที่ปุ่มถ้วยรางวัล)
  if (garden) startGarden(audio); else beginGps(audio);
});

// โซนบ้านฮ็อบบิท: รับแสตมป์ทุ่งดอกไม้ แล้วเปิดฉากถ่ายรูปทันที (ผู้เล่นแตะวางที่โคนประตู)
function startGarden(audio) {
  gpsAudio = audio; gpsChip.hidden = true;
  if (feature('claims')) {
    const r = PG.claim(ZN.ZONES.hobbit.claim);
    if (r.ok) setTimeout(() => { showToast(r.first ? `ยินดีต้อนรับสู่${r.name}! ได้ของสะสมจากโซนนี้แล้ว` : `${r.name}: เคยรับของโซนนี้แล้ว`); notify(r.events); }, 600);
  }
  scenes.show(ZN.ZONES.hobbit.scene);
}

// ---------- GPS แจ้งเตือนเมื่อเข้าใกล้จุด ----------
let gpsWatch = null, gpsAudio = null, takongCk = null, tigerCk = null;
async function beginGps(audio) {
  gpsAudio = audio;
  if (gpsWatch !== null) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; }
  const checkpoints = await loadCheckpoints(import.meta.env.BASE_URL);
  gpsChip.hidden = !DEBUG; // ข้อมูลระบบแสดงเฉพาะโหมดทดสอบ
  takongCk = checkpoints.find((x) => x.scene === 'takong_log') || null;   // จุดตะกอง: เข้าใกล้เกินระยะ (fleeRadius) → ตะกองหนี
  tigerCk = checkpoints.find((x) => x.scene === 'tiger_secret') || null;   // จุดเสือ: เข้าใกล้ (GPS) → เสือตื่นมองกล้อง, ไกลออกไป → หลับต่อ
  gpsWatch = startGps(checkpoints, {
    onStatus(st) {
      if (st.state === 'nopoints') gpsChip.textContent = 'ยังไม่มีจุดเช็คพอยต์ — แตะที่นี่เพื่อตั้งจุดทดสอบตรงที่ยืนอยู่';
      else if (st.state === 'waiting') gpsChip.textContent = 'กำลังหาตำแหน่ง…';
      else if (st.state === 'denied') gpsChip.textContent = 'ไม่ได้รับสิทธิ์ตำแหน่ง (ตั้งค่า > Safari > ตำแหน่ง)';
      else {
        if (!DEBUG) { PG.feedSpeed(st.speed, st.acc); refreshSpeedLock(); }   // เรือเร็วกว่า 3 กม./ชม. = ล็อกชัตเตอร์ (โหมดทดสอบไม่ล็อก)
        if (takongCk && st.dists && st.dists[takongCk.id] < (takongCk.fleeRadius ?? 8)) { const tk = scenes.impl((i) => i.fleeIfActive); if (tk) tk.fleeIfActive('close'); }
        if (tigerCk && st.dists && st.dists[tigerCk.id] != null) { const tg = scenes.impl((i) => i.setGpsDistance); if (tg) tg.setGpsDistance(st.dists[tigerCk.id]); }
        const d = Math.round(st.dist), a = Math.round(st.acc);
        gpsChip.textContent = st.inside
          ? `อยู่ในจุด ${st.nearest.name} (GPS ±${a} ม.)`
          : `ห่าง ${st.nearest.name} ${d} ม. (GPS ±${a} ม.)`;
      }
    },
    onApproach: (c) => handleApproach(c, audio),
    onEnter: (c) => (c.type === 'strait' ? enterStrait(c, audio) : c.type === 'finale' ? window.dispatchEvent(new CustomEvent('kyc:finale')) : handleArrive(c, audio)),
    onExit: (c) => { if (c.type === 'strait') exitStrait(); else { hideGaur(); if (scenes) scenes.hide(); signLock.stop(); } },
  });
}
arrive.addEventListener('click', () => (arrive.hidden = true));

const ICONS = {
  // ไอคอนเส้น (stroke) ตาม docs/ui-style.md — ไม่ใช้อีโมจิ
  star: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z"/></svg>',
  hush: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01" stroke-width="3"/></svg>',
  canoe: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 14h19l-3.2 4.5H5.7z"/><path d="M12 14V4.5"/><path d="M12 4.5l5 2.2-5 2.2"/></svg>',
};
let bannerTimer = null;
function showBanner({ icon, title, sub, cls }, ms) {
  arrive.className = cls || '';
  arrive.replaceChildren();
  const ico = document.createElement('span'); ico.className = 'ico'; ico.innerHTML = ICONS[icon];
  const txt = document.createElement('span'); txt.className = 'txt';
  const b = document.createElement('b'); b.textContent = title; txt.appendChild(b);
  if (sub) { const sm = document.createElement('small'); sm.textContent = sub; txt.appendChild(sm); }
  arrive.append(ico, txt);
  arrive.hidden = false;
  arrive.style.animation = 'none'; void arrive.offsetWidth; arrive.style.animation = ''; // เล่นแอนิเมชันเด้งใหม่ทุกครั้ง
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => (arrive.hidden = true), ms);
}

// ใกล้ถึงจุด: เสียงเบาๆ + ข้อความ (กำหนดต่อจุดได้ใน checkpoints.json: approachMessage / approachRadius)
// จุดลับ: ปลดล็อกตามเวลา (hours: [เริ่ม, สิ้นสุด) ชั่วโมงของมือถือ ข้ามเที่ยงคืนได้) และโอกาสปรากฏ (chance 0–1)
function hourOk(c) {
  if (!Array.isArray(c.hours)) return true;
  const h = new Date().getHours(), [a, b] = c.hours;
  return a <= b ? (h >= a && h < b) : (h >= a || h < b);
}
function visitAllowed(c) {
  if (!hourOk(c)) { showToast('มีรอยเท้าใหญ่ริมตลิ่ง… ลองกลับมาตอนเย็นนะ'); return false; }
  if (typeof c.chance === 'number' && Math.random() >= c.chance) return false;   // ไม่ออกมาคราวนี้ (เงียบๆ ไม่บอกอะไร)
  return true;
}

function handleApproach(c, audio) {
  if (straitOn) return;
  if (!hourOk(c)) return;                   // จุดลับที่ยังไม่ถึงเวลา: ไม่บอกใบ้
  audio.soft();
  audio.play(soundUrl('call'));
  showBanner({ icon: 'hush', title: c.approachMessage || 'ใกล้ถึง ' + c.name + ' แล้ว', cls: 'approach' }, 8000);
  const def = ANIMALS[CURRENT_ANIMAL].styles[style];
  if (def.fly) loadFlySet(CURRENT_ANIMAL, style).catch(() => {}); // โหลดท่าบินรอไว้ล่วงหน้า
  if (c.animal && ANIMALS[c.animal] && c.animal !== CURRENT_ANIMAL) loadModel(c.animal, style).catch(() => {}); // และตัวสัตว์ประจำจุด
  if (c.scene && scenes.has(c.scene)) preloadScene(c.scene);   // หรือทั้งฉาก (ช้าง กล้วย ฯลฯ)
}

// ---------- ช่องแคบหัวมุด: ความปลอดภัย ----------
// เข้าเขตช่องแคบ (checkpoint type "strait") → ข้อความเตือนตัวใหญ่ + ปิดกล้องชั่วคราว (ภาพดำ ไม่ส่งเฟรม) + หยุดเรนเดอร์
// จนกว่าจะออกจากเขต (GPS) — เผื่อ GPS หลุดใต้เรือนยอดไม้: มีปุ่ม "ผ่านช่องแคบแล้ว" โผล่หลัง 20 วินาที
const straitEl = $('strait'), straitOk = $('straitOk');
const camTracks = () => (video.srcObject ? video.srcObject.getVideoTracks() : []);
function enterStrait(c, audio) {
  if (straitOn) return;
  straitOn = true; paused = true;
  hideGaur(); if (scenes) scenes.hide();
  if (flight) { disposeModel(flyPitch); flyPitch.clear(); flight = null; flyGroup.visible = false; }
  birdHolder.visible = false; placeLayer.hidden = true; arrive.hidden = true; gaurArrow.hidden = true; replaceBtn.hidden = true;
  shutter.hidden = true; styleSwitch.hidden = true; setMenuVisible(false);
  camTracks().forEach((t) => { t.enabled = false; });      // ปิดกล้องชั่วคราว
  video.hidden = true; canvas.hidden = true;
  straitEl.hidden = false; straitOk.hidden = true;
  audio.chime(); setTimeout(() => audio.chime(), 800);
  clearTimeout(straitTimer); straitTimer = setTimeout(() => (straitOk.hidden = false), 20000);
}
function exitStrait() {
  if (!straitOn) return;
  straitOn = false; clearTimeout(straitTimer);
  camTracks().forEach((t) => { t.enabled = true; });
  video.hidden = false; canvas.hidden = false; straitEl.hidden = true;
  shutter.hidden = false; styleSwitch.hidden = false; setMenuVisible(true); paused = false;
  showBanner({ icon: 'canoe', title: 'ผ่านช่องแคบแล้ว', sub: 'เปิดกล้องได้อีกครั้ง', cls: 'arrive' }, 4000);
}
straitOk.addEventListener('click', exitStrait);

function preloadScene(sceneId) {
  scenes.animalsOf(sceneId).forEach((a) => loadModel(a, style).catch(() => {}));
}

// ถึงจุด: เสียงกริ่ง + ข้อความ + นกบินมาเกาะหัวเรือ
function handleArrive(c, audio) {
  { const ev = PG.onArrive(c.id); if (feature('scoring')) notify(ev); }
  if (c.id !== 'test') TL.track('arrive', c.id);
  if (straitOn) return;
  if (!visitAllowed(c)) return;
  audio.chime();
  showBanner({ icon: 'canoe', title: 'ถึงจุดแล้ว! ' + c.name, sub: 'หยุดพายก่อน วางไม้พายขวางเรือ แล้วค่อยยกกล้อง', cls: 'arrive' }, 7000);
  // (เรียก startFlight ท้ายฟังก์ชัน: ถ้านกไม่มีท่าบิน (เช่น แฮ็คส์โก้) มันลงเกาะทันที ต้องตั้งคิวฉาก/สัตว์ให้เสร็จก่อน ไม่งั้น landBird ไม่เห็นคิว)
  // สัตว์ประจำจุด (เช่น กระทิงกินน้ำ) ปรากฏหลังนกลงเกาะ — ถ้านกไม่มีท่าบิน landBird ก็จะเรียกทันที
  hideGaur();   // เคลียร์ของเก่า (และคิวเก่า) ก่อน แล้วค่อยตั้งคิวใหม่ — ห้ามสลับลำดับ ไม่งั้นคิวถูกล้างทิ้ง
  if (scenes) scenes.hide();
  signLock.stop();
  if (c.sign && c.sign.id) {                    // จุดที่ล็อกด้วยป้าย: เปิดกล้องหาป้าย (แทนฉาก/สัตว์ปกติ) — นกนำทางยังบินมาเกาะตามปกติ
    pendingScene = null; pendingAnimal = null;
    signLock.start(c);
  } else if (c.scene === 'hobbit_house') {     // จุดถ่ายรูปบ้านฮ็อบบิท (ทุ่งดอกไม้ ไม่ใช่ริมน้ำ): ไม่มีนกนำทางมาเกาะบังภาพ เปิดฉากทันที
    pendingScene = null; pendingAnimal = null; scenes.show(c.scene); return;
  } else if (c.scene && scenes.has(c.scene)) {         // จุดที่เป็นฉาก (ช้างกินกล้วย / ช้างเล่นน้ำ)
    pendingScene = c.scene;
    scenes.lockPlace(c.scene);                 // ล็อกตำแหน่งตามทิศที่มองตอนถึงจุด (เหมือนที่นกเกาะ)
  } else {
    pendingAnimal = c.animal && ANIMALS[c.animal] && c.animal !== CURRENT_ANIMAL ? c.animal : null;
    if (pendingAnimal) { const sd = ANIMALS[pendingAnimal].styles[style], dd = sd.drink; gaurPlace = computeGaurPlace((dd && dd.dist) || sd.dist || undefined); }
  }
  startFlight(audio, ['takong_log', 'tiger_secret', 'macaque_family', 'gibbon_secret', 'pier_finish'].includes(c.scene) || c.sign ? -0.5 : 0);   // จุดตะกอง/เสือ/ลิง: นกเกาะเยื้องขวา (ลบ = ขวา) ไม่บังสิ่งที่ผู้เล่นต้องเล็ง/ถ่าย   // ต้องอยู่หลังตั้งคิวด้านบน
}

// เสียงของสัตว์ตอนปรากฏ (ANIMALS[id].sounds.voice) — ไม่มีไฟล์ก็เงียบ (audio.play จัดการไฟล์หายเอง)
function playVoice(id, delayMs = 0) {
  const f = ANIMALS[id] && ANIMALS[id].sounds && ANIMALS[id].sounds.voice; if (!f || !gpsAudio) return;
  setTimeout(() => { if (gpsAudio) gpsAudio.play(assetUrl('sounds', f)); }, delayMs);
}
function soundUrl(kind) {
  const f = ANIMALS[CURRENT_ANIMAL].sounds && ANIMALS[CURRENT_ANIMAL].sounds[kind];
  return f ? assetUrl('sounds', f) : null;
}

// ---------- นกบินมาเกาะหัวเรือ ----------
// ไม่มีตำแหน่ง 3 มิติจริง: เกาะที่ "หน้าผู้เล่น" ตามทิศที่กล้องหันอยู่ตอนถึงจุด (เรือเคลื่อนที่ไปพร้อมผู้เล่น)
const FLY_START_DIST = 10, FLY_START_Y = 1.8, FLIGHT_SEC = 6;   // LandingFlight: ร่อน/กระพือสลับ แล้วเงยหัวเบรกช่วงท้าย
const DEG = Math.PI / 180;
// ตำแหน่งเกาะ (ปรับสดได้ในโหมด ?debug=1 แล้วจะจำไว้ในมือถือ) — ค่าเริ่มต้น: ห่าง 1.7 ม. ต่ำกว่าสายตา 0.8 ม.
let perchDist = 1.7, perchY = -0.8;
try { const pv = JSON.parse(localStorage.getItem('kyc_perch') || 'null'); if (pv) { perchDist = pv.d; perchY = pv.y; } } catch { /* ignore */ }
let landedDir = null; // ทิศ (หน่วย) ที่นกเกาะอยู่ ใช้ย้ายตำแหน่งสดตอนปรับค่า
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const dummy = new THREE.Object3D();
let landBounceAt = -1;
let straitOn = false, paused = false, straitTimer = null;   // เขตช่องแคบ (ความปลอดภัย) — ต้องประกาศก่อน loop ทำงาน
let pendingAnimal = null;

async function startFlight(audio, sideAngle = 0, spot = null) {      // spot = { perch, faceYaw } บินลงจุดที่กำหนด (ตอนแตะวางนกเปิดเกม)
  if (flight) return;
  placeLayer.hidden = true;
  replaceBtn.hidden = false;
  // ทิศหน้าผู้เล่น (แนวนอน) จากทิศที่กล้องหันอยู่
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  f.y = 0;
  if (f.lengthSq() < 0.01) f.set(0, 0, -1);
  f.normalize();
  if (sideAngle) { const a = Math.atan2(f.x, f.z) + sideAngle; f.set(Math.sin(a), 0, Math.cos(a)); }   // เกาะเยื้องไปด้านข้าง ไม่บังสิ่งที่ผู้เล่นต้องเล็ง (เช่น ขอนไม้ของตะกอง)
  const perch = spot ? spot.perch : new THREE.Vector3(f.x * perchDist, perchY, f.z * perchDist);
  const faceYaw = spot ? spot.faceYaw : Math.atan2(-perch.x, -perch.z); // หันหน้าเข้าหาผู้เล่น

  const def = ANIMALS[CURRENT_ANIMAL].styles[style];
  let fly = null;
  if (def.fly) { try { fly = await loadFlySet(CURRENT_ANIMAL, style); } catch { /* ไม่มีท่าบินก็วางเลย */ } }
  if (!fly || !activeModel) { landBird(perch, faceYaw, audio); return; }
  // ท่าบินอ้างอิงกึ่งกลางตัว ท่ายืนอ้างอิงเท้า → จุดลงของท่าบินต้องยกขึ้นครึ่งความสูงตัว ไม่งั้นนกจมแล้วเด้งตอนสลับ
  const landCenter = perch.clone().add(new THREE.Vector3(0, def.height * 0.5, 0));

  // เริ่มบินจากด้านข้างไกลๆ และสูง → LandingFlight (src/wings.js) พาไปลงที่หัวเรือ
  const side = (Math.random() < 0.5 ? -1 : 1) * 0.9;
  const ang = Math.atan2(f.x, f.z) + side;
  const start = new THREE.Vector3(Math.sin(ang) * FLY_START_DIST, FLY_START_Y, Math.cos(ang) * FLY_START_DIST);
  const inst = fly.mid.clone(true);                       // ใช้สำเนา: WingFlapper โคลน geometry ของมันเอง
  deinterleave(inst);                                     // GLB จาก gltf-transform เป็น interleaved — WingFlapper ต้องการแบบเรียงติดกัน
  const wings = new WingFlapper(inst, (def.fly.wings || {}).params || {});
  const fix = new THREE.Group(); fix.quaternion.copy(wings.forwardFix()); fix.add(inst);   // ห่อด้วย group แล้วหมุนให้หน้านก = +Z
  flyPitch.clear(); flyPitch.add(fix);
  flyPitch.rotation.set(0, 0, 0); flyBob.position.set(0, 0, 0);
  const lf = new LandingFlight(start, landCenter, { duration: FLIGHT_SEC, curve: (Math.random() < 0.5 ? -1 : 1) * 1.2 });
  birdHolder.visible = false;      // ซ่อนท่ายืนระหว่างบิน
  flyGroup.visible = true;
  flight = { lf, wings, fix, scale: inst.scale.x, perch, landCenter, faceYaw, audio };
}

let landSwap = null;
// ปรับความโปร่งใสทั้งกลุ่ม (o = 1 → คืนเป็นทึบปกติ ไม่ทิ้ง transparent ค้างไว้ให้เรียงลำดับวาดผิด)
function setFade(root, o) {
  root.traverse((m) => {
    if (!m.isMesh) return;
    for (const x of [].concat(m.material)) { x.transparent = o < 1; x.opacity = o; x.depthWrite = o >= 1; x.needsUpdate = true; }
  });
}
function updateFlight(t, dt) {
  if (flight) {
    const { lf, wings, faceYaw } = flight;
    const st = lf.update(dt);                              // { pos, dir, pitch (องศา), mode, freq, landed, t }
    wings.mode = st.mode; wings.freqMul = st.freq || 1;    // ร่อน / กระพือ / เบรก(flare)
    wings.update(dt);
    flyGroup.position.copy(st.pos);
    dummy.position.copy(st.pos);
    dummy.lookAt(st.pos.clone().add(st.dir));              // holder.lookAt ตามทิศบิน (หน้านก +Z เพราะ forwardFix)
    const face = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, faceYaw, 0));
    flyGroup.quaternion.copy(dummy.quaternion).slerp(face, smooth(0.82, 1, st.t));   // ท้ายทาง ค่อยๆ หันหน้าเข้าหาผู้เล่น
    flyPitch.rotation.x = -st.pitch * DEG;                 // pitch + = เงยหัว (หมุนรอบแกน X ติดลบ)
    flyBob.position.y = wings.bob * flight.scale;          // ตัวโยกสวนทางปีก (bob อยู่ในหน่วยโมเดล → คูณสเกล)
    if (st.landed) {
      const { audio, perch } = flight;
      flight = null;
      landBird(perch, faceYaw, audio);                     // แสดงท่าเกาะ (แฮ็คส์โก้) ทันที แล้วจางสลับกับนกบินที่ยังค้างอยู่ตรงจุดลง
      landSwap = { t0: t };
    }
  }
  if (landSwap) {                                          // ครอสเฟด นกกกท่าบิน (จางออก) ↔ แฮ็คส์โก้ท่าเกาะ (จางเข้า) 0.4 วินาที — นกสองตัวหน้าตาต่างกัน ไม่ให้เห็นรอยต่อกะทันหัน
    const k = Math.min(1, (t - landSwap.t0) / 0.4);
    setFade(flyPitch, 1 - k); setFade(birdPivot, k);
    if (k >= 1) {
      landSwap = null;
      flyGroup.visible = false;
      disposeModel(flyPitch);                              // geometry/material ที่ WingFlapper โคลนไว้
      flyPitch.clear(); flyBob.position.set(0, 0, 0); flyPitch.rotation.set(0, 0, 0);
      for (const key in modelCache) if (key.includes(':fly')) { disposeModel(modelCache[key]); delete modelCache[key]; }   // ทิ้งท่าบินคืนหน่วยความจำ
    }
  }
  // กระดอนเล็กๆ ตอนลงเกาะ
  if (landBounceAt >= 0) {
    const k = (t - landBounceAt) / 0.45;
    if (k >= 1) landBounceAt = -1;
    else {
      const w = Math.sin(k * Math.PI);
      birdPivot.position.y += w * 0.1;
      birdPivot.scale.multiply(new THREE.Vector3(1 + 0.06 * w, 1 - 0.12 * w, 1 + 0.06 * w)); // ยุบตัวนิดๆ ตอนแตะพื้น ให้รอยต่อนุ่ม
    }
  }
}

// ทิศที่กล้องหันอยู่ (แนวนอน หน่วย)
function gazeDir() {
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  f.y = 0;
  if (f.lengthSq() < 0.01) f.set(0, 0, -1);
  return f.normalize();
}

// GLB ที่ผ่าน gltf-transform ถูกเก็บแบบ interleaved (ข้อมูลหลาย attribute สลับกันในบัฟเฟอร์เดียว)
// แต่ QuadrupedAnimator เขียนทับ position/normal ตรงๆ ต้องเป็น BufferAttribute ธรรมดาที่เรียงติดกัน → แปลงก่อนใช้
function deinterleave(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    for (const name of Object.keys(g.attributes)) {
      const a = g.attributes[name];
      if (!a.isInterleavedBufferAttribute) continue;
      const n = a.itemSize, arr = new a.array.constructor(a.count * n);
      for (let i = 0; i < a.count; i++) {
        arr[i * n] = a.getX(i);
        if (n > 1) arr[i * n + 1] = a.getY(i);
        if (n > 2) arr[i * n + 2] = a.getZ(i);
        if (n > 3) arr[i * n + 3] = a.getW(i);
      }
      g.setAttribute(name, new THREE.BufferAttribute(arr, n, a.normalized));
    }
  });
}

// ตำแหน่งกระทิง: ห่าง GAUR_DIST เบี่ยงซ้ายจากทิศที่มองอยู่ตอนนี้ หันหัวเป็น 3/4 เข้าหาผู้เล่น (เห็นท่าก้มกินน้ำชัด)
function computeGaurPlace(dist = GAUR_DIST) {
  const f = gazeDir();
  const ang = Math.atan2(f.x, f.z) + GAUR_BEARING;
  const px = Math.sin(ang) * dist, pz = Math.cos(ang) * dist;
  const toPlayer = new THREE.Vector3(-px, 0, -pz).normalize();
  return { px, pz, want: Math.atan2(toPlayer.x, toPlayer.z) + 0.6, faceDeg: -0.6 * 180 / Math.PI };   // faceDeg = มุมที่หัวต้องหันไปหากล้องเทียบกับทิศหัวของตัว
}

// สัตว์ทั่วไป (ไม่มีท่ากินน้ำ — เช่น สัตว์ใหม่ที่เพิ่มผ่านแอดมิน): ยืนที่จุดวางตามระยะ dist หันหน้าเข้าหาผู้เล่น ขยับด้วยท่า MOTIONS (still/bouncy/calm)
// def.turn = หมุนตัวสัตว์เพิ่ม (องศา) ไว้แก้เมื่อโมเดลหันหน้าไม่ตรงทิศ
let gaurMotion = null, gaurMotionPivot = null;
async function showGenericAnimal(animalId, def, reuse) {
  hideGaur(true);
  if (!reuse) gaurPlace = null;
  try {
    const model = await loadModel(animalId, style);
    if (gaurShown && gaurShown !== animalId) return;
    if (!gaurPlace) gaurPlace = computeGaurPlace(def.dist || 8);
    const { px, pz, want } = gaurPlace;
    gaurHolder.rotation.y = want + (def.turn || 0) * Math.PI / 180;
    gaurHolder.position.set(px, WATER_Y, pz);
    const pivot = new THREE.Group(); pivot.add(model); gaurHolder.add(pivot);
    gaurHolder.scale.setScalar(1);
    if (!gaurShadow) gaurShadow = createShadow();
    const fp = model.userData.footprint || { x: 1, z: 1 };
    gaurShadow.scale.set(Math.max(fp.x, fp.z) * 0.55, Math.max(fp.x, fp.z) * 0.55, 1); gaurShadow.rotation.z = 0;
    gaurHolder.add(gaurShadow); gaurHolder.visible = true; gaurHolder.scale.setScalar(0.01);
    gaurEnterAt = clock.getElapsedTime();
    gaurMotion = MOTIONS[def.motion] || MOTIONS.still; gaurMotionPivot = pivot;
    gaurAnim = null; gaurBehavior = null; gaurShown = animalId;
  } catch (e) { console.error(e); showToast('โหลดสัตว์ไม่สำเร็จ'); }
}

async function showGaur(animalId, reuse = false) {
  const def = ANIMALS[animalId].styles[style];
  if (!def) return;
  if (!def.drink) return showGenericAnimal(animalId, def, reuse);
  hideGaur(true);
  if (!reuse) gaurPlace = null;
  try {
    const model = await loadModel(animalId, style);
    // กันกรณีระหว่างโหลดผู้เล่นออกจากจุดไปแล้ว/สลับสไตล์
    if (gaurShown && gaurShown !== animalId) return;
    deinterleave(model);
    const anim = new QuadrupedAnimator(model, def.drink.params || {});
    anim.onSip = (pos) => spawnRipple(pos);
    const dd = def.drink;
    if (dd.axis) fixAxis(anim, dd.axis);                                  // บังคับแกนลำตัว (animator เดาผิดกับสัตว์หูกว้างกว่าตัว)
    if (dd.headMinY != null) limitHeadByHeight(anim, dd.headMinY);        // ขาหน้าไม่ถูกดัดตามหัว
    if (dd.muzzleYMax != null) setMuzzle(anim, dd.muzzleYMax);            // หาปลายจมูกเอง
    let behavior = null;
    if (dd.alert) behavior = new AlertBehavior(anim, new EarPerk(anim, dd.ears || {}), dd.alert);   // ท่าเงยหัวหูตั้งเป็นระยะ
    // วางห่างไปทางซ้ายของทิศที่มอง (ถ้าสลับสไตล์ ใช้ตำแหน่งเดิม)
    if (!gaurPlace) gaurPlace = computeGaurPlace(dd.dist);
    const { px, pz, want } = gaurPlace;
    // หันหัว: want = ทิศหัวที่ต้องการ, anim.F = ทิศหัวในกรอบของโมเดล
    gaurHolder.rotation.y = want - Math.atan2(anim.F[0], anim.F[2]);
    gaurHolder.position.set(px, WATER_Y, pz);
    gaurHolder.add(model);
    gaurHolder.scale.setScalar(1);
    if (dd.sink === 'muzzle' && anim.muzzle) {
      // หัวสูงเกินกว่าจะก้มถึงพื้น: ยืนจมลงจนจมูกแตะผิวน้ำพอดีตอนก้มสุด (วัดจากท่าก้มสุดจริง ไม่เดา)
      gaurHolder.updateMatrixWorld(true);
      const keep = { ...anim.pose }, wasAuto = anim.auto;
      anim.auto = false; anim.pose.pitch = anim.p.maxPitch; anim.pose.yaw = 0; anim.update(0); gaurHolder.updateMatrixWorld(true);
      const sink = anim.muzzleWorld(new THREE.Vector3()).y - WATER_Y;       // จมูกลอยเหนือผิวน้ำเท่าไรตอนก้มสุด
      Object.assign(anim.pose, keep); anim.auto = wasAuto;
      gaurHolder.position.y = WATER_Y - sink + 0.03;
    }
    // เงาใต้ตัว
    if (!gaurShadow) { gaurShadow = createShadow(); }
    const fp = model.userData.footprint;
    gaurShadow.scale.set(Math.max(fp.x, fp.z) * 0.55, Math.max(fp.x, fp.z) * 0.55, 1);
    gaurShadow.rotation.z = 0;
    gaurHolder.add(gaurShadow);
    gaurHolder.visible = true;
    gaurHolder.scale.setScalar(0.01);
    gaurEnterAt = clock.getElapsedTime();
    gaurAnim = anim; gaurBehavior = behavior; gaurMotion = null;
    gaurShown = animalId;
  } catch (e) {
    console.error(e);
    showToast('โหลดสัตว์ไม่สำเร็จ');
  }
}

function hideGaur(keepPlace = false) {
  if (!keepPlace) { gaurPlace = null; pendingAnimal = null; pendingScene = null; clearTimeout(gaurTimer); }
  if (gaurAnim) { gaurAnim.onSip = null; gaurAnim = null; }
  gaurBehavior = null; gaurMotion = null; gaurMotionPivot = null;
  const animalId = gaurShown;
  gaurShown = null;
  gaurHolder.visible = false;
  if (gaurShadow) gaurHolder.remove(gaurShadow);
  [...gaurHolder.children].forEach((ch) => gaurHolder.remove(ch));
  ripples.forEach((r) => { r.active = false; r.mesh.visible = false; });
  // ปล่อยโมเดล (geometry ถูกโคลนโดย animator) ออกจากหน่วยความจำ
  for (const k in modelCache) {
    if (animalId ? k.startsWith(animalId + ':') : k.startsWith('gaur:')) { disposeModel(modelCache[k]); delete modelCache[k]; }
  }
}

// ลูกศรบอกทิศ: สัตว์ประจำจุดอยู่นอกจอ → ขึ้นป้ายที่ขอบซ้าย/ขวา ให้หันไปหา (ตามแผนเกม "มีลูกศรบอกทิศ")
const arrowV = new THREE.Vector3();
let arrowSide = '';
// เป้าหมายของลูกศร: กระทิง หรือ ฉากช้าง (คืนชื่อที่จะแสดง)
function arrowTarget(out) {
  if (gaurShown && gaurHolder.visible) { out.copy(gaurHolder.position).y += 0.7; return ANIMALS[gaurShown].name; }
  if (scenes && scenes.shown()) { scenes.targetWorld(out); return scenes.nameOf(scenes.activeId()); }
  return null;
}
function updateGaurArrow() {
  let side = '', name = null;
  if ((name = arrowTarget(arrowV))) {
    arrowV.applyMatrix4(camera.matrixWorldInverse);        // พิกัดในกรอบกล้อง
    const behind = arrowV.z > 0;                           // กล้องมอง -Z → z>0 คืออยู่ข้างหลัง
    arrowV.applyMatrix4(camera.projectionMatrix);          // → NDC (ต้องหารด้วย w ถ้าอยู่หน้า)
    const inView = !behind && Math.abs(arrowV.x) < 0.85 && Math.abs(arrowV.y) < 0.95;
    if (!inView) side = arrowV.x >= 0 && !behind ? 'right' : behind ? (Math.sign(arrowV.x) >= 0 ? 'left' : 'right') : 'left';
  }
  if (side === arrowSide && (!side || gaurArrow.querySelector('b').textContent === name)) return;
  arrowSide = side;
  gaurArrow.hidden = !side;
  gaurArrow.className = side;
  if (side) gaurArrow.querySelector('b').textContent = name;
}

// วงน้ำกระเพื่อม: ตอนจิบน้ำแต่ละครั้ง ปล่อย 2 วงเหลื่อมกันที่ตำแหน่งปากบนผิวน้ำ
function spawnRipple(pos, size = 1) {
  const now = clock.getElapsedTime();
  [0, 0.22].forEach((delay) => {
    const r = ripples.find((x) => !x.active);
    if (!r) return;
    r.active = true; r.size = size; r.start = now + delay; r.mesh.position.set(pos.x, WATER_Y + 0.02, pos.z); r.mesh.visible = false;
  });
}
function updateRipples(t) {
  for (const r of ripples) {
    if (!r.active) continue;
    const k = (t - r.start) / 1.5;
    if (k < 0) continue;
    if (k >= 1) { r.active = false; r.mesh.visible = false; continue; }
    r.mesh.visible = true;
    r.mesh.scale.setScalar((0.12 + k * 0.7) * r.size);   // กว้างขึ้นถึง ~0.8 ม. × size
    r.mesh.material.opacity = 0.75 * (1 - k) * (1 - k);  // จางลง
  }
}

// ฉากช้าง 2 จุด (src/elephantScenes.js) — ส่งเครื่องมือที่ main.js มีอยู่แล้วให้ใช้ร่วมกัน
const logPlace = $('logPlace'), timerBar = $('timer'), LOG_HINT_DEFAULT = logPlace.querySelector('p').innerHTML;
const sceneCtx = {
  scene, camera, renderer, waterY: WATER_Y, ANIMALS, playVoice,
  getStyle: () => style, loadModel, deinterleave, disposeModel, createShadow, spawnRipple, gazeDir, showToast,
  now: () => clock.getElapsedTime(),
  releaseCache(prefixes) {
    for (const k in modelCache) if (prefixes.some((pf) => k.startsWith(pf))) { disposeModel(modelCache[k]); delete modelCache[k]; }
  },
  sound: (name) => { if (gpsAudio) gpsAudio.play(import.meta.env.BASE_URL + 'sounds/' + name + '.mp3'); },   // เสียง (ไม่มีไฟล์ = เงียบ)
  setLogHint: (on, html) => { logPlace.hidden = !on; if (on) logPlace.querySelector('p').innerHTML = html || LOG_HINT_DEFAULT; },          // ข้อความ "เล็งที่ขอนไม้แล้วแตะ" (ฉากอื่นส่งข้อความของตัวเองได้)
  setTimer: (frac) => {                                                  // แถบเวลาที่เหลือก่อนตะกองหนี
    timerBar.hidden = frac == null;
    if (frac != null) timerBar.firstElementChild.style.width = (frac * 100).toFixed(1) + '%';
  },
};
scenes = createHub([createScenes(sceneCtx), createTakongScene(sceneCtx), createTigerScene(sceneCtx), createMacaqueScene(sceneCtx), createGibbonScene(sceneCtx), createHerdScene(sceneCtx), createHobbitScene(sceneCtx)]);
logPlace.addEventListener('click', () => scenes.tap());
const signLock = createSignLock({ ...sceneCtx, video });      // จุดที่ตั้ง "ล็อกด้วยป้าย" (แอดมิน)
window.addEventListener('resize', () => signLock.fit());

function landBird(perch, faceYaw, audio) {
  birdHolder.position.copy(perch);
  birdHolder.rotation.y = faceYaw;
  birdHolder.visible = true;
  landBounceAt = clock.getElapsedTime();
  landedDir = new THREE.Vector3(perch.x, 0, perch.z).normalize();
  if (pendingAnimal) {
    const id = pendingAnimal; pendingAnimal = null;
    clearTimeout(gaurTimer);
    gaurTimer = setTimeout(() => { showGaur(id, true); playVoice(id, 700); }, GAUR_DELAY_MS);        // สัตว์ประจำจุดปรากฏ + เสียงร้อง (สลับสไตล์ไม่เล่นซ้ำ)
  }
  if (pendingScene) {
    const sid = pendingScene; pendingScene = null;
    clearTimeout(gaurTimer);
    gaurTimer = setTimeout(() => { scenes.show(sid, true); [...new Set(scenes.animalsOf(sid).map((a) => (a === 'elephant_calf' ? 'elephant' : a)))].forEach((a, i) => playVoice(a, 500 + i * 1400)); }, GAUR_DELAY_MS);
  }
  if (audio) audio.play(soundUrl('land'));
}

// แตะกล่อง GPS -> ตั้งตำแหน่งที่ยืนอยู่เป็นจุดทดสอบ (เก็บในมือถือเท่านั้น ไม่ขึ้น GitHub)
gpsChip.addEventListener('click', async () => {
  if (!confirm('ตั้งตำแหน่งที่คุณยืนอยู่ตอนนี้เป็น "จุดทดสอบ" ใช่ไหม?\n(เดินออกไปไกล 50 ม. แล้วเดินกลับมา จะมีเสียงเตือน)')) return;
  try {
    gpsChip.textContent = 'กำลังอ่านตำแหน่ง…';
    const p = await getPositionOnce();
    saveTestPoint(p.lat, p.lng);
    showToast(`ตั้งจุดทดสอบแล้ว (GPS ±${Math.round(p.acc)} ม.)`);
    beginGps(gpsAudio);
  } catch {
    showToast('อ่านตำแหน่งไม่ได้ ตรวจสิทธิ์ตำแหน่งในตั้งค่า');
    beginGps(gpsAudio);
  }
});

// ---------- วางนกบนพื้น ----------
// ผู้เล่นก้มกล้องมองพื้นแล้วแตะ -> คำนวณจุดที่เส้นสายตาตัดพื้น (พื้นอยู่ต่ำกว่ามือถือ EYE_HEIGHT)
function startPlacing() {
  placeLayer.hidden = false;
  replaceBtn.hidden = true;
}

placeLayer.addEventListener('click', () => {
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  if (dir.y > -0.12) { showToast('ก้มกล้องลงมองพื้นอีกนิด'); return; }
  let t = EYE_HEIGHT / -dir.y;
  const horiz = Math.hypot(dir.x, dir.z) * t;
  const clamped = Math.min(Math.max(horiz, MIN_DIST), MAX_DIST);
  const k = clamped / (Math.hypot(dir.x, dir.z) || 1);
  const px = dir.x * k, pz = dir.z * k;
  // แฮ็คส์โก้บินเข้ามาลงเกาะตรงจุดที่แตะ (ท่ากางปีก → ครอสเฟดเป็นท่าเกาะ) ; โหลดท่าบินไม่ได้ = วางลงเลย (startFlight จัดการเอง)
  startFlight(gpsAudio, 0, { perch: new THREE.Vector3(px, -EYE_HEIGHT, pz), faceYaw: Math.atan2(-px, -pz) });
});

replaceBtn.addEventListener('click', () => {
  birdHolder.visible = false;
  landedDir = null;
  startPlacing();
});

// ---------- ถ่ายรูป ----------
function showToast(text) {
  toast.textContent = text;
  toast.hidden = false;
  setTimeout(() => (toast.hidden = true), 2200);
}

function drawVideoCover(ctx, w, h) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  const scale = Math.max(w / vw, h / vh);
  const dw = vw * scale, dh = vh * scale;
  ctx.drawImage(video, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

// ภาพหายาก: ถ่ายตอนช้างกำลังพ่นน้ำ (spraying) และปลายงวงอยู่ในกรอบ → คะแนนพิเศษ
// (ยังไม่มีระบบคะแนนจริงในเกม — เก็บสถิติในมือถือ kyc_stats และใช้แต้มชั่วคราว RARE_BONUS)
const RARE_BONUS = 50;
const rareV = new THREE.Vector3();
// สัตว์ที่มีท่าระวังภัย (กวาง): กำลังเงยหัวมองกล้อง (ท่า ★ "เงยหน้าหูตั้งมองกล้อง" ตามแผนเกม) และอยู่ในกรอบภาพ
function gaurRare() {
  if (!gaurBehavior || !gaurBehavior.facing || !gaurHolder.visible) return null;
  rareV.copy(gaurHolder.position); rareV.y += 0.9; rareV.project(camera);
  return (rareV.z < 1 && Math.abs(rareV.x) < 1 && Math.abs(rareV.y) < 1) ? { label: ANIMALS[gaurShown].name + 'เงยหน้าระวังภัย' } : null;
}
function awardPhoto(rare) {
  let st; try { st = JSON.parse(localStorage.getItem('kyc_stats') || 'null'); } catch { st = null; }
  st = st || { photos: 0, rare: 0, points: 0 };
  st.photos++;
  if (rare) st.rare++;                // แต้มคิดที่ progress.js (ภาพหายาก = ดาว 30 + โบนัส 50)
  localStorage.setItem('kyc_stats', JSON.stringify(st));
  if (rare) showBanner({ icon: 'star', title: 'ภาพหายาก!', sub: `${rare.label} +${RARE_BONUS} แต้มพิเศษ`, cls: 'rare' }, 6000);
}

// ---------- สมุดภาคสนาม: ตัดสินว่าภาพที่ถ่ายมีสัตว์ตัวไหน กี่ดาว (เกณฑ์ตาม docs/game-design.md) ----------
// ★ สัตว์อยู่ในกรอบภาพเกิน 70% · ★★ ใกล้กึ่งกลาง (|x|,|y| < 0.5) และใหญ่ ≥ 15% ของจอ · ★★★ ถ่ายตอนทำท่าพิเศษ (ภาพหายาก)
const isSpeciesId = (id) => SPECIES.some((x) => x.id === id);      // รวมสัตว์ที่เพิ่มผ่านแอดมิน (ลงทะเบียนใน guide.js ตอนโหลด)
const projV = new THREE.Vector3(), projBox = new THREE.Box3();
function ndcRect(box) {   // กล่อง 3D ในโลก → สี่เหลี่ยมบนจอ (NDC -1..1); null ถ้ามีมุมอยู่หลังกล้อง
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < 8; i++) {
    projV.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
    if (projV.z > 1) return null;
    x0 = Math.min(x0, projV.x); x1 = Math.max(x1, projV.x); y0 = Math.min(y0, projV.y); y1 = Math.max(y1, projV.y);
  }
  return { x0, y0, x1, y1 };
}
function pointBox(p, size) { return projBox.setFromCenterAndSize(p, new THREE.Vector3(size, size, size)); }
function subjectsInView() {
  const list = [];
  const add = (id, rect, special) => { if (rect && isSpeciesId(id) && !list.some((x) => x.id === id)) list.push({ id, rect, special }); };
  if (flyGroup.visible) add('hornbill', ndcRect(projBox.setFromObject(flyGroup)), false);
  else if (birdHolder.visible) add('hornbill', ndcRect(projBox.setFromObject(birdHolder)), false);
  if (gaurShown && gaurHolder.visible) add(gaurShown, ndcRect(projBox.setFromObject(gaurHolder)), true);
  const signSubjects = signLock.subjects(); if (signSubjects) for (const s of signSubjects) add(s.id, ndcRect(s.box), true);
  const herdSubjects = scenes && scenes.shown() ? scenes.subjects() : null;          // ฉากจุดสิ้นสุด: สัตว์หลายตัว แต่ละตัวแตะ/ถ่ายได้
  if (herdSubjects) for (const s of herdSubjects) add(s.id, ndcRect(s.box), true);
  else if (scenes && scenes.shown()) {
    scenes.targetWorld(arrowV);
    for (const a of scenes.animalsOf(scenes.activeId())) {
      const id = a === 'elephant_calf' ? 'elephant' : a, def = ANIMALS[a] && ANIMALS[a].styles[style];
      if (def) add(id, ndcRect(pointBox(arrowV, (def.length || def.height || 1) * 1.1)), true);
    }
  }
  return list;
}
// คืนดาว 0 = ไม่ถือว่าถ่ายได้ (อยู่ในกรอบไม่ถึง 70%)
function shotStars(r, rare) {
  const w = r.x1 - r.x0, h = r.y1 - r.y0, area = w * h;
  if (area <= 0) return 0;
  const ox = Math.max(0, Math.min(1, r.x1) - Math.max(-1, r.x0)), oy = Math.max(0, Math.min(1, r.y1) - Math.max(-1, r.y0));
  if (ox * oy / area < 0.7) return 0;
  if (rare) return 3;
  const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  return Math.max(w, h) / 2 >= 0.15 && Math.abs(cx) < 0.5 && Math.abs(cy) < 0.5 ? 2 : 1;
}
let lastShots = [];                 // สัตว์ที่นับเป็นรูปในการกดชัตเตอร์ล่าสุด [{ id, stars, rare }] — ส่งให้ระบบคะแนน
function recordGuide(full, W, H, rare) {
  const made = []; lastShots = [];
  for (const sub of subjectsInView()) {
    const stars = shotStars(sub.rect, rare && sub.special);
    if (!stars) continue;
    const r = sub.rect, bw = (r.x1 - r.x0) / 2 * W, bh = (r.y1 - r.y0) / 2 * H;
    const cx = ((r.x0 + r.x1) / 2 + 1) / 2 * W, cy = (1 - (r.y0 + r.y1) / 2) / 2 * H;
    const k = PHOTO_W / PHOTO_H;
    let cw = Math.min(Math.max(bw * 1.5, bh * 1.5 * k, W * 0.35), W, H * k), ch = cw / k;
    const x = Math.min(Math.max(cx - cw / 2, 0), W - cw), y = Math.min(Math.max(cy - ch / 2, 0), H - ch);
    const c = document.createElement('canvas'); c.width = PHOTO_W; c.height = PHOTO_H;
    c.getContext('2d').drawImage(full, x, y, cw, ch, 0, 0, PHOTO_W, PHOTO_H);
    lastShots.push({ id: sub.id, stars, rare: !!(rare && sub.special) });
    if (recordShot(sub.id, c.toDataURL('image/jpeg', 0.78), stars, rare && sub.special)) made.push(SPECIES.find((q) => q.id === sub.id).name);
  }
  return made;
}

shutter.addEventListener('click', async () => {
  if (PG.speedLocked() && !DEBUG) { showToast('หยุดพายก่อนถ่ายนะ 🛶 เพื่อความปลอดภัย'); return; }
  const rare = (scenes ? scenes.rareMoment() : null) || gaurRare();   // ตัดสินตามจังหวะที่กดชัตเตอร์
  renderer.render(scene, camera);
  const w = canvas.width, h = canvas.height;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  drawVideoCover(ctx, w, h);
  ctx.drawImage(canvas, 0, 0, w, h);

  const blob = await new Promise((res) => out.toBlob(res, 'image/jpeg', 0.92));
  if (!blob) { showToast('ถ่ายรูปไม่สำเร็จ'); return; }
  awardPhoto(rare);
  const fresh = recordGuide(out, w, h, rare);
  {
    const ev = PG.onShots(lastShots), disc = ev.filter((e) => e.type === 'discover');
    // ถ่ายสัตว์ตัวใหม่ได้ → หน้าต่าง "การ์ดใหม่!" (เปิดทีละใบ) · ไม่มีตัวใหม่ → ป้ายแจ้งรางวัลตามปกติ
    if (disc.length && feature('powerCards')) disc.forEach((d, i) => showAnimalCard(d.id, i === 0 && feature('scoring') ? ev : [], { isNew: true, source: 'game' }));
    else if (feature('scoring')) notify(ev);
  }                                   // แต้ม ภารกิจ ตรา ไอเทม จากรูปนี้
  if (fresh.length) showToast(`เจอ${fresh.join(' ')}ครั้งแรก! เก็บลงสมุดภาคสนามแล้ว`);
  openDecorate(out);   // เลือกกรอบ/สติกเกอร์ก่อน แล้วค่อยแชร์หรือบันทึก (src/decorate.js)
});

// จบโชว์อำลา → จบทริป (แต้มจบทริป + ไอเทมไม้พายทอง/แสตมป์คายัค)
window.addEventListener('kyc:trip', (e) => { if (e.detail === 'pageSummary') { const ev = PG.onFinish(); if (feature('scoring')) notify(ev); TL.track('finish'); } });
window.addEventListener('kyc:groupphoto', () => { const ev = PG.onGroupPhoto(); if (feature('scoring')) notify(ev); });

// ---------- ล็อกชัตเตอร์เมื่อเรือเร็ว ----------
const speedWarn = document.createElement('div'); speedWarn.id = 'speedWarn'; speedWarn.hidden = true; speedWarn.textContent = 'หยุดพายก่อนถ่ายนะ 🛶'; document.body.append(speedWarn);
function refreshSpeedLock() { const on = PG.speedLocked() && !DEBUG; shutter.classList.toggle('locked', on); speedWarn.hidden = !on; }
setInterval(refreshSpeedLock, 2000);                                  // GPS เงียบ (เรือหยุด) → ปลดล็อกเองเมื่อพ้นเวลา

// ---------- แตะที่ตัวสัตว์ = ทักทาย/ค้นพบ + การ์ดพลัง ----------
// หาสัตว์ที่อยู่ใต้นิ้ว จากกรอบของสัตว์ที่มองเห็นบนจอ (subjectsInView) · ไม่ทำงานตอนกำลังวางนก/ตะกอง หรือมีหน้าอื่นเปิดอยู่
window.addEventListener('pointerup', (e) => {
  if (!feature('powerCards') || (intro && !intro.hidden)) return;
  if (e.target.closest('button, a, input, .page, #animalCard, #pageProgress, #decorate, #survey, #hbTunePanel, #hobUi, #menuBar, #styleSwitch, #arrive, #gpsChip, #debugBtns')) return;
  if (isCardOpen() || !placeLayer.hidden || !logPlace.hidden || document.querySelector('.page:not([hidden]), .tripPage:not([hidden])')) return;
  const x = (e.clientX / innerWidth) * 2 - 1, y = -((e.clientY / innerHeight) * 2 - 1);
  let hit = null;
  for (const sub of subjectsInView()) {
    const r = sub.rect, padX = (r.x1 - r.x0) * 0.1, padY = (r.y1 - r.y0) * 0.1;
    if (x >= r.x0 - padX && x <= r.x1 + padX && y >= r.y0 - padY && y <= r.y1 + padY) { const area = (r.x1 - r.x0) * (r.y1 - r.y0); if (!hit || area < hit.area) hit = { id: sub.id, area }; }
  }
  if (!hit) return;
  const res = PG.onTap(hit.id);
  showAnimalCard(hit.id, feature('scoring') ? res.events : [], { isNew: res.first, source: 'game', photoMissing: !guideData()[hit.id] });
});

// ---------- ปุ่มสลับ น่ารัก / สมจริง ----------
document.querySelectorAll('#styleSwitch button').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const st = btn.dataset.style;
    if (st === style || switching) return;
    showToast('กำลังโหลด…');
    await showStyle(st);
  });
});

// ---------- ตรวจจับภาพ 3D ค้าง ----------
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  ctxState = 'LOST';
  showToast('ภาพ 3D หยุดชั่วคราว (หน่วยความจำเต็ม)');
});
canvas.addEventListener('webglcontextrestored', () => { ctxState = 'restored'; showToast('ภาพ 3D กลับมาแล้ว'); });

// เปิดแผงตรวจสอบด้วย ?debug=1 (ปิดด้วย ?debug=0) — ใช้หาสาเหตุภาพค้าง
if (DEBUG) {
  window.__kyc = { gaur: () => ({ shown: gaurShown, visible: gaurHolder.visible, motion: !!gaurMotion, pos: gaurHolder.position.toArray(), scale: gaurHolder.scale.x }), placeBird: (x, z) => { birdHolder.position.set(x, -EYE_HEIGHT, z); birdHolder.visible = true; placeLayer.hidden = true; }, scenes: () => scenes, takong: () => { const t = scenes.impl((i) => i.animator); return t ? t.animator() : null; }, tk: () => scenes.impl((i) => i.animator), tg: () => scenes.impl((i) => i.tigerAnimator), mq: () => scenes.impl((i) => i.macaque), deer: () => gaurBehavior, gaurAnim: () => gaurAnim, arrive: (c) => handleArrive(c, gpsAudio), strait: () => ({ on: straitOn, paused, camEnabled: camTracks().map((t) => t.enabled) }), flight: () => (flight ? { mode: flight.wings.mode, t: +flight.lf.t.toFixed(2) } : null) };   // ให้สคริปต์ทดสอบ (tools/browser-check.mjs) อ่านสถานะฉากได้
  const d = document.createElement('div');
  d.id = 'debug';
  document.body.appendChild(d);
  const btns = document.createElement('div');
  btns.id = 'debugBtns';
  btns.innerHTML = '<button id="simApproach">จำลอง: ใกล้ถึง</button><button id="simArrive">จำลอง: ถึงจุด</button><button id="simExit">ออกจากจุด</button>'
    + '<span class="br"></span><button id="simBanana">จำลอง: จุดกินกล้วย</button><button id="simPlay">จำลอง: จุดเล่นน้ำ</button>'
    + '<span class="br"></span><button id="simDeer">จำลอง: กวางม้า</button><button id="deerAlert">กวาง: ระวังภัยเดี๋ยวนี้</button>'
    + '<span class="br"></span><button id="simMacaque">จำลอง: ลิงกัง</button><button id="macaqueEat">ลิง: กินเหาเดี๋ยวนี้</button>'
    + '<span class="br"></span><button id="simTiger">จำลอง: เสือโคร่ง</button><button id="simTigerLook">เสือ: ข้ามไปนอนหลับ</button><button id="simTigerWake">เสือ: ผู้เล่นเข้าใกล้ (ตื่น)</button><button id="simTigerAway">เสือ: ผู้เล่นออกห่าง (หลับ)</button>'
    + '<span class="br"></span><button id="guideSeed">สมุดภาคสนาม: ภาพตัวอย่าง</button><button id="guideClear">ล้างสมุดภาคสนาม</button><button id="giveAll">ได้ไอเทม+แสตมป์ครบ</button><button id="giveNone">ล้างไอเทม+แสตมป์</button>'
    + '<span class="br"></span><button id="simFinale">จำลอง: ฉากโชว์อำลา (เวที)</button><button id="simEnd">จำลอง: จุดสิ้นสุด (AR)</button><button id="simEndGo">จุดสิ้นสุด: เริ่มโชว์</button><button id="simGibbon">จำลอง: ชะนีห้อยโหน</button><button id="simGibbonHang">ชะนี: ข้ามไปห้อย</button>'
    + '<span class="br"></span><button id="progReset">ล้างคะแนน/ภารกิจ/ตรา</button><button id="progTrip">เริ่มทริปใหม่ (สุ่มภารกิจ)</button><button id="progFinish">จำลอง: จบทริป</button>'
    + '<span class="br"></span><button id="simHobbit">จำลอง: บ้านฮ็อบบิท</button><button id="hbTune">ปรับตำแหน่งตัวละครบ้านฮ็อบบิท</button>'
    + '<span class="br"></span><button id="openSurvey">🧭 โหมดสำรวจ (เก็บเส้นทาง/จุด/ตำแหน่งสัตว์)</button>'
    + '<span class="br"></span><button id="myPos">📍 พิกัดตรงนี้ (คัดลอกไปใส่แอดมิน)</button>'
    + '<span class="br"></span><button id="simSignT">จำลอง: ป้ายเสือ</button><button id="simSignK">จำลอง: ป้ายตะกอง</button>'
    + '<span class="br"></span><button id="simTakong">จำลอง: จุดตะกอง</button><button id="simTakongNear">ตะกอง: เข้าใกล้เกิน</button><button id="simStrait">เข้าช่องแคบ</button><button id="simStraitOut">ผ่านช่องแคบ</button>'
    + '<span class="br"></span><button data-p="d-">เกาะ ใกล้</button><button data-p="d+">เกาะ ไกล</button><button data-p="y+">เกาะ สูง</button><button data-p="y-">เกาะ ต่ำ</button>';
  btns.querySelectorAll('button[data-p]').forEach((b) => b.addEventListener('click', () => {
    const [k, sgn] = [b.dataset.p[0], b.dataset.p[1] === '+' ? 1 : -1];
    if (k === 'd') perchDist = Math.min(4, Math.max(0.8, +(perchDist + sgn * 0.2).toFixed(2)));
    else perchY = Math.min(0.6, Math.max(-1.6, +(perchY + sgn * 0.1).toFixed(2)));
    localStorage.setItem('kyc_perch', JSON.stringify({ d: perchDist, y: perchY }));
    if (landedDir && !flight && birdHolder.visible) birdHolder.position.set(landedDir.x * perchDist, perchY, landedDir.z * perchDist);
    showToast(`เกาะ: ห่าง ${perchDist} ม. | สูง ${perchY} ม.`);
  }));
  document.body.appendChild(btns);
  // เมนูทดสอบพับเก็บได้ (ค่าเริ่มต้น: พับ) — ปุ่มจำลองเยอะ เปิดค้างไว้จะบังภาพ
  const tog = document.createElement('button');
  tog.id = 'dbgToggle';
  const setOpen = (open) => { btns.hidden = !open; tog.textContent = open ? 'ซ่อนเมนูทดสอบ' : 'เมนูทดสอบ'; };
  tog.addEventListener('click', () => setOpen(btns.hidden));
  document.body.appendChild(tog);
  setOpen(false);   // เริ่มต้นพับเสมอ ไม่บังภาพตอนเปิดหน้า
  const fake = { name: 'จุดทดสอบ (จำลอง)', approachMessage: 'ชู่!! เงียบๆ นะ พี่กระทิงกำลังลงมากินน้ำ', animal: 'gaur' };
  $('simApproach').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fake, gpsAudio); });
  $('simExit').addEventListener('click', () => { hideGaur(); if (scenes) scenes.hide(); });
  const fakeDeer = { name: 'โป่งกวาง (จำลอง)', approachMessage: 'ชู่!! เงียบๆ นะ กวางม้ากำลังลงมากินน้ำ', animal: 'deer' };
  $('simDeer').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fakeDeer, gpsAudio); setTimeout(() => handleArrive(fakeDeer, gpsAudio), 1500); });
  $('deerAlert').addEventListener('click', () => { if (gaurBehavior) gaurBehavior.trigger(); });
  const fakeMacaque = { name: 'ลิงกัง (จำลอง)', approachMessage: 'ชู่!! เงียบๆ นะ แม่ลิงกำลังหาเหาให้ลูก', scene: 'macaque_family' };
  $('simMacaque').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fakeMacaque, gpsAudio); setTimeout(() => handleArrive(fakeMacaque, gpsAudio), 1500); });
  $('macaqueEat').addEventListener('click', () => { const m = scenes.impl((i) => i.macaque); const a = m && m.macaque(); if (a) { a._eat.next = 0; a._eat.t = 1; } });   // บังคับกินเหาทันที
  const fakeTiger = { name: 'รอยเท้าเสือ (จำลอง)', approachMessage: 'ชู่!! เงียบมาก… มีรอยเท้าใหญ่ริมตลิ่ง', scene: 'tiger_secret' };
  $('simTiger').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fakeTiger, gpsAudio); setTimeout(() => handleArrive(fakeTiger, gpsAudio), 1500); });
  $('guideSeed').addEventListener('click', async () => { await seedDemo(); showToast('ใส่ภาพตัวอย่างลงสมุดภาคสนามแล้ว'); });
  $('guideClear').addEventListener('click', () => { clearGuide(); showToast('ล้างสมุดภาคสนามแล้ว'); });
  $('giveAll').addEventListener('click', () => { collectAll(); showToast('ได้ไอเทมและแสตมป์ครบแล้ว (ทดสอบ)'); });
  $('progReset').addEventListener('click', () => { PG.resetProgress(); showToast('ล้างคะแนน/ภารกิจ/ตราแล้ว (ไอเทมแยกที่ปุ่ม ล้างไอเทม+แสตมป์)'); });
  $('progTrip').addEventListener('click', () => { const st = PG.getState(); if (st.trip) st.trip.finished = true; notify(PG.startTrip().events); showToast('เริ่มทริปใหม่ — ภารกิจสุ่มใหม่'); });
  $('progFinish').addEventListener('click', () => notify(PG.onFinish()));
  $('giveNone').addEventListener('click', () => { clearAll(); showToast('ล้างไอเทมและแสตมป์แล้ว'); });
  const fakeHobbit = { name: 'บ้านฮ็อบบิท (จำลอง)', approachMessage: '', scene: 'hobbit_house' };
  $('simHobbit').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleArrive(fakeHobbit, gpsAudio); });
  initHobbitTune();
  const fakeGibbon = { name: 'ชะนี (จำลอง)', approachMessage: 'ชู่!! ได้ยินเสียงชะนีร้องอยู่บนยอดไม้', scene: 'gibbon_secret' };
  // จำลองจุดที่ล็อกด้วยป้าย (โหมดทดสอบ): เปิดกล้องหาป้ายทันที
  const survey = initSurvey({ getAnimalName: (id) => (ANIMALS[id] && ANIMALS[id].name) || id });
  $('openSurvey').addEventListener('click', () => survey.open());
  // อ่านตำแหน่งต่อเนื่อง ~8 วินาที เฉลี่ยค่าที่แม่นพอ (ใต้ต้นไม้ GPS แกว่ง) แล้วแสดงพร้อมปุ่มคัดลอก
  $('myPos').addEventListener('click', () => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:8px;right:8px;top:30%;z-index:99;background:#fff8ea;color:#3a2614;border:3px solid #5a3a22;border-radius:14px;padding:12px;font:600 .95rem Mitr,sans-serif;text-align:center';
    box.innerHTML = '<div id="mpT">กำลังอ่านตำแหน่ง… ยืนนิ่งๆ สัก 8 วินาที</div><div style="margin-top:8px;display:flex;gap:8px;justify-content:center"><button id="mpC" disabled>คัดลอก</button><button id="mpX">ปิด</button></div>';
    document.body.append(box);
    const t = box.querySelector('#mpT'), cp = box.querySelector('#mpC'); let pts = [], txt = '';
    const id = navigator.geolocation.watchPosition((p) => {
      pts.push(p.coords); if (pts.length > 8) pts.shift();
      const w = pts.map((c) => 1 / Math.max(c.accuracy, 3) ** 2), W = w.reduce((x, y) => x + y, 0);
      const lat = pts.reduce((x, c, i) => x + c.latitude * w[i], 0) / W, lng = pts.reduce((x, c, i) => x + c.longitude * w[i], 0) / W;
      txt = lat.toFixed(6) + ', ' + lng.toFixed(6);
      const acc = Math.min(...pts.map((c) => c.accuracy));
      t.innerHTML = `ละติจูด, ลองจิจูด<br><b style="font-size:1.15rem">${txt}</b><br><small>แม่นประมาณ ±${Math.round(acc)} ม. (${pts.length} ค่า) ${acc > 20 ? '— ยังไม่นิ่ง รอก่อน' : '— ใช้ได้'}</small>`;
      cp.disabled = false;
    }, () => { t.textContent = 'ไม่ได้รับสิทธิ์ตำแหน่ง'; }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    cp.addEventListener('click', async () => { try { await navigator.clipboard.writeText(txt); cp.textContent = 'คัดลอกแล้ว ✓'; } catch { cp.textContent = 'คัดลอกไม่ได้ — จดตัวเลขเอา'; } });
    box.querySelector('#mpX').addEventListener('click', () => { navigator.geolocation.clearWatch(id); box.remove(); });
  });
  for (const [bid, sid] of [['simSignT', 'tiger'], ['simSignK', 'takong']]) { const b = $(bid); if (b) b.addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleArrive({ id: 'test', name: 'ป้าย (จำลอง)', approachMessage: '', sign: { id: sid, ox: 0.75, oz: 0.35, sc: 1 } }, gpsAudio); }); }
  const fakeEnd = { name: 'จุดสิ้นสุด (จำลอง)', approachMessage: 'ใกล้ถึงท่าเรือแล้ว เตรียมดูโชว์อำลานะ', scene: 'pier_finish' };
  $('simEnd').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fakeEnd, gpsAudio); setTimeout(() => handleArrive(fakeEnd, gpsAudio), 1500); });
  $('simEndGo').addEventListener('click', () => { const e = scenes.impl((i) => i.endBegin); if (e) e.endBegin(); });
  $('simFinale').addEventListener('click', () => window.dispatchEvent(new CustomEvent('kyc:finale')));
  $('simGibbon').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fakeGibbon, gpsAudio); setTimeout(() => handleArrive(fakeGibbon, gpsAudio), 1500); });
  $('simGibbonHang').addEventListener('click', () => { const g = scenes.impl((i) => i.gibbonSkipToHang); if (g) g.gibbonSkipToHang(); });
  $('simTigerLook').addEventListener('click', () => { const tg = scenes.impl((i) => i.tigerAnimator); if (tg) tg.skipToSleep(); });
  $('simTigerWake').addEventListener('click', () => { const tg = scenes.impl((i) => i.forceNear); if (tg) tg.forceNear(true); });
  $('simTigerAway').addEventListener('click', () => { const tg = scenes.impl((i) => i.forceNear); if (tg) tg.forceNear(false); });
  const fakeTakong = { name: 'จุดตะกอง (จำลอง)', approachMessage: 'ชู่!! เงียบๆ นะ ตะกองกำลังผึ่งแดดอยู่บนขอนไม้ ค่อยๆ เข้าไป', scene: 'takong_log' };
  $('simTakong').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fakeTakong, gpsAudio); setTimeout(() => handleArrive(fakeTakong, gpsAudio), 1500); });
  $('simTakongNear').addEventListener('click', () => { const tk = scenes.impl((i) => i.fleeIfActive); if (tk) tk.fleeIfActive('close'); });
  $('simStrait').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); enterStrait({ name: 'ช่องแคบหัวมุด (จำลอง)' }, gpsAudio); });
  $('simStraitOut').addEventListener('click', () => exitStrait());
  const fakeBanana = { name: 'จุดกินกล้วยป่า (จำลอง)', approachMessage: 'ชู่!! เงียบๆ นะ แม่ช้างกำลังกินกล้วยป่า', scene: 'elephant_banana' };
  const fakePlay = { name: 'จุดเล่นน้ำ (จำลอง)', approachMessage: 'ชู่!! เงียบๆ นะ ครอบครัวช้างกำลังเล่นน้ำ', scene: 'elephant_play' };
  $('simBanana').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fakeBanana, gpsAudio); setTimeout(() => handleArrive(fakeBanana, gpsAudio), 1500); });
  $('simPlay').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fakePlay, gpsAudio); setTimeout(() => handleArrive(fakePlay, gpsAudio), 1500); });
  $('simArrive').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleArrive(fake, gpsAudio); });
  let last = performance.now();
  setInterval(() => {
    const now = performance.now(), sec = (now - last) / 1000; last = now;
    const m = renderer.info.memory;
    d.textContent = `fps ${Math.round(frames / sec)} | sensor ${Math.round(orientEvents / sec)}/s | webgl ${ctxState} | tex ${m.textures} geo ${m.geometries} | ${style} | gaur ${gaurShown || '-'} | scene ${(scenes && scenes.activeId()) || '-'} spray ${scenes && scenes.spraying() ? 1 : 0} | perch ${perchDist}/${perchY}`;
    frames = 0; orientEvents = 0;
  }, 1000);
}


// ---------- แผนปรับตำแหน่งตัวละครบ้านฮ็อบบิทหน้างาน (โหมดทดสอบ) ----------
function initHobbitTune() {
  const hb = scenes.impl((i) => i.setLayout); if (!hb) return;
  const el = document.createElement('div'); el.id = 'hbTunePanel'; el.hidden = true;
  el.style.cssText = 'position:fixed;left:6px;right:6px;bottom:6px;z-index:61;background:rgba(255,248,234,.95);color:#3a2614;border:3px solid #5a3a22;border-radius:14px;padding:8px;font:500 .8rem Mitr,sans-serif';
  const keys = Object.keys(hb.names);
  el.innerHTML = '<style>#hbTunePanel button{font:600 .8rem Mitr,sans-serif;border:2px solid #5a3a22;border-radius:10px;background:#fff;padding:7px 11px;margin:2px;color:#3a2614} #hbTunePanel select{font:inherit;border:2px solid #5a3a22;border-radius:8px;padding:3px}</style>'
    + '<div><b>ปรับตำแหน่ง</b> <select id="hbK">' + keys.map((k) => `<option value="${k}">${hb.names[k]}</option>`).join('') + '</select> <span id="hbV"></span> <button id="hbX">ปิด</button></div>'
    + '<div id="hbRows"></div><div><button id="hbCopy">คัดลอกค่าทั้งหมด</button><button id="hbReset">คืนค่าเริ่มต้น</button></div>';
  document.body.append(el);
  const $e = (i) => el.querySelector('#' + i);
  const STEP = { x: 0.2, z: 0.2, h: 0.1, roofY: 0.1, roofZ: 0.1, flyX: 0.3, flyZ: 0.3, flyR: 0.3, flyY: 0.2 };
  const LABEL = { x: 'ซ้าย(−)/ขวา(+)', z: 'ถอยเข้าบ้าน(−)/ออกมาหาคน(+)', h: 'ขนาด (ความสูง ม.)', roofY: 'ความสูงหลังคา', roofZ: 'หลังคาถอยจากหน้าบ้าน', flyX: 'วงบิน ซ้าย/ขวา', flyZ: 'วงบิน หน้า/หลัง', flyR: 'รัศมีวงบิน', flyY: 'ความสูงวงบิน' };
  function draw() {
    const k = $e('hbK').value, L = hb.layout()[k]; $e('hbV').textContent = '';
    $e('hbRows').innerHTML = Object.keys(L).map((f) => `<div style="display:flex;align-items:center;gap:4px;margin:2px 0"><span style="flex:1">${LABEL[f] || f}: <b>${(+L[f]).toFixed(2)}</b></span><button data-f="${f}" data-d="-1">−</button><button data-f="${f}" data-d="1">+</button></div>`).join('');
  }
  el.addEventListener('click', (e) => { const b = e.target.closest('button[data-f]'); if (!b) return; const k = $e('hbK').value, L = hb.layout()[k], f = b.dataset.f; hb.setLayout(k, { [f]: +(L[f] + STEP[f] * +b.dataset.d).toFixed(2) }); draw(); });
  $e('hbK').addEventListener('change', draw); $e('hbX').addEventListener('click', () => { el.hidden = true; });
  $e('hbCopy').addEventListener('click', async (e) => { const t = JSON.stringify(hb.layout()); try { await navigator.clipboard.writeText(t); e.target.textContent = 'คัดลอกแล้ว ✓'; } catch { prompt('คัดลอกข้อความนี้', t); } });
  $e('hbReset').addEventListener('click', () => { hb.resetLayout(); draw(); showToast('คืนค่าเริ่มต้นแล้ว (เปิดฉากใหม่เพื่อใช้)'); });
  $('hbTune').addEventListener('click', () => { el.hidden = false; draw(); });
}
