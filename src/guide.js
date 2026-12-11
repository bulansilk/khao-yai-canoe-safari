// guide.js — สมุดภาคสนาม (สมุดสัตว์ป่า) ประกอบหน้าจากชิ้นส่วนใน public/ui/fieldguide/ ตามตำแหน่ง src/fieldguide-layout.json (สัดส่วน 0–1 ของพื้นหลัง 768×1376)
//   วิธีวางเหมือน assets/ui/fieldguide/demo.html: กรอบ aspect-ratio 768/1376 + พื้นหลัง, ทุกชิ้น position:absolute left/top/width/height = x/y/w/h × 100%
//   การ์ด 9 ช่องตาม layout._slots : ปลดล็อก = card_<สัตว์>.png · ล็อก = card_locked.png (ชะนีสัตว์ลับ = card_locked_gibbon.png) · ช่อง bonus ล็อกเสมอ ไม่นับในความคืบหน้า
//   "ปลดล็อก" = ผู้เล่นถ่ายรูปสัตว์ชนิดนั้นได้จริง (main.js: subjectsInView → recordShot) เก็บใน localStorage 'kyc_guide' ({ [id]: { img, stars, rare, count, time } })
//   แตะการ์ด = เปิดหน้าดูภาพที่ผู้เล่นถ่ายได้ดีที่สุด + ดาว 1–3 + ความรู้ 1 ประโยค + แชร์ (ใช้ decorate ถ้ามี)
import { uiUrl } from './collection.js';
import { openDecorate } from './decorate.js';
import { hasSeen } from './progress.js';
import LAYOUT from './fieldguide-layout.json';

export const PHOTO_W = 640, PHOTO_H = 548;            // ภาพที่เก็บ (สัดส่วนช่องรูปของกรอบ card_normal/gold ในหน้าดูภาพ)
export const SPECIES = [
  { id: 'elephant', name: 'ช้างป่า', cat: 'big', fact: 'ช้างป่าใช้งวงได้เหมือนมือ และกินอาหารได้มากกว่า 100 กิโลกรัมต่อวัน' },
  { id: 'gaur', name: 'กระทิง', cat: 'big', fact: 'กระทิงเป็นวัวป่าที่ตัวใหญ่ที่สุดในโลก ตัวผู้หนักได้ราว 1 ตัน' },
  { id: 'tiger', name: 'เสือโคร่ง', cat: 'big', fact: 'ลายของเสือโคร่งไม่ซ้ำกันเลยสักตัว เหมือนลายนิ้วมือของคนเรา' },
  { id: 'hornbill', name: 'นกกก', cat: 'bird', fact: 'นกกกกินผลไม้แล้วกระจายเมล็ดไปทั่วป่า จึงเป็นนักปลูกป่าตัวจริงของเขาใหญ่' },
  { id: 'deer', name: 'กวางม้า', cat: 'big', fact: 'กวางม้าเป็นกวางที่ตัวใหญ่ที่สุดในเมืองไทย ตัวผู้ผลัดเขาใหม่ทุกปี' },
  { id: 'macaque', name: 'ลิงกัง', cat: 'monkey', fact: 'ลิงกังช่วยกันหาเหาให้เพื่อนในฝูง เป็นวิธีบอกว่าเรารักกัน' },
  { id: 'takong', name: 'ตะกอง', cat: 'reptile', fact: 'ตะกองชอบนอนผึ่งแดดบนขอนไม้ริมน้ำ และกระโดดลงน้ำทันทีเมื่อตกใจ' },
  { id: 'gibbon', name: 'ชะนี', cat: 'monkey', fact: 'ชะนีไม่มีหาง โหนกิ่งไม้ด้วยแขนที่ยาวมาก และร้องเพลงเสียงใสทักทายกันตอนเช้า' },
];
const KEY = 'kyc_guide', SEEN = 'kyc_guide_seen';
const $ = (id) => document.getElementById(id);
const FG = (name) => import.meta.env.BASE_URL + 'ui/fieldguide/' + name;

