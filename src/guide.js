// guide.js — สมุดภาคสนาม (สมุดสัตว์ป่า) ประกอบหน้าจากชิ้นส่วนใน public/ui/fieldguide/ ตามตำแหน่ง src/fieldguide-layout.json (สัดส่วน 0–1 ของพื้นหลัง 768×1376)
//   วิธีวางเหมือน assets/ui/fieldguide/demo.html: กรอบ aspect-ratio 768/1376 + พื้นหลัง, ทุกชิ้น position:absolute left/top/width/height = x/y/w/h × 100%
//   การ์ด 9 ช่องตาม layout._slots : ปลดล็อก = card_<สัตว์>.png · ล็อก = card_locked.png (ชะนีสัตว์ลับ = card_locked_gibbon.png) · ช่อง bonus ล็อกเสมอ ไม่นับในความคืบหน้า
//   "ปลดล็อก" = ผู้เล่นถ่ายรูปสัตว์ชนิดนั้นได้จริง (main.js: subjectsInView → recordShot) เก็บใน localStorage 'kyc_guide' ({ [id]: { img, stars, rare, count, time } })
//   แตะการ์ด = เปิดหน้าดูภาพที่ผู้เล่นถ่ายได้ดีที่สุด + ดาว 1–3 + ความรู้ 1 ประโยค + แชร์ (ใช้ decorate ถ้ามี)
import { uiUrl } from './collection.js';
import { openDecorate } from './decorate.js';
import { hasSeen, SPECIES_IDS, SECRET_IDS } from './progress.js';
import { BUILTIN_SPECIES } from './speciesData.js';
import { CARDS } from './cards.js';
import { ANIMALS } from './animals.js';
import LAYOUT from './fieldguide-layout.json';

export const PHOTO_W = 640, PHOTO_H = 548;            // ภาพที่เก็บ (สัดส่วนช่องรูปของกรอบ card_normal/gold ในหน้าดูภาพ)
export const SPECIES = BUILTIN_SPECIES.map((s) => ({ ...s }));          // สัตว์ที่มากับเกม 8 ชนิด + สัตว์ที่เพิ่มผ่านแอดมิน (ต่อท้าย ดู registerDynamic)

// guide.art = รูปสัตว์ตัดพื้นหลัง (PNG พื้นใส) ใช้บนการ์ดพลังและช่องสมุด
// สัตว์ใหม่/ข้อความที่แอดมินตั้ง: อ่านจาก ANIMALS[id].guide ที่ config ทับมาแล้ว (config.js โหลดก่อนไฟล์นี้เสมอ)
//   guide = { enabled, cat, secret, fact, art, sil, card: { power, speed, brain, rarity, special, text } }
//   • สัตว์ใหม่ (ไม่มีในโค้ด) ที่ enabled → ต่อท้ายสมุด (หน้า 2+ เมื่อเกิน 9 ช่อง) · art = รูปการ์ดที่ปลดล็อก · sil = เงาในหน้าดูการ์ด (ไม่มี = ใช้ไอคอนรอยเท้า)
//   • สัตว์ที่มากับเกม: แก้ได้เฉพาะข้อความความรู้ (fact) และค่าการ์ดพลัง
function registerDynamic() {
  for (const [id, a] of Object.entries(ANIMALS)) {
    const g = a && a.guide; if (!g) continue;
    const have = SPECIES.find((s) => s.id === id);
    if (have) {
      if (g.fact) have.fact = g.fact; if (g.card) CARDS[id] = { ...(CARDS[id] || {}), ...g.card };
      if (g.en != null) have.en = g.en; if (g.habitat) have.habitat = g.habitat; if (g.no) have.no = g.no;
      if (g.secret != null) { have.secret = !!g.secret; const i = SECRET_IDS.indexOf(id); if (g.secret && i < 0) SECRET_IDS.push(id); if (!g.secret && i >= 0) SECRET_IDS.splice(i, 1); }
      continue;
    }
    if (!g.enabled) continue;
    SPECIES.push({ id, name: a.name || id, cat: g.cat || 'big', fact: g.fact || '', dyn: true, art: g.art || '', sil: g.sil || '', no: g.no || SPECIES.length + 1, en: g.en || '', habitat: g.habitat || 'forest', secret: !!g.secret });
    if (!SPECIES_IDS.includes(id)) SPECIES_IDS.push(id);
    if (g.secret && !SECRET_IDS.includes(id)) SECRET_IDS.push(id);
    CARDS[id] = { power: 3, speed: 3, brain: 3, rarity: 3, special: '', text: '', ...(g.card || {}) };
  }
}
registerDynamic();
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
  slots = SLOT_POS.map((pos) => {
    const btn = document.createElement('button'); btn.className = 'gabs gslot'; pct(pos, btn);
    const img = new Image(); img.draggable = false; const thumb = new Image(); thumb.className = 'gthumb'; thumb.hidden = true;
    const emo = document.createElement('span'); emo.className = 'gemo'; emo.hidden = true;
    const name = document.createElement('span'); name.className = 'gname';
    btn.append(img, thumb, emo, name); frame.append(btn);
    return { btn, img, thumb, emo, name, id: 'bonus', sp: null };
  });
  // ปุ่มพลิกหน้า (แสดงเมื่อมีสัตว์เกิน 9 ตัว)
  const mk = (id, txt, left) => { const x = document.createElement('button'); x.id = id; x.className = 'gabs gpg'; x.textContent = txt; x.style.left = left; x.hidden = true; frame.append(x); return x; };
  mk('guidePrev', '‹', '27%'); const lab = document.createElement('span'); lab.id = 'guidePageLab'; lab.className = 'gabs'; lab.hidden = true; frame.append(lab); mk('guideNext', '›', '65%');
}

