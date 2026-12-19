// survey.js — "โหมดสำรวจ" (เปิดจากเมนูทดสอบ ?debug=1) ใช้ขณะพายเรือจริง เพื่อเก็บข้อมูลไปตั้งจุดในแอดมิน
//   รอบ 1: บันทึกเส้นทาง GPS ตลอดทาง + กด "มาร์คจุด" ตั้งชื่อจุดตรงที่เรืออยู่
//   รอบ 2: หันกล้องไปที่ตำแหน่งที่อยากให้สัตว์อยู่ → เลือกสัตว์+ระยะ (ใกล้/กลาง/ไกล หรือพิมพ์เมตร) → "มาร์คสัตว์" แปลงเป็นพิกัดสัตว์ให้
// ข้อมูลเก็บในมือถือ (localStorage kyc_survey) ไม่หายถ้าปิดหน้า · คัดลอกเป็น JSON ส่งให้ผู้พัฒนา/ใส่แอดมิน
import { ANIMALS } from './animals.js';

const KEY = 'kyc_survey', MAX_TRACK = 6000;
const R = 6371000, D = Math.PI / 180;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const data = load() || { v: 1, started: Date.now(), track: [], marks: [], animals: [] };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* เต็ม */ } };

// จุดปลายทางเมื่อเดินจากจุดเริ่มไปทิศ bearing (องศาจากทิศเหนือ) ระยะ d เมตร
export function destination(lat, lng, bearing, d) {
  const a = d / R, b = bearing * D, p1 = lat * D, l1 = lng * D;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(a) + Math.cos(p1) * Math.sin(a) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(a) * Math.cos(p1), Math.cos(a) - Math.sin(p1) * Math.sin(p2));
  return { lat: p2 / D, lng: ((l2 / D + 540) % 360) - 180 };
}
const dist = (a, b) => { const x = (b.lng - a.lng) * D * Math.cos((a.lat + b.lat) / 2 * D), y = (b.lat - a.lat) * D; return Math.hypot(x, y) * R; };
const COMPASS = ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'ตะวันออก', 'ตะวันออกเฉียงใต้', 'ใต้', 'ตะวันตกเฉียงใต้', 'ตะวันตก', 'ตะวันตกเฉียงเหนือ'];
const compassName = (deg) => COMPASS[Math.round(deg / 45) % 8];