// layout.json ช่อง 8 และ 9 (_slot_pos[7], [8]) ซ้อนกันที่คอลัมน์ขวาทั้งคู่ — ใช้ตำแหน่งตาม demo.html (ชะนี = คอลัมน์กลางแถวล่าง, bonus = คอลัมน์ขวา)
const SLOT_POS = LAYOUT._slot_pos.map((p) => ({ ...p }));
SLOT_POS[7] = { x: 0.3893229166666667, y: 0.6075581395348837, w: 0.22005208333333334, h: 0.14534883720930233 };
SLOT_POS[8] = { x: 0.62890625, y: 0.6075581395348837, w: 0.21744791666666666, h: 0.14607558139534885 };

// ---------- ที่เก็บ ----------
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; } };   // เต็ม/โหมดส่วนตัว → ข้าม ไม่ให้เกมพัง
const seenSet = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN)) || []); } catch { return new Set(); } };
export const guideData = load;                    // ข้อมูลสัตว์ที่ผู้เล่นถ่ายได้จริง (trip.js ใช้ทำแผนที่/สรุปทริป)
export const foundCount = () => SPECIES.filter((s) => load()[s.id]).length;
export function clearGuide() { save({}); try { localStorage.removeItem(SEEN); } catch { /* ข้าม */ } }

// img = dataURL jpeg ขนาด PHOTO_W×PHOTO_H · ภาพหายาก (rare) ชนะภาพธรรมดาเสมอ ถ้าเท่ากันเก็บภาพใหม่ — คืน true ถ้าเจอสัตว์ชนิดนี้ครั้งแรก
export function recordShot(id, img, stars, rare) {
  const d = load(), old = d[id], score = (rare ? 10 : 0) + stars;
  const first = !old;
  const oldScore = old ? (old.rare ? 10 : 0) + old.stars : -1;
  const better = score >= oldScore;
  d[id] = { img: better ? img : old.img, stars: better ? stars : old.stars, rare: better ? !!rare : old.rare, count: (old ? old.count : 0) + 1, time: Date.now(), first: old ? (old.first || old.time) : Date.now() };   // first = ครั้งแรกที่พบ (โชว์อำลาเรียงสัตว์ตามลำดับนี้)
  save(d);
  return first;
}