const PER_PAGE = 9; let page = 0;
const pageCount = () => Math.max(1, Math.ceil(SPECIES.length / PER_PAGE));
function render() {
  const d = load(), seen = seenSet();
  page = Math.max(0, Math.min(page, pageCount() - 1));
  slots.forEach((s, i) => {
    const sp = SPECIES[page * PER_PAGE + i] || null; s.sp = sp; s.id = sp ? sp.id : 'bonus'; s.btn.dataset.id = s.id;
    const on = !!(sp && (d[sp.id] || hasSeen(sp.id)));            // ปลดล็อกการ์ดเมื่อถ่ายรูปได้ หรือแตะทักทายตัวสัตว์ (ค้นพบ) แล้ว
    s.thumb.hidden = true; s.emo.hidden = true;
    if (on && sp.dyn) {                                            // สัตว์ใหม่: ใช้รูปการ์ดที่อัปโหลด ถ้าไม่มี = กรอบกลาง + ภาพที่ถ่ายได้ (หรือรอยเท้า)
      s.img.src = uiUrl('card_normal'); const rec = d[sp.id];       // กรอบกลาง + รูปที่ผู้เล่นถ่าย → ไม่มีรูป = รูปสัตว์ตัดพื้น (art) → ไม่มี = รอยเท้า
      if (rec) { s.thumb.src = rec.img; s.thumb.classList.remove('contain'); s.thumb.hidden = false; }
      else if (sp.art) { s.thumb.src = sp.art; s.thumb.classList.add('contain'); s.thumb.hidden = false; }
      else { s.emo.textContent = '🐾'; s.emo.hidden = false; }
    } else s.img.src = on ? FG(`card_${sp.id}.png`) : FG(sp && sp.id === 'gibbon' ? 'card_locked_gibbon.png' : 'card_locked.png');
    s.name.textContent = on ? sp.name : '???';
    s.btn.classList.toggle('new', on && !seen.has(s.id));         // ปลดล็อกใหม่ครั้งแรกที่เปิดสมุด = เด้ง
    s.btn.setAttribute('aria-label', on ? sp.name : 'ยังไม่เจอ');
  });
  const n = SPECIES.filter((x) => d[x.id] || hasSeen(x.id)).length, total = SPECIES.length;
  $('guideFill').style.width = (LAYOUT.progress_groove.w * 100 * n / total) + '%';
  $('guideCount').textContent = `${n}/${total}`;
  const pc = pageCount(); for (const id of ['guidePrev', 'guideNext', 'guidePageLab']) $(id).hidden = pc < 2;
  $('guidePageLab').textContent = `หน้า ${page + 1}/${pc}`; $('guidePrev').disabled = page === 0; $('guideNext').disabled = page >= pc - 1;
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
    : sp.dyn ? (sp.sil ? `<img class="gsil" src="${sp.sil}" alt="">` : '<span class="gemo big">🐾</span>') : `<img class="gsil" src="${uiUrl('animals/' + sp.id + '_sil')}" alt="">`;
  box.querySelector('h3').textContent = rec ? sp.name + (rec.rare ? ' · ภาพหายาก' : '') : seen ? sp.name + ' · เจอแล้ว' : (SECRET_IDS.includes(id) ? 'สัตว์ลับ ยังไม่เจอ' : 'ยังไม่เจอตัวนี้');
  box.querySelector('p').textContent = rec ? sp.fact : seen ? sp.fact + ' (ยังไม่มีรูป — ถ่ายรูปตัวนี้เพื่อใส่ในการ์ด)' : 'ลองตามหาตามจุดต่างๆ ระหว่างพายเรือ แล้วยกกล้องถ่ายรูปนะ';
  box.querySelector('[data-power]').hidden = !seen;
  const sh = box.querySelector('[data-share]'); sh.hidden = !rec;
  sh.onclick = () => share(sp, rec);
  box.hidden = false;
}

