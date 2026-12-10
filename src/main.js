import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ANIMALS, MOTIONS, STYLES } from './animals.js';
import { readTestPointFromUrl, loadCheckpoints, startGps, createAudio, saveTestPoint, getPositionOnce } from './gps.js';

const $ = (id) => document.getElementById(id);
const video = $('cam'), canvas = $('scene');
const intro = $('intro'), msg = $('msg'), shutter = $('shutter'), toast = $('toast');
const placeLayer = $('place'), replaceBtn = $('replace');
const gpsChip = $('gps'), arrive = $('arrive'), styleSwitch = $('styleSwitch');
readTestPointFromUrl();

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
flyGroup.add(flyBob);
flyGroup.visible = false;
scene.add(flyGroup);

const birdPivot = new THREE.Group(); // ตัวนี้ขยับ (โยก/กระโดด)
const birdHolder = new THREE.Group(); // ตัวนี้อยู่กับที่ในโลก
birdHolder.add(birdPivot);
scene.add(birdHolder);
birdHolder.visible = false; // ซ่อนจนกว่าผู้เล่นจะแตะวางบนพื้น

// เงากลมใต้เท้านก ช่วยให้ดูยืนบนพื้น
const shadow = (function makeShadow() {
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
  birdHolder.add(mesh); // อยู่กับ holder ไม่ขยับตามท่ากระโดด
  return mesh;
})();

// ---------- โหลดโมเดลจากรายชื่อสัตว์ (src/animals.js) ----------
const CURRENT_ANIMAL = 'hornbill'; // เฟสนี้มีสัตว์ตัวเดียว
let style = localStorage.getItem('kyc_style');
if (!STYLES.includes(style)) style = 'cute';
const modelCache = {};   // style -> Group (โหลดครั้งเดียวต่อสไตล์)
let activeModel = null;
let activeMotion = MOTIONS.bouncy;
const loader = new GLTFLoader();

