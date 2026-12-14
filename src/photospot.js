// photospot.js — "ถ่ายรูปกับฉาก" (Photo Spot): ผู้เล่นเลือกฉาก เปิดกล้องหน้า ระบบตัดตัวคนออกจากพื้นหลังแบบเรียลไทม์แล้ววางลงในภาพฉาก
//   ลำดับ: เลือกฉาก+สไตล์ → ข้อความความเป็นส่วนตัว → กล้องหน้า (หรือเลือกรูปจากอัลบั้ม) → จัดตำแหน่ง ลาก/ถ่างสองนิ้ว → นับถอยหลัง 3-2-1 → ชัตเตอร์ → ถ่ายใหม่/บันทึก/แชร์/กรอบ+สติกเกอร์
//   ตัดตัวคน: MediaPipe Tasks Vision ImageSegmenter (selfie_segmenter) — ไลบรารี+wasm โหลดจาก jsdelivr, ตัวโมเดล .tflite อยู่ในโปรเจกต์ (public/models/selfie_segmenter.tflite)
//   ประมวลผลบนเครื่องเท่านั้น ไม่มีการส่งภาพขึ้นเซิร์ฟเวอร์ · มาสก์ขนาด 256px (ขนาดอินพุตของโมเดล) ขยายด้วย bilinear ขอบจึงนุ่ม ~3–4px ที่ 1080 (ไม่ใช้ ctx.filter เพราะ iOS Safari ไม่รองรับ)
//   ภาพที่ถ่ายเก็บใน IndexedDB (photodb.js) ให้หน้าสรุปทริปและโปสการ์ดใช้ · ฉากโชว์อำลา (finale_show_*) เป็นฉากที่ 9 + ใช้เป็นพื้นหน้าจบทริป (finale.js)
import { addPhoto } from './photodb.js';
import { has } from './collection.js';
import { playbackSession, releaseSession } from './finaleAudio.js';
import { openDecorate } from './decorate.js';
import { shareBlob, downloadBlob, loadImage, drawCover } from './share.js';