export function openGuide() { render(); $('pageGuide').hidden = false; }

export function initGuide() {
  build();
  $('guideFrame').addEventListener('click', (e) => {
    if (e.target.closest('#guidePrev')) { page--; render(); return; }
    if (e.target.closest('#guideNext')) { page++; render(); return; }
    const b = e.target.closest('.gslot'); if (!b) return;
    const id = b.dataset.id, sp = SPECIES.find((x) => x.id === id); if (!sp) return;              // ช่องว่าง (bonus) ไม่ทำอะไร
    const rec = load()[id];
    window.dispatchEvent(new CustomEvent('kyc:card', { detail: { id, hasPhoto: !!rec, found: !!(rec || hasSeen(id)) } }));     // แสดงการ์ดพลังตัวนั้น (progressUI.js) — ยังไม่เจอ = การ์ดเงา
  });
  window.addEventListener('kyc:guidephoto', (e) => openDetail(e.detail));                   // ปุ่ม "ดูรูปที่ถ่าย" บนการ์ดพลัง
  $('guideDetail').addEventListener('click', (e) => { if (e.target.id === 'guideDetail' || e.target.closest('[data-dclose]')) $('guideDetail').hidden = true; });
}

// ใช้ทดสอบ (ปุ่มใน debug): ใส่ภาพตัวอย่างให้สัตว์ทุกชนิดยกเว้นตัวสุดท้าย (ชะนี) — ชนิดที่ 5 เป็นภาพหายาก (ให้เห็นการ์ดล็อกชะนี)
export async function seedDemo() {
  const c = document.createElement('canvas'); c.width = PHOTO_W; c.height = PHOTO_H; const g = c.getContext('2d');
  const d = {};
  for (const [i, sp] of SPECIES.entries()) {
    if (sp.id === 'gibbon') continue;
    const im = new Image(); im.src = uiUrl('animals/' + sp.id + '_sil'); await im.decode().catch(() => {});
    const grad = g.createLinearGradient(0, 0, 0, PHOTO_H); grad.addColorStop(0, '#9ccf9a'); grad.addColorStop(1, '#4f8a5a');
    g.fillStyle = grad; g.fillRect(0, 0, PHOTO_W, PHOTO_H);
    g.globalAlpha = 0.85; if (im.naturalWidth) g.drawImage(im, 120, 40, 400, 400); g.globalAlpha = 1;
    d[sp.id] = { img: c.toDataURL('image/jpeg', 0.7), stars: 1 + (i % 3), rare: i === 4, count: 1, time: Date.now() };
  }
  save(d);
}
