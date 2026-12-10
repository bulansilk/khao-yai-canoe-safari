// guide.js — สมุดภาคสนาม (สมุดสัตว์ป่า): การ์ดสัตว์ 7 ชนิด · ปกติ = ภาพที่ผู้เล่นถ่ายได้ · ทอง = ภาพหายาก · ล็อก = ยังไม่เจอ (เงาสัตว์)
// ข้อมูลเก็บใน localStorage 'kyc_guide' ({ [id]: { img, stars, rare, count, time } }) — เก็บภาพที่ดีที่สุดของสัตว์แต่ละชนิด
// ตัดสินใจ "ถ่ายได้สัตว์ตัวไหน/กี่ดาว" ที่ main.js (subjectsInView + shotStars) แล้วเรียก recordShot ตอนกดชัตเตอร์
// กรอบการ์ด/ป้ายชื่อ = public/ui/card_*.png (tools/slice-ui.py) · เงา = public/ui/animals/*_sil.png (tools/render-animals.mjs)
import { uiUrl } from './collection.js';

export const PHOTO_W = 640, PHOTO_H = 548;            // สัดส่วนช่องภาพของกรอบการ์ด (75.1% × 50.2% ของกรอบ = 1.17 : 1)
export const SPECIES = [
  { id: 'hornbill', name: 'นกกก', cat: 'bird', fact: 'นกกกกินผลไม้แล้วกระจายเมล็ดไปทั่วป่า จึงเป็นนักปลูกป่าตัวจริงของเขาใหญ่' },
  { id: 'elephant', name: 'ช้างป่า', cat: 'big', fact: 'ช้างป่าใช้งวงได้เหมือนมือ และกินอาหารได้มากกว่า 100 กิโลกรัมต่อวัน' },
  { id: 'gaur', name: 'กระทิง', cat: 'big', fact: 'กระทิงเป็นวัวป่าที่ตัวใหญ่ที่สุดในโลก ตัวผู้หนักได้ราว 1 ตัน' },
  { id: 'deer', name: 'กวางม้า', cat: 'big', fact: 'กวางม้าเป็นกวางที่ตัวใหญ่ที่สุดในเมืองไทย ตัวผู้ผลัดเขาใหม่ทุกปี' },
  { id: 'tiger', name: 'เสือโคร่ง', cat: 'big', fact: 'ลายของเสือโคร่งไม่ซ้ำกันเลยสักตัว เหมือนลายนิ้วมือของคนเรา' },
  { id: 'macaque', name: 'ลิงกัง', cat: 'monkey', fact: 'ลิงกังช่วยกันหาเหาให้เพื่อนในฝูง เป็นวิธีบอกว่าเรารักกัน' },
  { id: 'takong', name: 'ตะกอง', cat: 'reptile', fact: 'ตะกองชอบนอนผึ่งแดดบนขอนไม้ริมน้ำ และกระโดดลงน้ำทันทีเมื่อตกใจ' },
];
const FILTERS = [['all', 'ทั้งหมด'], ['bird', 'นก'], ['big', 'สัตว์ใหญ่'], ['monkey', 'ลิง'], ['reptile', 'สัตว์เลื้อยคลาน']];
const KEY = 'kyc_guide';
const $ = (id) => document.getElementById(id);
let filter = 'all';

// ---------- ที่เก็บ ----------
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; } };   // เต็ม/โหมดส่วนตัว → ข้าม ไม่ให้เกมพัง
export const foundCount = () => Object.keys(load()).length;
export function clearGuide() { save({}); }

// img = dataURL jpeg ขนาด PHOTO_W×PHOTO_H · ภาพหายาก (rare) ชนะภาพธรรมดาเสมอ ถ้าเท่ากันเก็บภาพใหม่ — คืน true ถ้าเจอสัตว์ชนิดนี้ครั้งแรก
export function recordShot(id, img, stars, rare) {
  const d = load(), old = d[id], score = (rare ? 10 : 0) + stars;
  const first = !old;
  const oldScore = old ? (old.rare ? 10 : 0) + old.stars : -1;
  const better = score >= oldScore;
  d[id] = { img: better ? img : old.img, stars: better ? stars : old.stars, rare: better ? !!rare : old.rare, count: (old ? old.count : 0) + 1, time: Date.now() };
  save(d);
  return first;
}

// ---------- วาดหน้า ----------
const star = (n) => '★★★'.slice(0, n) + '<s>' + '★★★'.slice(0, 3 - n) + '</s>';