const MP_VERSION = '0.10.14';
const MP_LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
export const MP_FILES = ['vision_bundle.mjs', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm'].map((f) => `${MP_LIB}/${f}`);      // ให้ offline.js เก็บล่วงหน้า
const W = 1080, H = 1920;                          // ขนาดภาพผลลัพธ์
const BASE = import.meta.env.BASE_URL;
const PRIVACY = 'ภาพของคุณประมวลผลในมือถือเท่านั้น ไม่ถูกส่งไปที่ไหน';

// ฉาก: group = หมวดในหน้าเลือกฉาก ('boat' = ระหว่างพายเรือ, 'park' = กิจกรรมในสวน) · zones = แสตมป์โซนที่ผูกกับฉาก (ผู้เล่นสะสมแล้ว → การ์ดฉากมีป้าย "ปลดล็อกแล้ว")
//   pose = ท่าเริ่มต้น 'stand' | 'sit' · stand / sit = ปรับตำแหน่งต่อฉาก { base: ฐานตัวคนเป็นสัดส่วนความสูงภาพ, scale: คูณขนาด, crop: (เฉพาะนั่ง) ส่วนบนของตัวที่เอามา }
//   rim = วาดขอบเรือใสทับด้านหน้าตัวคน (ฉากพายเรือกระจก)
//   tone = โทนสีตัวคนให้เข้ากับฉาก แยกตามสไตล์: tint = สีผสมทับ, alpha = ความแรง 0–1, dark = ทำให้มืดลง 0–1 (ฉากค่ำ)
const WARM = (a, d = 0) => ({ tint: '255,190,110', alpha: a, dark: d });
export const SPOT_SCENES = [
  { id: 'pier', name: 'ท่าน้ำคลองเรือเก่า', file: 'scene1_pier', group: 'boat', zones: ['canoe'],
    tone: { cute: { tint: '255,176,80', alpha: 0.16, dark: 0 }, real: { tint: '255,170,70', alpha: 0.2, dark: 0.04 } } },
  { id: 'fallen_tree', name: 'ช่องแคบหัวมุด', file: 'scene2_fallen_tree', group: 'boat', zones: ['canoe'],
    tone: { cute: { tint: '255,205,130', alpha: 0.12, dark: 0 }, real: { tint: '255,200,120', alpha: 0.14, dark: 0.1 } } },
  { id: 'grassland', name: 'ทุ่งหญ้าชมวิว', file: 'scene3_grassland', group: 'boat', zones: ['flower'],
    tone: { cute: { tint: '255,225,170', alpha: 0.07, dark: 0 }, real: { tint: '255,225,170', alpha: 0.08, dark: 0 } } },
  { id: 'glass_kayak', name: 'พายเรือกระจก', file: 'scene5_glass_kayak', group: 'boat', zones: ['canoe'], pose: 'sit', rim: true,
    sit: { base: 0.70, scale: 0.9, crop: 0.58 },
    tone: { cute: { tint: '255,230,190', alpha: 0.06, dark: 0 }, real: { tint: '255,225,180', alpha: 0.08, dark: 0.06 } } },
  { id: 'atv_flowers', name: 'ขับ ATV ทุ่งดอกไม้', file: 'scene4_atv_flowers', group: 'park', zones: ['atv', 'flower'],
    tone: { cute: WARM(0.12), real: WARM(0.1) } },
  { id: 'minipigs', name: 'มินิซูหมูจิ๋ว', file: 'scene6_minipigs', group: 'park', zones: ['minizoo'],
    stand: { base: 0.95, scale: 0.85 },                                    // ต่ำลงและเล็กลง 15% ให้ดูเหมือนนั่งยองๆ กับหมู
    tone: { cute: { tint: '255,225,170', alpha: 0.08, dark: 0 }, real: { tint: '255,225,170', alpha: 0.08, dark: 0.04 } } },
  { id: 'hanbok', name: 'มุมฮันบก', file: 'scene7_hanbok', group: 'park', zones: ['cafe'],
    tone: { cute: { tint: '255,170,150', alpha: 0.13, dark: 0.03 }, real: { tint: '255,165,140', alpha: 0.15, dark: 0.08 } } },     // ฉากยามเย็นสีชมพู
  // ฉากโชว์อำลา (เวทีสัตว์โชว์ยามเย็น / ท่าไม้ยามค่ำ): ปลดล็อกด้วยแสตมป์ "เที่ยวครบทุกโซน" · ใช้ร่วมกับหน้าจบทริป (finale.js)
  { id: 'finale', name: 'ฉากโชว์อำลา', file: 'finale_show', group: 'finale', zones: ['all'],
    tone: { cute: { tint: '255,170,120', alpha: 0.13, dark: 0.05 }, real: { tint: '255,195,130', alpha: 0.1, dark: 0.2 } } },
  { id: 'roundhouse', name: 'บ้านประตูกลม', file: 'scene8_roundhouse', group: 'park', zones: ['cafe'],
    tone: { cute: { tint: '255,225,170', alpha: 0.08, dark: 0 }, real: { tint: '255,220,160', alpha: 0.1, dark: 0.04 } } },
];
const GROUPS = [['boat', 'ระหว่างพายเรือ'], ['park', 'กิจกรรมในสวน'], ['finale', 'ปิดท้ายทริป']];
const POSE_DEFAULT = { stand: { base: 0.92, scale: 1 }, sit: { base: 0.8, scale: 0.9, crop: 0.58 } };

const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
let root = null, view = 'select';
let sceneIdx = 0, style = 'cute', pose = 'stand';
let stream = null, vid = null, source = 'camera';              // source: 'camera' | 'album'
let cv = null, g = null, raf = 0;
const sceneImgs = {};
const pers = { canvas: document.createElement('canvas'), g: null, tw: 0, th: 0 };   // ชั้นตัวคน (ตัดแล้ว)
const maskState = { c: document.createElement('canvas'), ok: false, bb: null, vote: 0, polarity: 1 };
const place = { offX: 0, offY: 0, scale: 1 };
let staticSrc = null, staticReady = false;                        // รูปจากอัลบั้ม: ตัดครั้งเดียว
let busy = false, lastT = -1;

// ---------- MediaPipe ----------
let seg = null, segMode = '', segFail = false, segLoading = null;
function loadSegmenter() {
  if (seg) return Promise.resolve(seg);
  if (segFail) return Promise.resolve(null);
  if (segLoading) return segLoading;
  segLoading = (async () => {
    try {
      const mod = await import(/* @vite-ignore */ `${MP_LIB}/vision_bundle.mjs`);
      const fileset = await mod.FilesetResolver.forVisionTasks(`${MP_LIB}/wasm`);
      const make = (delegate) => mod.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: BASE + 'models/selfie_segmenter.tflite', delegate },
        runningMode: 'VIDEO', outputCategoryMask: false, outputConfidenceMasks: true,
      });
      try { seg = await make('GPU'); } catch { seg = await make('CPU'); }
      segMode = 'VIDEO';
      return seg;
    } catch (e) { console.error('MediaPipe', e); segFail = true; return null; }
    finally { segLoading = null; }
  })();
  return segLoading;
}
async function setSegMode(mode) { if (seg && segMode !== mode) { await seg.setOptions({ runningMode: mode }); segMode = mode; } }

