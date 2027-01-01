// trip.js — หน้าสรุปทริป 5 หน้า: แผนที่เส้นทาง (route_map) · การ์ดความปลอดภัย (safety_cards) · สรุปทริป (trip_summary) · โปสการ์ด (postcard) · ใบประกาศ (certificate)
//   แผนที่: ภาพ public/ui/route_map.jpg + หมุด 1–8 วางทับตามเปอร์เซ็นต์ของภาพ (หมุดสว่างเมื่อผู้เล่นถ่ายสัตว์ชนิดนั้นได้จริง จาก guide.js)
//   โปสการ์ด/ใบประกาศ: เติมชื่อผู้เล่น + วันที่ + สถิติด้วย canvas ทับแม่แบบ (postcard.jpg, certificate.jpg) แล้วบันทึกเป็น PNG / แชร์
//   ชื่อผู้เล่นเก็บใน localStorage 'kyc_player'
import { SPECIES, guideData } from './guide.js';
import { listPhotos, latestPhoto } from './photodb.js';
import { shareBlob, canvasToBlob, downloadBlob, loadImage, drawCover, roundRectPath, uiPath } from './share.js';

const $ = (id) => document.getElementById(id);
const NAME_KEY = 'kyc_player';
export const playerName = () => { try { return (localStorage.getItem(NAME_KEY) || '').trim(); } catch { return ''; } };
const setPlayerName = (v) => { try { localStorage.setItem(NAME_KEY, v.trim()); } catch { /* ข้าม */ } };
const statsOf = () => { try { return JSON.parse(localStorage.getItem('kyc_stats')) || { photos: 0, rare: 0, points: 0 }; } catch { return { photos: 0, rare: 0, points: 0 }; } };
const thaiDate = () => new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
const nameOr = () => playerName() || 'นักสำรวจเขาใหญ่';
const found = () => { const d = guideData(); return SPECIES.filter((s) => d[s.id]); };
const favorite = () => { const d = guideData(); let best = null; for (const s of SPECIES) { const r = d[s.id]; if (r && (!best || (r.rare ? 10 : 0) + r.stars > best.score)) best = { sp: s, rec: r, score: (r.rare ? 10 : 0) + r.stars }; } return best; };
const tripStars = () => { const n = found().length; return n >= 7 ? 3 : n >= 4 ? 2 : n >= 1 ? 1 : 0; };   // 1 ดาว: เจอ ≥1 ชนิด · 2 ดาว: ≥4 · 3 ดาว: ≥7 จาก 8

// ---------- แผนที่เส้นทาง ----------
// ตำแหน่งหมุดเป็นพิกเซลบนภาพแผนที่ 768×1376 (หมุดเดิมที่วาดมาในภาพจะถูกหมุดของเกมวางทับ) — หมุด 5 (ตะกอง) ไม่มีในภาพ วางบนขอนไม้กลางทาง
const PINS = [
  { n: 1, id: 'hornbill', x: 433, y: 1000 }, { n: 2, id: 'gaur', x: 523, y: 958 }, { n: 3, id: 'elephant', x: 315, y: 870 }, { n: 4, id: 'tiger', x: 597, y: 760 },
  { n: 5, id: 'takong', x: 455, y: 670 }, { n: 6, id: 'deer', x: 443, y: 533 }, { n: 7, id: 'macaque', x: 175, y: 475 }, { n: 8, id: 'gibbon', x: 343, y: 400 },
];
function renderMap() {
  const d = guideData(), fr = $('mapFrame'); fr.querySelectorAll('.mpin').forEach((p) => p.remove());
  for (const p of PINS) {
    const on = !!d[p.id], el = document.createElement('div');
    el.className = 'mpin' + (on ? ' on' : ' off'); el.style.left = (p.x / 768 * 100) + '%'; el.style.top = (p.y / 1376 * 100) + '%';
    const sp = SPECIES.find((s) => s.id === p.id);
    el.innerHTML = `<div class="c">${on || p.id !== 'gibbon' ? `<img src="${uiPath('sticker_' + p.id + '.png')}" alt="">` : '<em>?</em>'}</div><b>${p.n}</b>${on ? '<u>✓</u>' : ''}`;
    el.title = on ? sp.name : (p.id === 'gibbon' ? 'สัตว์ลับ' : 'ยังไม่เจอ');
    fr.append(el);
  }
  $('mapCount').textContent = `พบแล้ว ${found().length}/${SPECIES.length}`;
}