const scaleCache = {};   // 'animal:style' -> สเกลของท่ายืน (ท่าบินใช้สเกลเดียวกัน)
async function loadModel(animalId, st, variant = 'stand') {
  const key = animalId + ':' + st + ':' + variant;
  if (modelCache[key]) return modelCache[key];
  const styleDef = ANIMALS[animalId].styles[st];
  const sKey = animalId + ':' + st;
  if (variant === 'fly' && !scaleCache[sKey]) await loadModel(animalId, st, 'stand');
  const file = variant === 'fly' ? styleDef.fly.file : styleDef.file;
  return new Promise((resolve, reject) => {
    loader.load(import.meta.env.BASE_URL + 'models/' + file, (gltf) => {
      const model = gltf.scene;
      if (variant === 'fly') {
        // ท่าบิน: สเกลเท่าท่ายืน จุดอ้างอิงที่กึ่งกลางตัว
        model.scale.setScalar(scaleCache[sKey]);
        const c = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
        model.position.set(-c.x, -c.y, -c.z);
      } else {
        // ท่ายืน: ปรับให้สูงตาม height เมตร วางเท้าไว้ที่ y=0 กึ่งกลางที่ x,z=0
        const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
        const sc = styleDef.height / (size.y || 1);
        model.scale.setScalar(sc);
        scaleCache[sKey] = sc;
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
    if (activeModel) birdPivot.remove(activeModel);
    flyBob.clear();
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
function animateBird(t) {
  activeMotion(birdPivot, t);
}

function loop() {
  requestAnimationFrame(loop);
  frames++;
  updateCamera();
  animateBird(clock.getElapsedTime());
  updateFlight(clock.getElapsedTime());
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
  shutter.hidden = false;
  styleSwitch.hidden = false;
  startPlacing();
  loop();
  beginGps(audio);
});

// ---------- GPS แจ้งเตือนเมื่อเข้าใกล้จุด ----------
let gpsWatch = null, gpsAudio = null;
async function beginGps(audio) {
  gpsAudio = audio;
  if (gpsWatch !== null) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; }
  const checkpoints = await loadCheckpoints(import.meta.env.BASE_URL);
  gpsChip.hidden = false;
  gpsWatch = startGps(checkpoints, {
    onStatus(st) {
      if (st.state === 'nopoints') gpsChip.textContent = '📍 ยังไม่มีจุดเช็คพอยต์ — แตะที่นี่เพื่อตั้งจุดทดสอบตรงที่ยืนอยู่';
      else if (st.state === 'waiting') gpsChip.textContent = '📍 กำลังหาตำแหน่ง…';
      else if (st.state === 'denied') gpsChip.textContent = '📍 ไม่ได้รับสิทธิ์ตำแหน่ง (ตั้งค่า > Safari > ตำแหน่ง)';
      else {
        const d = Math.round(st.dist), a = Math.round(st.acc);
        gpsChip.textContent = st.inside
          ? `📍 อยู่ในจุด ${st.nearest.name} (GPS ±${a} ม.)`
          : `📍 ห่าง ${st.nearest.name} ${d} ม. (GPS ±${a} ม.)`;
      }
    },
    onApproach: (c) => handleApproach(c, audio),
    onEnter: (c) => handleArrive(c, audio),
  });
}
arrive.addEventListener('click', () => (arrive.hidden = true));

let bannerTimer = null;
function showBanner(html, cls, ms) {
  arrive.className = cls;
  arrive.innerHTML = html;
  arrive.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => (arrive.hidden = true), ms);
}

// ใกล้ถึงจุด: เสียงเบาๆ + ข้อความ (กำหนดต่อจุดได้ใน checkpoints.json: approachMessage / approachRadius)
function handleApproach(c, audio) {
  audio.soft();
  audio.play(soundUrl('call'));
  showBanner(`🤫 ${c.approachMessage || 'ใกล้ถึง ' + c.name + ' แล้ว'}`, 'approach', 8000);
  const def = ANIMALS[CURRENT_ANIMAL].styles[style];
  if (def.fly) loadModel(CURRENT_ANIMAL, style, 'fly').catch(() => {}); // โหลดท่าบินรอไว้ล่วงหน้า
}

// ถึงจุด: เสียงกริ่ง + ข้อความ + นกบินมาเกาะหัวเรือ
function handleArrive(c, audio) {
  audio.chime();
  showBanner(`ถึงจุดแล้ว!<br /><b>${c.name}</b><br />หยุดพายก่อน แล้วยกกล้อง`, '', 7000);
  startFlight(audio);
}

function soundUrl(kind) {
  const f = ANIMALS[CURRENT_ANIMAL].sounds && ANIMALS[CURRENT_ANIMAL].sounds[kind];
  return f ? import.meta.env.BASE_URL + 'sounds/' + f : null;
}

// ---------- นกบินมาเกาะหัวเรือ ----------
// ไม่มีตำแหน่ง 3 มิติจริง: เกาะที่ "หน้าผู้เล่น" ตามทิศที่กล้องหันอยู่ตอนถึงจุด (เรือเคลื่อนที่ไปพร้อมผู้เล่น)
const PERCH_DIST = 1.7, PERCH_Y = -0.8, FLY_START_DIST = 7, FLY_START_Y = 1.6, FLIGHT_SEC = 3.4;
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const dummy = new THREE.Object3D();
let landBounceAt = -1;

async function startFlight(audio) {
  if (flight) return;
  placeLayer.hidden = true;
  replaceBtn.hidden = false;
  // ทิศหน้าผู้เล่น (แนวนอน) จากทิศที่กล้องหันอยู่
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  f.y = 0;
  if (f.lengthSq() < 0.01) f.set(0, 0, -1);
  f.normalize();
  const perch = new THREE.Vector3(f.x * PERCH_DIST, PERCH_Y, f.z * PERCH_DIST);
  const faceYaw = Math.atan2(-perch.x, -perch.z); // หันหน้าเข้าหาผู้เล่น

  const def = ANIMALS[CURRENT_ANIMAL].styles[style];
  let flyModel = null;
  if (def.fly) { try { flyModel = await loadModel(CURRENT_ANIMAL, style, 'fly'); } catch { /* ไม่มีท่าบินก็วางเลย */ } }
  if (!flyModel || !activeModel) { landBird(perch, faceYaw, audio); return; }

  // เริ่มบินจากด้านข้างไกลๆ และสูง
  const side = (Math.random() < 0.5 ? -1 : 1) * 0.9;
  const ang = Math.atan2(f.x, f.z) + side;
  const p0 = new THREE.Vector3(Math.sin(ang) * FLY_START_DIST, FLY_START_Y, Math.cos(ang) * FLY_START_DIST);
  const p1 = p0.clone().add(perch).multiplyScalar(0.5).add(new THREE.Vector3(0, 1.4, 0));
  flyBob.clear();
  flyBob.add(flyModel);
  birdHolder.visible = false;      // ซ่อนท่ายืนระหว่างบิน
  flyGroup.visible = true;
  flight = { t0: clock.getElapsedTime(), p0, p1, p2: perch, faceYaw, audio };
}

function updateFlight(t) {
  if (flight) {
    const { t0, p0, p1, p2, faceYaw } = flight;
    const u = Math.min((t - t0) / FLIGHT_SEC, 1);
    const s = 1 - Math.pow(1 - u, 2.2);           // ช้าลงตอนใกล้ลง
    const pos = new THREE.Vector3()
      .addScaledVector(p0, (1 - s) * (1 - s))
      .addScaledVector(p1, 2 * (1 - s) * s)
      .addScaledVector(p2, s * s);
    const tan = new THREE.Vector3()
      .addScaledVector(p0.clone().sub(p1), -2 * (1 - s))
      .addScaledVector(p2.clone().sub(p1), 2 * s);
    if (tan.lengthSq() < 1e-6) tan.set(0, 0, 1);
    dummy.position.copy(pos);
    dummy.lookAt(pos.clone().add(tan));           // หน้านก (+Z ของโมเดล) หันไปทางที่บิน
    flyGroup.position.copy(pos);
    const face = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, faceYaw, 0));
    flyGroup.quaternion.copy(dummy.quaternion).slerp(face, smooth(0.8, 1, u));
    // หลอกว่ากระพือปีก: โยกขึ้นลง + เอียงซ้ายขวา + ยืดหดเล็กน้อย
    const amp = 1 - smooth(0.85, 1, u) * 0.7, ph = t * 16;
    flyBob.position.y = Math.sin(ph) * 0.07 * amp;
    flyBob.rotation.z = Math.sin(ph) * 0.28 * amp;
    flyBob.scale.set(1, 1 + Math.sin(ph + 1.5) * 0.06 * amp, 1);
    if (u >= 1) {
      const { audio } = flight;
      flight = null;
      flyGroup.visible = false;
      flyBob.clear();
      // ทิ้งท่าบินคืนหน่วยความจำ
      for (const k in modelCache) if (k.endsWith(':fly')) { disposeModel(modelCache[k]); delete modelCache[k]; }
      landBird(p2, faceYaw, audio);
    }
  }
  // กระดอนเล็กๆ ตอนลงเกาะ
  if (landBounceAt >= 0) {
    const k = (t - landBounceAt) / 0.45;
    if (k >= 1) landBounceAt = -1;
    else birdPivot.position.y += Math.sin(k * Math.PI) * 0.14;
  }
}

function landBird(perch, faceYaw, audio) {
  birdHolder.position.copy(perch);
  birdHolder.rotation.y = faceYaw;
  birdHolder.visible = true;
  landBounceAt = clock.getElapsedTime();
  if (audio) audio.play(soundUrl('land'));
}

// แตะกล่อง GPS -> ตั้งตำแหน่งที่ยืนอยู่เป็นจุดทดสอบ (เก็บในมือถือเท่านั้น ไม่ขึ้น GitHub)
gpsChip.addEventListener('click', async () => {
  if (!confirm('ตั้งตำแหน่งที่คุณยืนอยู่ตอนนี้เป็น "จุดทดสอบ" ใช่ไหม?\n(เดินออกไปไกล 50 ม. แล้วเดินกลับมา จะมีเสียงเตือน)')) return;
  try {
    gpsChip.textContent = '📍 กำลังอ่านตำแหน่ง…';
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
  birdHolder.position.set(px, -EYE_HEIGHT, pz);
  birdHolder.rotation.y = Math.atan2(-px, -pz); // หันหน้าเข้าหาผู้เล่น
  birdHolder.visible = true;
  placeLayer.hidden = true;
  replaceBtn.hidden = false;
});

replaceBtn.addEventListener('click', () => {
  birdHolder.visible = false;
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

shutter.addEventListener('click', async () => {
  renderer.render(scene, camera);
  const w = canvas.width, h = canvas.height;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  drawVideoCover(ctx, w, h);
  ctx.drawImage(canvas, 0, 0, w, h);

  const blob = await new Promise((res) => out.toBlob(res, 'image/jpeg', 0.92));
  if (!blob) { showToast('ถ่ายรูปไม่สำเร็จ'); return; }
  const file = new File([blob], `khao-yai-hornbill-${Date.now()}.jpg`, { type: 'image/jpeg' });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Khao Yai Canoe Safari' });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return; // ผู้ใช้ปิดเมนูแชร์
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  showToast('บันทึกรูปแล้ว');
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
const dbgParam = new URLSearchParams(location.search).get('debug');
if (dbgParam === '1') localStorage.setItem('kyc_debug', '1');
if (dbgParam === '0') localStorage.removeItem('kyc_debug');
if (localStorage.getItem('kyc_debug')) {
  const d = document.createElement('div');
  d.id = 'debug';
  document.body.appendChild(d);
  const btns = document.createElement('div');
  btns.id = 'debugBtns';
  btns.innerHTML = '<button id="simApproach">จำลอง: ใกล้ถึง</button><button id="simArrive">จำลอง: ถึงจุด</button>';
  document.body.appendChild(btns);
  const fake = { name: 'จุดทดสอบ (จำลอง)', approachMessage: 'ชู่!! เงียบๆ นะ พี่กระทิงกำลังลงมากินน้ำ' };
  $('simApproach').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleApproach(fake, gpsAudio); });
  $('simArrive').addEventListener('click', () => { if (!gpsAudio) return showToast('กดเริ่มสำรวจก่อน'); handleArrive(fake, gpsAudio); });
  let last = performance.now();
  setInterval(() => {
    const now = performance.now(), sec = (now - last) / 1000; last = now;
    const m = renderer.info.memory;
    d.textContent = `fps ${Math.round(frames / sec)} | sensor ${Math.round(orientEvents / sec)}/s | webgl ${ctxState} | tex ${m.textures} geo ${m.geometries} | ${style}`;
    frames = 0; orientEvents = 0;
  }, 1000);
}