// ผลลัพธ์ confidence mask → ช่องอัลฟาของ maskState.c (ขาว = คน) + กรอบตัวคน (bb, สัดส่วน 0–1 ของเฟรม)
function applyMask(result) {
  const m = result && result.confidenceMasks && result.confidenceMasks[0];
  if (!m) return;
  const w = m.width, h = m.height, f = m.getAsFloat32Array(), c = maskState.c;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  // ขั้วของมาสก์ (ค่าสูง = คน หรือกลับกัน) ต่างกันตามโมเดล → ตัดสินจากพื้นที่กลางภาพช่วงล่าง (มักเป็นตัวคน) เทียบมุมบน (มักเป็นพื้นหลัง) แล้วโหวตให้นิ่ง
  let cs = 0, cn = 0, ks = 0, kn = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = x / w, ny = y / h, v = f[y * w + x];
    if (nx > 0.3 && nx < 0.7 && ny > 0.4 && ny < 0.9) { cs += v; cn++; } else if (ny < 0.12 && (nx < 0.2 || nx > 0.8)) { ks += v; kn++; }
  }
  maskState.vote = clamp(maskState.vote + (cs / Math.max(cn, 1) >= ks / Math.max(kn, 1) ? 1 : -1), -12, 12);
  maskState.polarity = maskState.vote >= 0 ? 1 : -1;
  const img = (maskState.img && maskState.img.width === w && maskState.img.height === h) ? maskState.img : (maskState.img = new ImageData(w, h));
  const d = img.data, inv = maskState.polarity < 0;
  let minX = 1, maxX = 0, minY = 1, maxY = 0, count = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, v = inv ? 1 - f[i] : f[i], a = clamp((v - 0.35) / 0.3, 0, 1);     // ตัดคมขึ้นเล็กน้อย
    const k = i * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = a * 255;
    if (a > 0.5) { count++; const nx = x / w, ny = y / h; if (nx < minX) minX = nx; if (nx > maxX) maxX = nx; if (ny < minY) minY = ny; if (ny > maxY) maxY = ny; }
  }
  c.getContext('2d').putImageData(img, 0, 0);
  if (count / (w * h) > 0.01) {
    const bb = { minX, maxX, minY, maxY };
    const o = maskState.bb;
    if (!o) maskState.bb = bb; else for (const k of Object.keys(bb)) o[k] += (bb[k] - o[k]) * 0.25;   // กรอบไม่สั่น
    maskState.ok = true;
  } else { maskState.ok = false; }
}
// ไม่มี MediaPipe: ใช้มาสก์วงรีนุ่มๆ แทน ภาพคนจะไม่เป็นสี่เหลี่ยมแข็ง (แต่พื้นหลังเดิมยังติดอยู่)
function fallbackMask() {
  const c = maskState.c; c.width = c.height = 256; const x = c.getContext('2d'); x.clearRect(0, 0, 256, 256);
  const gr = x.createRadialGradient(128, 128, 40, 128, 128, 126); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
  maskState.bb = { minX: 0.08, maxX: 0.92, minY: 0.05, maxY: 0.95 }; maskState.ok = true;
}

// ---------- ชั้นตัวคน ----------
function tone() { const t = SPOT_SCENES[sceneIdx].tone[style]; return t; }
function buildPerson(src, sw, sh) {
  const sc = Math.min(1, 960 / Math.max(sw, sh)), tw = Math.round(sw * sc), th = Math.round(sh * sc), p = pers.canvas;
  if (p.width !== tw || p.height !== th) { p.width = tw; p.height = th; pers.g = p.getContext('2d'); }
  const x = pers.g; x.imageSmoothingQuality = 'high';
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, tw, th); x.drawImage(src, 0, 0, tw, th);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(maskState.c, 0, 0, tw, th);                 // ขยายมาสก์ 256px → ขอบนุ่ม
  const t = tone();
  x.globalCompositeOperation = 'source-atop';
  if (t.alpha > 0) { x.fillStyle = `rgba(${t.tint},${t.alpha})`; x.fillRect(0, 0, tw, th); }
  if (t.dark > 0) { x.fillStyle = `rgba(10,16,40,${t.dark})`; x.fillRect(0, 0, tw, th); }
  x.globalCompositeOperation = 'source-over';
  pers.tw = tw; pers.th = th;
}