// ---------- ประกอบหน้า (ตามวิธีใน demo.html) ----------
const pct = (b, el) => Object.assign(el.style, { left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' });
let slots = [];                                   // [{ id, sp, btn, img, name }]

function build() {
  const frame = $('guideFrame');
  pct(LAYOUT.progress_branch, $('guideBranch'));
  const g = LAYOUT.progress_groove;               // ร่องกิ่งไม้ เป็นสัดส่วนของกล่องกิ่ง (ไม่ใช่ของพื้นหลัง)
  Object.assign($('guideFill').style, { left: g.x * 100 + '%', top: g.y * 100 + '%', height: g.h * 100 + '%' });
  const b = LAYOUT.progress_branch;
  Object.assign($('guideCount').style, { left: (b.x + b.w - 0.005) * 100 + '%', top: (b.y + b.h * 0.78) * 100 + '%' });
  pct(LAYOUT.sticker, $('guideSticker')); pct(LAYOUT.btn_back, $('guideBack'));
  slots = LAYOUT._slots.map((id, i) => {
    const btn = document.createElement('button'); btn.className = 'gabs gslot'; btn.dataset.id = id; pct(SLOT_POS[i], btn);
    const img = new Image(); img.draggable = false; const name = document.createElement('span'); name.className = 'gname';
    btn.append(img, name); frame.append(btn);
    return { id, sp: SPECIES.find((s) => s.id === id), btn, img, name };
  });
}

function render() {
  const d = load(), seen = seenSet();
  for (const s of slots) {
    const on = !!(s.sp && (d[s.id] || hasSeen(s.id)));            // ปลดล็อกการ์ดเมื่อถ่ายรูปได้ หรือแตะทักทายตัวสัตว์ (ค้นพบ) แล้ว
    s.img.src = on ? FG(`card_${s.id}.png`) : FG(s.id === 'gibbon' ? 'card_locked_gibbon.png' : 'card_locked.png');
    s.name.textContent = on ? s.sp.name : '???';
    s.btn.classList.toggle('new', on && !seen.has(s.id));     // ปลดล็อกใหม่ครั้งแรกที่เปิดสมุด = เด้ง
    s.btn.setAttribute('aria-label', on ? s.sp.name : 'ยังไม่เจอ');
  }
  const n = SPECIES.filter((x) => d[x.id] || hasSeen(x.id)).length, total = SPECIES.length;
  $('guideFill').style.width = (LAYOUT.progress_groove.w * 100 * n / total) + '%';
  $('guideCount').textContent = `${n}/${total}`;
  try { localStorage.setItem(SEEN, JSON.stringify(SPECIES.filter((x) => d[x.id]).map((x) => x.id))); } catch { /* ข้าม */ }
}

// ---------- ภาพใหญ่ + ความรู้ + แชร์ ----------
const star = (n) => '★★★'.slice(0, n) + '<s>' + '★★★'.slice(0, 3 - n) + '</s>';
const share = (sp, rec) => openDecorate(rec.img);   // แตะแชร์ → หน้าเลือกกรอบ/สติกเกอร์ก่อน แล้วค่อยแชร์/บันทึก

function openDetail(id) {
  const sp = SPECIES.find((s) => s.id === id); if (!sp) return;          // ช่อง bonus ยังไม่มีสัตว์ — ไม่ทำอะไร
  const rec = load()[id], box = $('guideDetail');
  const seen = hasSeen(id); box.dataset.id = id;
  const kind = !rec ? 'locked' : rec.rare ? 'gold' : 'normal';
  box.querySelector('.gcard').className = 'gcard big ' + kind;
  box.querySelector('.gcard').innerHTML = rec
    ? `<img class="gphoto" src="${rec.img}" alt=""><span class="gstars">${star(rec.stars)}</span>`
    : `<img class="gsil" src="${uiUrl('animals/' + sp.id + '_sil')}" alt="">`;
  box.querySelector('h3').textContent = rec ? sp.name + (rec.rare ? ' · ภาพหายาก' : '') : seen ? sp.name + ' · เจอแล้ว' : (id === 'gibbon' ? 'สัตว์ลับ ยังไม่เจอ' : 'ยังไม่เจอตัวนี้');
  box.querySelector('p').textContent = rec ? sp.fact : seen ? sp.fact + ' (ยังไม่มีรูป — ถ่ายรูปตัวนี้เพื่อใส่ในการ์ด)' : 'ลองตามหาตามจุดต่างๆ ระหว่างพายเรือ แล้วยกกล้องถ่ายรูปนะ';
  box.querySelector('[data-power]').hidden = !seen;
  const sh = box.querySelector('[data-share]'); sh.hidden = !rec;
  sh.onclick = () => share(sp, rec);
  box.hidden = false;
}

export function openGuide() { render(); $('pageGuide').hidden = false; }

export function initGuide() {
  build();
  $('guideFrame').addEventListener('click', (e) => { const b = e.target.closest('.gslot'); if (b) openDetail(b.dataset.id); });
  $('guideDetail').addEventListener('click', (e) => { if (e.target.id === 'guideDetail' || e.target.closest('[data-dclose]')) $('guideDetail').hidden = true; });
}

// ใช้ทดสอบ (ปุ่มใน debug): ใส่ภาพตัวอย่างให้สัตว์ทุกชนิดยกเว้นตัวสุดท้าย (ชะนี) — ชนิดที่ 5 เป็นภาพหายาก (ให้เห็นการ์ดล็อกชะนี)
export async function seedDemo() {
  const c = document.createElement('canvas'); c.width = PHOTO_W; c.height = PHOTO_H; const g = c.getContext('2d');
  const d = {};
  for (const [i, sp] of SPECIES.entries()) {
    if (i === SPECIES.length - 1) continue;
    const im = new Image(); im.src = uiUrl('animals/' + sp.id + '_sil'); await im.decode().catch(() => {});
    const grad = g.createLinearGradient(0, 0, 0, PHOTO_H); grad.addColorStop(0, '#9ccf9a'); grad.addColorStop(1, '#4f8a5a');
    g.fillStyle = grad; g.fillRect(0, 0, PHOTO_W, PHOTO_H);
    g.globalAlpha = 0.85; if (im.naturalWidth) g.drawImage(im, 120, 40, 400, 400); g.globalAlpha = 1;
    d[sp.id] = { img: c.toDataURL('image/jpeg', 0.7), stars: 1 + (i % 3), rare: i === 4, count: 1, time: Date.now() };
  }
  save(d);
}