function card(sp, rec) {
  const cell = document.createElement('div'); cell.className = 'gcell';
  const kind = !rec ? 'locked' : rec.rare ? 'gold' : 'normal';
  const b = document.createElement('button'); b.className = 'gcard ' + kind; b.dataset.id = sp.id;
  b.setAttribute('aria-label', rec ? sp.name : 'ยังไม่เจอ');
  b.innerHTML = rec
    ? `<img class="gphoto" src="${rec.img}" alt="" draggable="false"><span class="gstars">${star(rec.stars)}</span>`
    : `<img class="gsil" src="${uiUrl('animals/' + sp.id + '_sil')}" alt="" draggable="false">`;
  const n = document.createElement('div'); n.className = 'gname'; n.innerHTML = `<span>${rec ? sp.name : '???'}</span>`;
  cell.append(b, n);
  return cell;
}

function render() {
  const d = load(), grid = $('guideGrid'); grid.replaceChildren();
  for (const sp of SPECIES) if (filter === 'all' || sp.cat === filter) grid.append(card(sp, d[sp.id]));
  const n = SPECIES.filter((s) => d[s.id]).length;
  $('guideCount').textContent = `${n}/${SPECIES.length}`;
  $('guideFill').style.width = (n / SPECIES.length * 100).toFixed(1) + '%';
  document.querySelectorAll('#guideLeaves button').forEach((b) => b.classList.toggle('on', b.dataset.f === filter));
  if (!grid.children.length) { const p = document.createElement('p'); p.className = 'gempty'; p.textContent = 'ยังไม่มีสัตว์หมวดนี้'; grid.append(p); }
}

// ---------- ภาพใหญ่ + ความรู้ + แชร์ ----------
async function share(sp, rec) {
  const blob = await (await fetch(rec.img)).blob();
  const file = new File([blob], `khao-yai-${sp.id}-${Date.now()}.jpg`, { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: `${sp.name} — Khao Yai Canoe Safari`, text: sp.fact }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function openDetail(id) {
  const sp = SPECIES.find((s) => s.id === id), rec = load()[id], box = $('guideDetail');
  const kind = !rec ? 'locked' : rec.rare ? 'gold' : 'normal';
  box.querySelector('.gcard').className = 'gcard big ' + kind;
  box.querySelector('.gcard').innerHTML = rec
    ? `<img class="gphoto" src="${rec.img}" alt=""><span class="gstars">${star(rec.stars)}</span>`
    : `<img class="gsil" src="${uiUrl('animals/' + sp.id + '_sil')}" alt="">`;
  box.querySelector('h3').textContent = rec ? sp.name + (rec.rare ? ' · ภาพหายาก' : '') : 'ยังไม่เจอตัวนี้';
  box.querySelector('p').textContent = rec ? sp.fact : 'ลองตามหาตามจุดต่างๆ ระหว่างพายเรือ แล้วยกกล้องถ่ายรูปนะ';
  const sh = box.querySelector('[data-share]'); sh.hidden = !rec;
  sh.onclick = () => share(sp, rec);
  box.hidden = false;
}

export function openGuide() { render(); $('pageGuide').hidden = false; }

export function initGuide() {
  $('guideLeaves').innerHTML = FILTERS.map(([f, t]) => `<button data-f="${f}"><span>${t}</span></button>`).join('');
  $('guideLeaves').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { filter = b.dataset.f; render(); } });
  $('guideGrid').addEventListener('click', (e) => { const b = e.target.closest('.gcard'); if (b) openDetail(b.dataset.id); });
  $('guideDetail').addEventListener('click', (e) => { if (e.target.id === 'guideDetail' || e.target.closest('[data-dclose]')) $('guideDetail').hidden = true; });
}

// ใช้ทดสอบ (ปุ่มใน debug): ใส่ภาพตัวอย่างให้สัตว์ทุกชนิด — ชนิดที่ 5 เป็นภาพหายาก, ชนิดที่ 7 ไม่ใส่ (ให้เห็นการ์ดล็อก)
export async function seedDemo() {
  const c = document.createElement('canvas'); c.width = PHOTO_W; c.height = PHOTO_H; const g = c.getContext('2d');
  const d = {};
  for (const [i, sp] of SPECIES.entries()) {
    if (i === 6) continue;
    const im = new Image(); im.src = uiUrl('animals/' + sp.id + '_sil'); await im.decode();
    const grad = g.createLinearGradient(0, 0, 0, PHOTO_H); grad.addColorStop(0, '#9ccf9a'); grad.addColorStop(1, '#4f8a5a');
    g.fillStyle = grad; g.fillRect(0, 0, PHOTO_W, PHOTO_H);
    g.globalAlpha = 0.85; g.drawImage(im, 120, 40, 400, 400); g.globalAlpha = 1;
    d[sp.id] = { img: c.toDataURL('image/jpeg', 0.7), stars: 1 + (i % 3), rare: i === 4, count: 1, time: Date.now() };
  }
  save(d);
}
