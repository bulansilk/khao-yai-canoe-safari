import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readTestPointFromUrl, loadCheckpoints, startGps, createAudio, saveTestPoint, getPositionOnce } from './gps.js';

const $ = (id) => document.getElementById(id);
const video = $('cam'), canvas = $('scene');
const intro = $('intro'), msg = $('msg'), shutter = $('shutter'), toast = $('toast');
const placeLayer = $('place'), replaceBtn = $('replace');
const gpsChip = $('gps'), arrive = $('arrive');
readTestPointFromUrl();

const BIRD_HEIGHT = 0.9;   // ความสูงนกประมาณ (เมตร)
const EYE_HEIGHT = 1.4;    // สมมติว่าถือมือถือสูงจากพื้นประมาณ (เมตร)
const MIN_DIST = 1.2;      // วางนกใกล้สุด (เมตร)
const MAX_DIST = 5;        // วางนกไกลสุด (เมตร)
const HOP_EVERY = 3;       // กระโดดทุกกี่วินาที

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

const birdPivot = new THREE.Group(); // ตัวนี้ขยับ (โยก/กระโดด)
const birdHolder = new THREE.Group(); // ตัวนี้อยู่กับที่ในโลก
birdHolder.add(birdPivot);
scene.add(birdHolder);
birdHolder.visible = false; // ซ่อนจนกว่าผู้เล่นจะแตะวางบนพื้น

// เงากลมใต้เท้านก ช่วยให้ดูยืนบนพื้น
(function makeShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 32),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.01;
  birdHolder.add(mesh); // อยู่กับ holder ไม่ขยับตามท่ากระโดด
})();

new GLTFLoader().load(
  import.meta.env.BASE_URL + 'models/Hornbill_cute.glb',
  (gltf) => {
    const model = gltf.scene;
    // ปรับขนาดให้สูง ~BIRD_HEIGHT เมตร และวางเท้าไว้ที่ y=0
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const s = BIRD_HEIGHT / (size.y || 1);
    model.scale.setScalar(s);
    const box2 = new THREE.Box3().setFromObject(model);
    const c = box2.getCenter(new THREE.Vector3());
    model.position.set(-c.x, -box2.min.y, -c.z);
    birdPivot.add(model);
  },
  undefined,
  (e) => { console.error(e); msg.textContent = 'โหลดโมเดลนกไม่สำเร็จ'; }
);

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

window.addEventListener('deviceorientation', (e) => {
  if (e.alpha == null) return;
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
  birdPivot.rotation.z = Math.sin(t * 1.2) * 0.06;            // โยกตัวช้าๆ
  birdPivot.rotation.y = Math.sin(t * 0.6) * 0.15;
  const ph = (t % HOP_EVERY) / HOP_EVERY;                       // 0..1 ในแต่ละรอบ 3 วิ
  const hopWindow = 0.2;                                        // กระโดดในช่วงต้นรอบ
  birdPivot.position.y = ph < hopWindow ? Math.sin((ph / hopWindow) * Math.PI) * 0.25 : 0;
}

function loop() {
  requestAnimationFrame(loop);
  updateCamera();
  animateBird(clock.getElapsedTime());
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
    onEnter(c) {
      audio.chime();
      arrive.innerHTML = `ถึงจุดแล้ว!<br /><b>${c.name}</b><br />หยุดพายก่อน แล้วยกกล้อง`;
      arrive.hidden = false;
      setTimeout(() => (arrive.hidden = true), 6000);
    },
  });
}
arrive.addEventListener('click', () => (arrive.hidden = true));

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