const sitC = document.createElement('canvas');                          // ชั้นครึ่งตัวบน (ท่านั่ง)
function poseCfg() { const sc = SPOT_SCENES[sceneIdx]; return { ...POSE_DEFAULT[pose], ...(sc[pose] || {}) }; }
function compose() {
  const sc = SPOT_SCENES[sceneIdx], img = sceneImgs[`${sc.file}_${style}`];
  g.globalCompositeOperation = 'source-over';
  if (img) drawCover(g, img, 0, 0, W, H); else { g.fillStyle = '#16251a'; g.fillRect(0, 0, W, H); }
  if (!maskState.ok || !pers.tw || !maskState.bb) return;
  const bb = maskState.bb, pc = poseCfg(), S = (0.62 * H / pers.th) * place.scale * pc.scale, mirror = source === 'camera';
  const sit = pose === 'sit';
  let layer = pers.canvas, ay = bb.maxY * pers.th, baseY = pc.base;
  if (sit) {                                                              // ท่านั่ง: ตัดเฉพาะครึ่งตัวบน แล้วจางหายที่ขอบล่าง (ซ่อนไว้หลังขอบเรือ/ของหน้าตัว)
    const top = bb.minY * pers.th, ch = Math.max(8, Math.round((bb.maxY - bb.minY) * pers.th * pc.crop));
    if (sitC.width !== pers.tw || sitC.height !== ch) { sitC.width = pers.tw; sitC.height = ch; }
    const x = sitC.getContext('2d'); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, sitC.width, ch);
    x.drawImage(pers.canvas, 0, top, pers.tw, ch, 0, 0, pers.tw, ch);
    const fg = x.createLinearGradient(0, ch * 0.78, 0, ch); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, 'rgba(0,0,0,1)');
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = fg; x.fillRect(0, ch * 0.78, sitC.width, ch * 0.22); x.globalCompositeOperation = 'source-over';
    layer = sitC; ay = ch;
  } else if (bb.maxY > 0.96) baseY = Math.max(baseY, 1.02);               // ครึ่งตัว (ตัดที่ขอบเฟรมล่าง) → ให้ตัวยื่นลงนอกภาพ ไม่ลอยกลางภาพ
  const tx = W * 0.5 + place.offX, ty = H * baseY + place.offY;
  const ax = (bb.minX + bb.maxX) / 2 * pers.tw, bw = (bb.maxX - bb.minX) * pers.tw * S;
  if (!sit) {                                                             // เงาวงรีจางๆ ใต้เท้า (วาดก่อนตัวคน)
    g.save(); g.translate(tx, ty); g.scale(1, 0.16);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, Math.max(bw * 0.55, 60));
    gr.addColorStop(0, 'rgba(0,0,0,.30)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, Math.max(bw * 0.55, 60), 0, Math.PI * 2); g.fill(); g.restore();
  }
  g.save(); g.translate(tx, ty); g.scale(mirror ? -S : S, S); g.drawImage(layer, -ax, -ay); g.restore();
  if (sc.rim) drawBoatRim(tx, ty, clamp(bw * 1.05, 0.26 * W, 0.52 * W));
}
// ขอบเรือใสทับด้านหน้าตัวคน (ฉากพายเรือกระจก): แถบโค้งครึ่งวงรีด้านหน้า + เงาแก้วจางๆ + ไฮไลต์ ให้ดูเหมือนนั่งอยู่ในเรือ
function drawBoatRim(cx, cy, rx) {
  const ry = Math.max(30, rx * 0.17);
  g.save(); g.translate(cx, cy - ry * 0.15);
  const fillG = g.createLinearGradient(0, -ry, 0, ry * 2.2); fillG.addColorStop(0, 'rgba(210,238,248,.34)'); fillG.addColorStop(1, 'rgba(170,215,235,.10)');
  g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, Math.PI, false); g.lineTo(-rx * 0.92, ry * 1.9); g.quadraticCurveTo(0, ry * 3.1, rx * 0.92, ry * 1.9); g.closePath();
  g.fillStyle = fillG; g.fill();                                          // เนื้อแก้วใต้ขอบ
  g.lineCap = 'round';
  g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0.04 * Math.PI, 0.96 * Math.PI, false);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 16; g.stroke();   // ขอบหนาโปร่ง
  g.beginPath(); g.ellipse(0, -2, rx * 0.985, ry * 0.97, 0, 0.12 * Math.PI, 0.88 * Math.PI, false);
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3.5; g.stroke();   // ไฮไลต์เส้นบาง
  g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0.04 * Math.PI, 0.96 * Math.PI, false);
  g.strokeStyle = 'rgba(120,190,215,.35)'; g.lineWidth = 3; g.translate(0, 10); g.stroke();
  g.restore();
}

// ---------- วงจรเฟรม ----------
function onResult(result) { applyMask(result); }
function frame() {
  raf = requestAnimationFrame(frame);
  if (view !== 'camera') return;
  if (source === 'camera') {
    if (vid.readyState >= 2 && vid.videoWidth) {
      if (seg && segMode === 'VIDEO') {
        if (vid.currentTime !== lastT) { lastT = vid.currentTime; try { seg.segmentForVideo(vid, performance.now(), onResult); } catch (e) { console.error(e); seg = null; segFail = true; fallbackMask(); } }
      } else if (!maskState.ok) fallbackMask();
      if (maskState.ok) buildPerson(vid, vid.videoWidth, vid.videoHeight);
    }
  } else if (staticReady) buildPerson(staticSrc, staticSrc.width, staticSrc.height);
  compose();
}