// ---------- การ์ดความปลอดภัย ----------
const SAFETY = [
  'ใส่เสื้อชูชีพตลอดเวลา', 'ห้ามลุกยืนบนคายัค', 'มือถืออยู่ในซองกันน้ำ คล้องคอไว้', 'ห้ามให้อาหารสัตว์', 'เงียบๆ ไม่รบกวนสัตว์', 'ทิ้งขยะลงตะกร้า',
];
function buildSafety() {
  const g = $('safetyGrid');
  g.innerHTML = SAFETY.map((t, i) => `<figure class="scard"><img src="${uiPath('safety_' + (i + 1) + '.png')}" alt=""><figcaption>${t}</figcaption></figure>`).join('');
}

// ---------- สรุปทริป ----------
function renderSummary() {
  const d = guideData(), st = statsOf(), n = found().length, total = SPECIES.length;
  $('polGrid').innerHTML = SPECIES.map((s) => d[s.id]
    ? `<div class="pol"><img src="${d[s.id].img}" alt=""><span>${s.name}</span></div>`
    : `<div class="pol off"><div>?</div><span>???</span></div>`).join('');
  const k = tripStars();
  $('sumStars').innerHTML = [0, 1, 2].map((i) => `<i class="${i < k ? 'on' : ''}">★</i>`).join('');
  $('sumFill').style.width = (n / total * 100) + '%'; $('sumCount').textContent = `${n}/${total}`;
  fillSpotRow();
  $('sumChips').innerHTML = [['icon_camera', st.photos || 0, 'รูปที่ถ่าย'], ['icon_book', `${n}/${total}`, 'สัตว์ที่พบ'], ['stamp_star', st.rare || 0, 'ภาพหายาก'], ['reward_medal', st.points || 0, 'แต้ม']]
    .map(([ic, v, lb]) => `<div class="chip"><img src="${uiPath(ic + '.png')}" alt=""><b>${v}</b><small>${lb}</small></div>`).join('');
}

// ภาพ "ถ่ายรูปกับฉาก" ล่าสุด (จาก IndexedDB) แสดงเป็นแถบเล็กใต้โพลารอยด์สัตว์ — ไม่มีภาพก็ซ่อนแถบ
let spotUrls = [];
async function fillSpotRow() {
  const row = $('sumSpot'); spotUrls.forEach((u) => URL.revokeObjectURL(u)); spotUrls = [];
  const list = await listPhotos(4);
  row.hidden = !list.length; row.replaceChildren();
  if (!list.length) return;
  const t = document.createElement('b'); t.textContent = 'ภาพถ่ายกับฉาก'; row.append(t);
  for (const p of list) { const u = URL.createObjectURL(p.blob); spotUrls.push(u); const im = new Image(); im.src = u; im.alt = ''; row.append(im); }
}

// ---------- canvas: โปสการ์ด / ใบประกาศ ----------
async function fonts() { try { await Promise.all([document.fonts.load('600 40px Mitr'), document.fonts.load('600 30px "Noto Sans Thai"')]); } catch { /* ใช้ฟอนต์สำรอง */ } }
function fitText(g, text, maxW, size, weight = 600, family = 'Mitr, "Noto Sans Thai", sans-serif') {
  let s = size; g.font = `${weight} ${s}px ${family}`;
  while (g.measureText(text).width > maxW && s > 14) { s -= 2; g.font = `${weight} ${s}px ${family}`; }
  return s;
}
const tpl = {};
const template = (name) => (tpl[name] ||= loadImage(uiPath(name + '.jpg')));