export function initSurvey({ getAnimalName }) {
  // ---------- ทิศเข็มทิศจริง (iOS: webkitCompassHeading · Android: deviceorientationabsolute) ----------
  const hs = [];          // ค่าล่าสุด เฉลี่ยแบบวงกลม
  const pushHeading = (h) => { if (Number.isFinite(h)) { hs.push(h); if (hs.length > 6) hs.shift(); } };
  window.addEventListener('deviceorientation', (e) => { if (Number.isFinite(e.webkitCompassHeading)) pushHeading(e.webkitCompassHeading); });
  window.addEventListener('deviceorientationabsolute', (e) => {
    if (e.alpha == null || e.beta == null) return;
    // ทิศที่กล้องหลังหันไป (ถือมือถือตั้ง) คำนวณจากมุมของเครื่อง
    const a = e.alpha * D, b = e.beta * D, g = (e.gamma || 0) * D;
    const x = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g), y = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
    pushHeading(((Math.atan2(x, y) / D) + 360) % 360);
  });
  const heading = () => { if (!hs.length) return null; let sx = 0, sy = 0; for (const h of hs) { sx += Math.sin(h * D); sy += Math.cos(h * D); } return ((Math.atan2(sx, sy) / D) + 360) % 360; };

  // ---------- GPS ----------
  let watchId = null, wake = null, recent = [], lastFix = null, lastSaved = 0, recording = !!data.recording;
  const best = () => {                       // ตำแหน่งเฉลี่ยถ่วงน้ำหนักด้วยความแม่น (ค่าล่าสุด 6 ค่า)
    if (!recent.length) return null;
    const w = recent.map((c) => 1 / Math.max(c.acc, 3) ** 2), W = w.reduce((a, b) => a + b, 0);
    return { lat: recent.reduce((a, c, i) => a + c.lat * w[i], 0) / W, lng: recent.reduce((a, c, i) => a + c.lng * w[i], 0) / W, acc: Math.min(...recent.map((c) => c.acc)) };
  };
  function onFix(p) {
    const c = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
    lastFix = c; recent.push(c); if (recent.length > 6) recent.shift();
    if (recording && c.t - lastSaved >= 2000 && c.acc <= 60) {
      lastSaved = c.t; data.track.push([+c.lat.toFixed(6), +c.lng.toFixed(6), Math.round(c.t / 1000), Math.round(c.acc)]);
      if (data.track.length > MAX_TRACK) data.track.shift();
      if (data.track.length % 5 === 0) save();
    }
    refresh();
  }
  function startWatch() {
    if (watchId != null || !navigator.geolocation) return;
    watchId = navigator.geolocation.watchPosition(onFix, () => { status.textContent = 'ไม่ได้รับสิทธิ์ตำแหน่ง'; }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }
  async function setWake(on) {
    try { if (on && navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); else if (wake) { await wake.release(); wake = null; } } catch { /* ไม่รองรับ */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && recording) setWake(true); });

  // ---------- หน้าจอ ----------
  const el = document.createElement('div'); el.id = 'survey'; el.hidden = true;
  el.style.cssText = 'position:fixed;left:6px;right:6px;bottom:6px;z-index:60;background:rgba(255,248,234,.94);color:#3a2614;border:3px solid #5a3a22;border-radius:14px;padding:8px;font:500 .8rem Mitr,sans-serif;max-height:62vh;overflow:auto';
  const names = Object.keys(ANIMALS).filter((id) => ANIMALS[id] && ANIMALS[id].styles);
  el.innerHTML = `
  <style>#survey button{font:600 .78rem Mitr,sans-serif;border:2px solid #5a3a22;border-radius:99px;background:#fff;padding:5px 10px;color:#3a2614} #survey button.go{background:#4e9a4a;color:#fff} #survey button.stop{background:#c0432e;color:#fff} #survey input,#survey select{font:inherit;border:2px solid #5a3a22;border-radius:8px;padding:3px 6px;background:#fff;max-width:100%} #survey .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:5px 0} #survey hr{border:0;border-top:1px dashed #5a3a22;margin:6px 0} #survey canvas{width:100%;height:210px;background:#e9f1dd;border-radius:8px;border:2px solid #5a3a22}</style>
  <div class="row"><b>โหมดสำรวจ</b><span id="svStat" style="flex:1"></span><button id="svMap">แผนที่</button><button id="svClose">ซ่อน</button></div>
  <div class="row"><button id="svRec" class="go">● เริ่มบันทึกเส้นทาง</button><span id="svRecInfo"></span></div>
  <canvas id="svCanvas" hidden></canvas>
  <hr><div><b>รอบ 1: มาร์คจุดที่เรืออยู่</b></div>
  <div class="row"><input id="svName" placeholder="ชื่อจุด เช่น ท่าน้ำกระทิง" style="flex:1"><button id="svMark" class="go">📍 มาร์คจุด</button></div>
  <hr><div><b>รอบ 2: มาร์คตำแหน่งสัตว์</b> <small>(หันกล้องไปตรงที่อยากให้สัตว์อยู่ ที่ระดับตลิ่ง/ผิวน้ำ)</small></div>
  <div class="row"><select id="svAnimal">${names.map((id) => `<option value="${id}">${getAnimalName(id)}</option>`).join('')}</select><span id="svHead"></span></div>
  <div class="row">ระยะ <button data-d="8">ใกล้ 8</button><button data-d="15">กลาง 15</button><button data-d="28">ไกล 28</button><input id="svDist" type="number" min="2" max="150" value="15" style="width:62px"> ม.</div>
  <div class="row"><button id="svAn" class="go">🎯 มาร์คสัตว์ตรงที่เล็ง</button><button id="svUndo">ลบรายการล่าสุด</button></div>
  <hr><div class="row"><button id="svCopy">คัดลอกจุด+สัตว์</button><button id="svCopyAll">คัดลอกทั้งหมด (รวมเส้นทาง)</button><button id="svClear" class="stop">ล้างทั้งหมด</button></div>
  <div id="svList" style="font-size:.74rem;line-height:1.5"></div>`;
  document.body.append(el);
  const $ = (id) => el.querySelector('#' + id);
  const status = $('svStat');
  let showMap = false;

  const marksLabel = (m, i) => `${i + 1}. ${m.name} (±${m.acc} ม.)`;
  function refresh() {
    const b = best();
    status.textContent = b ? `±${Math.round(b.acc)} ม. ${b.acc > 25 ? '— ยังไม่นิ่ง' : '— ใช้ได้'}` : 'กำลังหาตำแหน่ง…';
    const h = heading(); $('svHead').textContent = h == null ? 'ทิศ: ยังไม่ได้ (อนุญาตเซนเซอร์/ขยับมือถือ)' : `ทิศ ${Math.round(h)}° ${compassName(h)}`;
    $('svRecInfo').textContent = recording ? `กำลังบันทึก ${data.track.length} จุด` : (data.track.length ? `หยุดแล้ว (${data.track.length} จุด)` : '');
    $('svList').innerHTML = `จุดที่มาร์ก ${data.marks.length} · สัตว์ ${data.animals.length}<br>` + data.marks.map(marksLabel).join('<br>') + (data.animals.length ? '<br>' + data.animals.map((a, i) => `🎯 ${i + 1}. ${getAnimalName(a.animal)} ทิศ ${a.bearing}° ไกล ${a.dist} ม. (จุด: ${a.mark || '-'})`).join('<br>') : '');
    if (showMap) drawMap(b);
  }
  function drawMap(cur) {
    const cv = $('svCanvas'), ctx = cv.getContext('2d'), W = cv.width = cv.clientWidth * 2, H = cv.height = cv.clientHeight * 2;
    const pts = [...data.track.map((t) => ({ lat: t[0], lng: t[1] })), ...data.marks, ...data.animals.map((a) => ({ lat: a.lat, lng: a.lng })), ...(cur ? [cur] : [])];
    ctx.clearRect(0, 0, W, H); if (!pts.length) return;
    const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length, kx = Math.cos(lat0 * D);
    const xs = pts.map((p) => p.lng * kx), ys = pts.map((p) => p.lat);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), span = Math.max(x1 - x0, y1 - y0, 0.0003), pad = 26;
    const P = (p) => [pad + ((p.lng * kx - x0) / span) * (W - 2 * pad) + ((W - 2 * pad) * (1 - (x1 - x0) / span)) / 2, H - pad - ((p.lat - y0) / span) * (H - 2 * pad) - ((H - 2 * pad) * (1 - (y1 - y0) / span)) / 2];
    ctx.strokeStyle = '#2f7fbf'; ctx.lineWidth = 4; ctx.beginPath();
    data.track.forEach((t, i) => { const [x, y] = P({ lat: t[0], lng: t[1] }); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke();
    ctx.font = 'bold 22px sans-serif';
    for (const a of data.animals) { const m = data.marks.find((q) => q.name === a.mark); const [ax, ay] = P(a); if (a.boat) { const [bx, by] = P(a.boat); ctx.strokeStyle = '#e08a1d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ax, ay); ctx.stroke(); } ctx.fillStyle = '#e08a1d'; ctx.fillRect(ax - 8, ay - 8, 16, 16); ctx.fillStyle = '#7a3d00'; ctx.fillText(getAnimalName(a.animal), ax + 10, ay - 8); void m; }
    data.marks.forEach((m, i) => { const [x, y] = P(m); ctx.fillStyle = '#2f8a55'; ctx.beginPath(); ctx.arc(x, y, 10, 0, 7); ctx.fill(); ctx.fillStyle = '#103'; ctx.fillText(String(i + 1), x + 12, y + 8); });
    if (cur) { const [x, y] = P(cur); ctx.strokeStyle = '#c0432e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.stroke(); }
  }

  const nearestMarkName = (b) => { let n = null, d = 1e9; for (const m of data.marks) { const k = dist(m, b); if (k < d) { d = k; n = m.name; } } return n; };
  $('svRec').addEventListener('click', () => {
    recording = !recording; data.recording = recording; if (recording && !data.track.length) data.started = Date.now(); save();
    $('svRec').textContent = recording ? '■ หยุดบันทึกเส้นทาง' : '● เริ่มบันทึกเส้นทาง'; $('svRec').className = recording ? 'stop' : 'go';
    setWake(recording); startWatch(); refresh();
  });
  $('svMark').addEventListener('click', () => {
    const b = best(); if (!b) return alert('ยังไม่มีตำแหน่ง GPS รอสักครู่');
    const name = $('svName').value.trim() || 'จุด ' + (data.marks.length + 1);
    data.marks.push({ name, lat: +b.lat.toFixed(6), lng: +b.lng.toFixed(6), acc: Math.round(b.acc), t: Math.round(Date.now() / 1000) });
    $('svName').value = ''; save(); refresh();
  });
  el.querySelectorAll('button[data-d]').forEach((btn) => btn.addEventListener('click', () => { $('svDist').value = btn.dataset.d; }));
  $('svAn').addEventListener('click', () => {
    const b = best(), h = heading(); if (!b) return alert('ยังไม่มีตำแหน่ง GPS'); if (h == null) return alert('ยังไม่ได้ทิศเข็มทิศ — ขยับมือถือเป็นเลข 8 แล้วลองอีกครั้ง');
    const d = Math.max(2, Number($('svDist').value) || 15), pos = destination(b.lat, b.lng, h, d);
    data.animals.push({ animal: $('svAnimal').value, mark: nearestMarkName(b), boat: { lat: +b.lat.toFixed(6), lng: +b.lng.toFixed(6), acc: Math.round(b.acc) }, bearing: Math.round(h), dist: d, lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6), t: Math.round(Date.now() / 1000) });
    save(); refresh();
  });
  $('svUndo').addEventListener('click', () => { if (data.animals.length && (!data.marks.length || data.animals[data.animals.length - 1].t >= data.marks[data.marks.length - 1].t)) data.animals.pop(); else data.marks.pop(); save(); refresh(); });
  const copy = async (btn, obj) => { const t = JSON.stringify(obj); try { await navigator.clipboard.writeText(t); btn.textContent = 'คัดลอกแล้ว ✓'; } catch { prompt('คัดลอกข้อความนี้', t); } setTimeout(refresh, 1500); };
  $('svCopy').addEventListener('click', (e) => copy(e.target, { v: 1, marks: data.marks, animals: data.animals }));
  $('svCopyAll').addEventListener('click', (e) => copy(e.target, data));
  $('svClear').addEventListener('click', () => { if (confirm('ล้างข้อมูลสำรวจทั้งหมด (เส้นทาง จุด สัตว์)?')) { data.track = []; data.marks = []; data.animals = []; data.recording = false; recording = false; save(); location.reload(); } });
  $('svMap').addEventListener('click', () => { showMap = !showMap; $('svCanvas').hidden = !showMap; refresh(); });
  $('svClose').addEventListener('click', () => { el.hidden = true; });
  setInterval(() => { if (!el.hidden) refresh(); }, 1000);
  if (recording) { $('svRec').textContent = '■ หยุดบันทึกเส้นทาง'; $('svRec').className = 'stop'; startWatch(); setWake(true); }

  return { open() { el.hidden = false; startWatch(); refresh(); } };
}