// ---------- กล้อง / อัลบั้ม ----------
function status(msg) { const s = $('spotStatus'); s.textContent = msg || ''; s.hidden = !msg; }
function stopCam() { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } if (vid) vid.srcObject = null; }
async function startCam() {
  stopCam();
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false });
  vid.srcObject = stream; await vid.play();
}
async function loadScene() {
  const sc = SPOT_SCENES[sceneIdx];
  await Promise.all(['cute', 'real'].map(async (st) => { const k = `${sc.file}_${st}`; if (!sceneImgs[k]) { try { sceneImgs[k] = await loadImage(`${BASE}scenes/${k}.jpg`); } catch { /* ข้าม */ } } }));
}
function setView(v) {
  view = v;
  root.dataset.view = v;
  for (const id of ['spotSelect', 'spotCamera', 'spotResult']) $(id).hidden = id !== ({ select: 'spotSelect', privacy: 'spotSelect', camera: 'spotCamera', result: 'spotResult' })[v];
  $('spotPrivacy').hidden = v !== 'privacy';
}
async function enterCamera(from) {
  source = from; place.offX = 0; place.offY = 0; place.scale = 1; maskState.bb = null; maskState.ok = false; staticReady = false; lastT = -1;
  setView('camera'); status('กำลังเตรียมกล้องและตัวตัดพื้นหลัง…');
  await loadScene(); syncStyleUi();
  const segP = loadSegmenter();
  if (from === 'camera') {
    try { await startCam(); } catch (e) { console.error(e); status(''); return fallbackToAlbum('ใช้กล้องหน้าไม่ได้ เลือกรูปจากอัลบั้มแทนนะ'); }
    const s = await segP; if (s) await setSegMode('VIDEO'); else status('ตัดพื้นหลังไม่ได้ตอนนี้ ใช้ภาพเต็มแทน');
    if (s) status('');
  } else {
    const s = await segP; status(s ? '' : 'ตัดพื้นหลังไม่ได้ตอนนี้ ใช้ภาพเต็มแทน');
  }
  cancelAnimationFrame(raf); frame();
}
// กล้องใช้ไม่ได้ (ไม่อนุญาต/ไม่มีกล้อง): กลับไปหน้าข้อความ ให้ผู้เล่นแตะ "เลือกรูปจากอัลบั้ม" เอง (iOS เปิดตัวเลือกไฟล์ได้เฉพาะตอนแตะ)
function fallbackToAlbum(msg) { stopCam(); cancelAnimationFrame(raf); setView('privacy'); $('spotNote').textContent = msg; $('spotNote').hidden = false; }
async function pickAlbum(file) {
  try {
    stopCam(); source = 'album'; place.offX = place.offY = 0; place.scale = 1; maskState.bb = null; maskState.ok = false; staticReady = false;
    setView('camera'); status('กำลังตัดพื้นหลัง…'); await loadScene(); syncStyleUi();
    let bmp; try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { bmp = await loadImage(URL.createObjectURL(file)); }
    const sc = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    staticSrc = c;
    const s = await loadSegmenter();
    maskState.vote = 0; maskState.bb = null;
    if (s) { await setSegMode('IMAGE'); s.segment(c, onResult); } else fallbackMask();
    if (!maskState.ok) fallbackMask();
    staticReady = true; status(s ? '' : 'ตัดพื้นหลังไม่ได้ตอนนี้ ใช้ภาพเต็มแทน'); cancelAnimationFrame(raf); frame();
  } catch (e) { console.error(e); status('เปิดรูปไม่สำเร็จ ลองรูปอื่นนะ'); }
}

// ---------- ลาก / ถ่างสองนิ้ว ----------
function bindGestures() {
  const pts = new Map(); let lastDist = 0;
  const toCanvas = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height), k: W / r.width }; };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, toCanvas(e)); lastDist = 0; });
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; const p = toCanvas(e), o = pts.get(e.pointerId);
    if (pts.size === 1) { place.offX = clamp(place.offX + p.x - o.x, -W * 0.8, W * 0.8); place.offY = clamp(place.offY + p.y - o.y, -H * 0.7, H * 0.4); }
    pts.set(e.pointerId, p);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastDist) place.scale = clamp(place.scale * d / lastDist, 0.3, 2.6);
      lastDist = d;
    }
  });
  const up = (e) => { pts.delete(e.pointerId); lastDist = 0; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); place.scale = clamp(place.scale * (e.deltaY < 0 ? 1.06 : 1 / 1.06), 0.3, 2.6); }, { passive: false });   // เมาส์บนคอมพิวเตอร์
}