async function drawPostcard(canvas) {
  await fonts(); const t = await template('postcard'); canvas.width = t.naturalWidth; canvas.height = t.naturalHeight;
  const g = canvas.getContext('2d'); g.drawImage(t, 0, 0);
  const fav = favorite(), spot = await latestPhoto();
  if (spot) {                                             // ภาพหน้าโปสการ์ด = ภาพ "ถ่ายรูปกับฉาก" ล่าสุดของผู้เล่น (ตัวคนอยู่ด้านล่างภาพ จึงชิดขอบล่างตอนครอป)
    const url = URL.createObjectURL(spot.blob);
    try {
      const im = await loadImage(url), k = Math.max(544 / im.naturalWidth, 624 / im.naturalHeight), dw = im.naturalWidth * k, dh = im.naturalHeight * k;
      g.save(); roundRectPath(g, 108, 72, 544, 624, 34); g.clip(); g.drawImage(im, 108 + (544 - dw) / 2, 72 + 624 - dh, dw, dh); g.restore();
    } finally { URL.revokeObjectURL(url); }
  } else if (fav) {                                       // ไม่มี → ใช้ภาพสัตว์ที่ดีที่สุดที่ถ่ายได้ (แทนภาพวาดในแม่แบบ)
    const im = await loadImage(fav.rec.img);
    g.save(); roundRectPath(g, 108, 72, 544, 624, 34); g.clip(); drawCover(g, im, 108, 72, 544, 624); g.restore();
  }
  g.fillStyle = '#5a3a22'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const lines = [
    ['สวัสดีจากเขาใหญ่!', 40], [`พายเรือเจอสัตว์ป่า ${found().length} ชนิด`, 34],
    [fav ? `ชอบ${fav.sp.name}ที่สุด` : 'ได้ภาพประทับใจมากมาย', 34], [`จาก ${nameOr()} · ${thaiDate()}`, 30],
  ];
  lines.forEach(([txt, sz], i) => { fitText(g, txt, 440, sz); g.fillText(txt, 775, 378 + i * 70); });
}
async function drawCertificate(canvas) {
  await fonts(); const t = await template('certificate'); canvas.width = t.naturalWidth; canvas.height = t.naturalHeight;
  const g = canvas.getContext('2d'); g.drawImage(t, 0, 0); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const spot = await latestPhoto();                      // รูปหมู่จากโชว์อำลา (scene 'finale') → โพลารอยด์เอียงเล็กน้อยด้านขวาของใบประกาศ
  if (spot && spot.scene === 'finale') {
    const url = URL.createObjectURL(spot.blob);
    try {
      const im = await loadImage(url), pw = 132, ph = 218, ix = 7, iy = 7, k = Math.max((pw - 2 * ix) / im.naturalWidth, (ph - 2 * iy - 16) / im.naturalHeight);
      g.save(); g.translate(952, 388); g.rotate(0.09); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 10; g.shadowOffsetY = 4; g.fillStyle = '#fffaf0'; g.fillRect(-pw / 2, -ph / 2, pw, ph); g.shadowColor = 'transparent';
      g.beginPath(); g.rect(-pw / 2 + ix, -ph / 2 + iy, pw - 2 * ix, ph - 2 * iy - 16); g.clip();
      const dw = im.naturalWidth * k, dh = im.naturalHeight * k; g.drawImage(im, -dw / 2, -ph / 2 + iy + (ph - 2 * iy - 16) - dh, dw, dh); g.restore();
    } finally { URL.revokeObjectURL(url); }
  }
  g.lineJoin = 'round'; fitText(g, 'ใบประกาศนียบัตร', 380, 46); g.lineWidth = 6; g.strokeStyle = '#4a2a10'; g.strokeText('ใบประกาศนียบัตร', 600, 212); g.fillStyle = '#fbe7b5'; g.fillText('ใบประกาศนียบัตร', 600, 212);
  g.fillStyle = '#6b4a2a'; fitText(g, 'ขอมอบให้', 300, 30, 600, '"Noto Sans Thai", sans-serif'); g.fillText('ขอมอบให้', 600, 350);
  g.fillStyle = '#4a2a10'; fitText(g, nameOr(), 540, 64); g.fillText(nameOr(), 600, 418);
  g.fillStyle = '#6b4a2a'; const sub = `นักสำรวจเขาใหญ่ พบสัตว์ป่า ${found().length}/${SPECIES.length} ชนิด`; fitText(g, sub, 500, 30, 600, '"Noto Sans Thai", sans-serif'); g.fillText(sub, 600, 500);
  fitText(g, thaiDate(), 220, 28, 600, '"Noto Sans Thai", sans-serif'); g.fillText(thaiDate(), 772, 650);
}

async function exportCanvas(canvas, name, act) {
  const blob = await canvasToBlob(canvas, 'image/png');
  if (act === 'share') return shareBlob(blob, name, 'Khao Yai Kayak Safari');
  downloadBlob(blob, name); return 'saved';
}

// ---------- ประกอบหน้า ----------
const BACK = `<button class="round back" data-back aria-label="กลับ"><img src="${uiPath('icon_back.png')}" alt=""></button>`;
function page(id, cls, html) { const s = document.createElement('section'); s.id = id; s.className = 'page tripPage ' + cls; s.hidden = true; s.innerHTML = html; document.body.append(s); return s; }
const show = (id) => { document.querySelectorAll('.tripPage').forEach((p) => { p.hidden = p.id !== id; }); };

export function openMap() { renderMap(); show('pageMap'); }
export function closeTrip() { document.querySelectorAll('.tripPage').forEach((p) => { p.hidden = true; }); }