// ---------- ชัตเตอร์ ----------
let actx = null;
function shutterSound() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime, n = Math.floor(actx.sampleRate * 0.09), buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);                // เสียงคลิกสั้นๆ
    const src = actx.createBufferSource(); src.buffer = buf;
    const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
    const gn = actx.createGain(); gn.gain.value = 0.9; src.connect(f); f.connect(gn); gn.connect(actx.destination); src.start(t0);
    const o = actx.createOscillator(), og = actx.createGain(); o.frequency.setValueAtTime(900, t0); o.frequency.exponentialRampToValueAtTime(260, t0 + 0.07);
    og.gain.setValueAtTime(0.25, t0); og.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09); o.connect(og); og.connect(actx.destination); o.start(t0); o.stop(t0 + 0.1);
  } catch { /* ไม่มีเสียงก็ถ่ายได้ */ }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastBlob = null, lastUrl = '';
async function shoot() {
  if (busy) return; busy = true; $('spotShutter').disabled = true;
  try {
    playbackSession();                                                  // iPhone: ให้เสียงชัตเตอร์ดังแม้เปิดโหมดเงียบ (ต้องเรียกตอนแตะ)
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); await actx.resume(); } catch { /* ข้าม */ }   // ปลดล็อกเสียงด้วยการแตะ
    const cd = $('spotCount'); cd.hidden = false;
    for (const n of [3, 2, 1]) { cd.textContent = n; cd.classList.remove('tick'); void cd.offsetWidth; cd.classList.add('tick'); await sleep(1000); }
    cd.hidden = true;
    compose();                                                          // เฟรมสุดท้ายก่อนถ่าย
    shutterSound();
    const fl = $('spotFlash'); fl.hidden = false; fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
    if (!blob) throw new Error('toBlob');
    lastBlob = blob; if (lastUrl) URL.revokeObjectURL(lastUrl); lastUrl = URL.createObjectURL(blob);
    addPhoto(blob, { scene: SPOT_SCENES[sceneIdx].id, style });          // เก็บในเครื่อง (ไม่รอ)
    $('spotShot').src = lastUrl;
    await sleep(350); fl.hidden = true;
    setView('result'); setTimeout(releaseSession, 800);
  } catch (e) { console.error(e); status('ถ่ายภาพไม่สำเร็จ ลองใหม่นะ'); }
  finally { busy = false; $('spotShutter').disabled = false; $('spotCount').hidden = true; }
}

// ---------- ประกอบหน้า ----------
// การ์ดฉากแบ่งตามหมวด + ป้าย "ปลดล็อกแล้ว" เมื่อผู้เล่นสะสมแสตมป์โซนของฉากนั้นแล้ว (collection.js)
function renderCards() {
  $('spotCards').innerHTML = GROUPS.map(([gid, title]) => `<h3>${title}</h3><div class="spgrid">` + SPOT_SCENES.map((sc, i) => [sc, i]).filter(([sc]) => sc.group === gid).map(([sc, i]) => {
    const open = sc.zones.some((z) => has('stamp', z));
    return `<button class="spcard${open ? ' open' : ''}" data-i="${i}">${open ? '<i>ปลดล็อกแล้ว</i>' : ''}<img alt="" src="${BASE}scenes/${sc.file}_${style}.jpg"><span>${sc.name}</span></button>`;
  }).join('') + '</div>').join('');
}
function syncStyleUi() {
  root.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('on', b.dataset.style === style));
  root.querySelectorAll('[data-pose]').forEach((b) => b.classList.toggle('on', b.dataset.pose === pose));
  root.querySelectorAll('.spcard img').forEach((im, k) => { const c = im.closest('.spcard'); im.src = `${BASE}scenes/${SPOT_SCENES[+c.dataset.i].file}_${style}.jpg`; });
  const nm = $('spotName'); if (nm) nm.textContent = SPOT_SCENES[sceneIdx].name;
}
function leave() {
  cancelAnimationFrame(raf); raf = 0; stopCam(); root.hidden = true; setView('select');
  window.dispatchEvent(new CustomEvent('kyc:selfie', { detail: 'close' }));     // main.js เปิดกล้องหลังของเกมกลับคืน
}

export function initPhotoSpot() {
  root = document.createElement('section'); root.id = 'pagePhotoSpot'; root.className = 'page spot'; root.hidden = true;
  const BACK = (id) => `<button class="round back" id="${id}" aria-label="กลับ"><img src="${BASE}ui/icon_back.png" alt=""></button>`;
  root.innerHTML = `
  <video id="spotVideo" playsinline muted autoplay></video>
  <div id="spotSelect"><h2 class="plank wood"><span>ถ่ายรูปกับฉาก</span></h2>
    <div class="spstyle"><button data-style="cute">น่ารัก</button><button data-style="real">สมจริง</button></div>
    <div class="spcards" id="spotCards"></div>
    <p class="spsub">เลือกฉาก แล้วถ่ายเซลฟี่ ระบบจะตัดตัวคุณไปยืนในฉากให้</p>
    <div class="sptop">${BACK('spotBack')}</div>
    <div id="spotPrivacy" class="sppriv" hidden><div class="spbox"><b>ก่อนเปิดกล้อง</b><p>${PRIVACY}</p><p class="spnote" id="spotNote" hidden></p>
      <button class="plank green" id="spotOpenCam"><span>เปิดกล้อง</span></button><button class="plank orange" id="spotOpenAlbum"><span>เลือกรูปจากอัลบั้ม</span></button><button class="splink" id="spotPrivCancel">ยกเลิก</button></div></div>
  </div>
  <div id="spotCamera" hidden>
    <div class="spstage"><canvas id="spotCanvas" width="${W}" height="${H}"></canvas><div id="spotCount" hidden></div><div id="spotFlash" hidden></div><p id="spotStatus" class="spstatus" hidden></p></div>
    <p class="sphint"><b id="spotName"></b> · ลากเพื่อย้าย · ถ่างสองนิ้วเพื่อย่อขยาย</p>
    <div class="spbar"><button class="round" id="spotToScenes" aria-label="เลือกฉาก"><img src="${BASE}ui/icon_map.png" alt=""></button>
      <button id="spotShutter" aria-label="ถ่ายรูป"></button>
      <button class="round" id="spotAlbum" aria-label="เลือกรูปจากอัลบั้ม"><img src="${BASE}ui/icon_book.png" alt=""></button></div>
    <div class="sprow"><div class="spstyle mini"><button data-style="cute">น่ารัก</button><button data-style="real">สมจริง</button></div>
      <div class="spstyle mini"><button data-pose="stand">ยืน</button><button data-pose="sit">นั่ง</button></div></div>
  </div>
  <div id="spotResult" hidden><img id="spotShot" alt="ภาพที่ถ่าย">
    <div class="spbar res"><button class="plank wood" id="spotRetake"><span>ถ่ายใหม่</span></button><button class="plank orange" id="spotSave"><span>บันทึก</span></button><button class="plank green" id="spotShare"><span>แชร์</span></button></div>
    <button class="splink big" id="spotDeco">แต่งรูปด้วยกรอบและสติกเกอร์ก่อนแชร์</button></div>
  <input type="file" id="spotFile" accept="image/*" hidden>`;
  document.body.append(root);
  vid = $('spotVideo'); cv = $('spotCanvas'); g = cv.getContext('2d'); bindGestures();
  try { style = localStorage.getItem('kyc_style') === 'real' ? 'real' : 'cute'; } catch { style = 'cute'; }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.style) { style = b.dataset.style; syncStyleUi(); return; }
    if (b.dataset.pose) { pose = b.dataset.pose; place.offX = place.offY = 0; place.scale = 1; syncStyleUi(); return; }       // ยืน/นั่ง: รีเซ็ตตำแหน่งให้ตรงค่าเริ่มต้นของท่า
    if (b.classList.contains('spcard')) { sceneIdx = +b.dataset.i; pose = SPOT_SCENES[sceneIdx].pose || 'stand'; place.offX = place.offY = 0; place.scale = 1; syncStyleUi(); setView('privacy'); return; }
    switch (b.id) {
      case 'spotBack': leave(); break;
      case 'spotPrivCancel': $('spotNote').hidden = true; setView('select'); break;
      case 'spotOpenCam': enterCamera('camera'); break;
      case 'spotOpenAlbum': case 'spotAlbum': $('spotFile').click(); break;
      case 'spotToScenes': cancelAnimationFrame(raf); setView('select'); break;
      case 'spotShutter': shoot(); break;
      case 'spotRetake': setView('camera'); cancelAnimationFrame(raf); frame(); break;
      case 'spotSave': if (lastBlob) downloadBlob(lastBlob, `khao-yai-photospot-${Date.now()}.png`); break;
      case 'spotShare': if (lastBlob) shareBlob(lastBlob, `khao-yai-photospot-${Date.now()}.png`, 'Khao Yai Canoe Safari'); break;
      case 'spotDeco': if (lastUrl) openDecorate(lastUrl); break;
      default: break;
    }
  });
  $('spotFile').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) pickAlbum(f); });
  renderCards(); syncStyleUi();
}