export function initTrip() {
  page('pageMap', 'mapPage', `<div class="mapframe" id="mapFrame"></div>
    <div class="tripbar">${BACK}<button class="plank wood" data-go="pageSafety"><span>ความปลอดภัย</span></button><button class="plank green" data-go="pageSummary"><span>สรุปทริป</span></button><button class="plank orange" data-finale><span>จบทริป</span></button></div>
    <div class="mapcount" id="mapCount"></div>`);
  page('pageSafety', 'safetyPage', `<h2 class="plank wood"><span>ข้อควรรู้ก่อนพาย</span></h2><div class="sgrid" id="safetyGrid"></div><ul class="srules"><li>พายตามสตาฟนำ ไม่แซง และอย่าทิ้งห่างสตาฟปิดท้าย</li><li>อยากถ่ายรูป: <b>หยุดพายก่อน</b> วางไม้พายขวางเรือ แล้วค่อยหยิบมือถือ</li><li>ไม่ถือมือถือระหว่างพาย ใส่ซองคล้องคอไว้เสมอ</li><li>มีอะไรผิดปกติ ยกไม้พายขึ้นเรียกสตาฟ</li></ul>
    <p class="snote">สัตว์ในแอปเป็นของเสมือน ถ้าเจอสัตว์จริงห้ามเข้าใกล้ ห้ามให้อาหาร</p><div class="tripbar">${BACK}</div>`);
  page('pageSummary', 'sumPage', `<div class="sumtop"><img src="${uiPath('fieldguide/sticker_hekzgo.png')}" alt=""><h2 class="ribbon"><span>สรุปทริปของฉัน</span></h2></div>
    <div class="sumpaper"><div class="polgrid" id="polGrid"></div><div class="spotrow" id="sumSpot" hidden></div></div>
    <div class="sumpanel"><div class="sumstars" id="sumStars"></div><div class="sumbar"><i id="sumFill"></i></div><b class="sumcount" id="sumCount"></b><div class="sumchips" id="sumChips"></div></div>
    <div class="tripbar">${BACK}<button class="plank green" data-go="pagePostcard"><span>โปสการ์ด</span></button><button class="plank orange" data-go="pageCert"><span>ใบประกาศ</span></button></div>`);
  const cardPage = (id, cv, ph) => page(id, 'cardPage', `<canvas id="${cv}"></canvas>
    <label class="nameRow">ชื่อของคุณ <input class="pname" maxlength="24" placeholder="${ph}" autocomplete="off"></label>
    <div class="tripbar">${BACK}<button class="plank orange" data-save><span>บันทึกรูป</span></button><button class="plank green" data-share><span>แชร์</span></button></div>`);
  cardPage('pagePostcard', 'postcardCanvas', 'พิมพ์ชื่อเพื่อใส่ในโปสการ์ด'); cardPage('pageCert', 'certCanvas', 'พิมพ์ชื่อเพื่อใส่ในใบประกาศ');
  buildSafety();
  const draw = { pagePostcard: () => drawPostcard($('postcardCanvas')), pageCert: () => drawCertificate($('certCanvas')) };
  const goPage = (to) => {
    if (to === 'pageSummary') renderSummary();
    if (draw[to]) { document.querySelectorAll('#' + to + ' .pname').forEach((i) => { i.value = playerName(); }); draw[to](); }
    show(to);
  };
  window.addEventListener('kyc:trip', (e) => goPage(e.detail));                // หน้าจบทริปขอเปิดสรุปทริป/ใบประกาศ
  const prev = { pageSafety: 'pageMap', pageSummary: 'pageMap', pagePostcard: 'pageSummary', pageCert: 'pageSummary', pageMap: null };
  document.body.addEventListener('click', (e) => {
    const p = e.target.closest('.tripPage'); if (!p) return;
    if (e.target.closest('[data-back]')) { const to = prev[p.id]; if (to) { if (to === 'pageMap') renderMap(); show(to); } else closeTrip(); return; }
    if (e.target.closest('[data-finale]')) { closeTrip(); window.dispatchEvent(new CustomEvent('kyc:finale')); return; }   // เปิดหน้าจบทริป (finale.js)
    const go = e.target.closest('[data-go]');
    if (go) { goPage(go.dataset.go); return; }
    const cv = p.querySelector('canvas');
    if (cv && (e.target.closest('[data-save]') || e.target.closest('[data-share]'))) exportCanvas(cv, `khao-yai-${p.id === 'pageCert' ? 'certificate' : 'postcard'}-${Date.now()}.png`, e.target.closest('[data-share]') ? 'share' : 'save');
  });
  document.body.addEventListener('input', (e) => {
    const i = e.target.closest('.pname'); if (!i) return; setPlayerName(i.value);
    const id = i.closest('.tripPage').id; if (draw[id]) draw[id]();
  });
}