// sceneId (ไม่บังคับ) = ข้ามไปฉากนั้นเลย (ใช้จากหน้าจบทริป) ไม่ใส่ = หน้าเลือกฉาก
export function openPhotoSpot(sceneId) {
  if (!root) initPhotoSpot();
  try { style = localStorage.getItem('kyc_style') === 'real' ? 'real' : 'cute'; } catch { /* ข้าม */ }   // เริ่มด้วยสไตล์ที่ผู้เล่นเลือกไว้ในเกม
  renderCards(); $('spotNote').hidden = true; setView('select');
  const k = typeof sceneId === 'string' ? SPOT_SCENES.findIndex((q) => q.id === sceneId) : -1;
  if (k >= 0) { sceneIdx = k; pose = SPOT_SCENES[k].pose || 'stand'; place.offX = place.offY = 0; place.scale = 1; syncStyleUi(); setView('privacy'); }
  else syncStyleUi();
  root.hidden = false;
  window.dispatchEvent(new CustomEvent('kyc:selfie', { detail: 'open' }));        // main.js ปล่อยกล้องหลังชั่วคราว (iPhone เปิดสองกล้องพร้อมกันไม่ได้)
}

// ---------- ชุดเครื่องมือตัดตัวคนสำหรับโชว์อำลา (finaleShow.js) ----------
// ใช้มาสก์/ชั้นตัวคน/ขั้วมาสก์ชุดเดียวกับหน้าถ่ายรูปกับฉาก แต่ไม่มีหน้าจอของตัวเอง: start() เปิดกล้องหน้า → step() ทุกเฟรม → draw() วางตัวคนลง canvas ใดๆ → stop()
//   ใช้โทนสีของฉาก 'finale' ตามสไตล์ที่ส่งเข้ามา · ห้ามใช้พร้อมกับหน้าถ่ายรูปกับฉาก (ใช้ module state ร่วมกัน; โชว์อำลาเปิดตอนหน้านั้นปิดอยู่เสมอ)
export const selfie = (() => {
  let v = null, st = null;
  return {
    get live() { return !!v; },
    async start(styleName) {
      sceneIdx = Math.max(0, SPOT_SCENES.findIndex((q) => q.id === 'finale')); style = styleName === 'real' ? 'real' : 'cute';
      maskState.bb = null; maskState.ok = false; maskState.vote = 0; lastT = -1;
      v = document.createElement('video'); v.playsInline = true; v.muted = true; v.autoplay = true; v.setAttribute('playsinline', '');
      Object.assign(v.style, { position: 'fixed', left: '0', top: '0', width: '2px', height: '2px', opacity: '0.01', pointerEvents: 'none' });
      document.body.append(v);
      const segP = loadSegmenter();
      try {
        st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false });
        v.srcObject = st; await v.play();
      } catch (e) { console.error(e); this.stop(); return false; }
      const s = await segP; if (s) await setSegMode('VIDEO');
      return true;
    },
    step() {                                                  // คืน true เมื่อมีชั้นตัวคนพร้อมวาด
      if (!v || v.readyState < 2 || !v.videoWidth) return false;
      if (seg && segMode === 'VIDEO') {
        if (v.currentTime !== lastT) { lastT = v.currentTime; try { seg.segmentForVideo(v, performance.now(), onResult); } catch (e) { console.error(e); seg = null; segFail = true; fallbackMask(); } }
      } else if (!maskState.ok) fallbackMask();
      if (!maskState.ok) return false;
      buildPerson(v, v.videoWidth, v.videoHeight); return true;
    },
    // วางตัวคนลง g (ขนาด w×h): ฐานตัวที่ base (สัดส่วนความสูง), ขนาด scale (1 = ความสูงเฟรมวิดีโอ ≈ 62% ของภาพ), เลื่อนด้วย offX/offY (px)
    draw(g2, w, h, o = {}) {
      if (!maskState.ok || !pers.tw || !maskState.bb) return false;
      const bb = maskState.bb, S = (0.62 * h / pers.th) * (o.scale ?? 0.6);
      const baseY = bb.maxY > 0.96 ? Math.max(o.base ?? 0.95, 1.02) : (o.base ?? 0.95);
      const tx = w * 0.5 + (o.offX || 0), ty = h * baseY + (o.offY || 0), ax = (bb.minX + bb.maxX) / 2 * pers.tw, ay = bb.maxY * pers.th, bw = (bb.maxX - bb.minX) * pers.tw * S;
      g2.save(); g2.translate(tx, ty); g2.scale(1, 0.16);
      const gr = g2.createRadialGradient(0, 0, 0, 0, 0, Math.max(bw * 0.55, 40)); gr.addColorStop(0, 'rgba(0,0,0,.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g2.fillStyle = gr; g2.beginPath(); g2.arc(0, 0, Math.max(bw * 0.55, 40), 0, Math.PI * 2); g2.fill(); g2.restore();
      g2.save(); g2.translate(tx, ty); g2.scale(-S, S); g2.drawImage(pers.canvas, -ax, -ay); g2.restore();          // กลับซ้ายขวาเหมือนส่องกระจก
      return true;
    },
    stop() { if (st) { st.getTracks().forEach((t) => t.stop()); st = null; } if (v) { v.srcObject = null; v.remove(); v = null; } },
  };
})();
