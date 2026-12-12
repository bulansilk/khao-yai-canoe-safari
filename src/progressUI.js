// progressUI.js — หน้าจอของระบบคะแนน: การ์ดพลังตอนแตะสัตว์ · ป้ายแจ้งรางวัล · หน้า "ความก้าวหน้า" (ระดับ ภารกิจ ตรา)
import * as P from './progress.js';
import { SPECIES, openGuide, guideData } from './guide.js';
import { createPowerCard } from './powercard.js';
import { cardAnimal, PC_LOGO } from './cardData.js';
import { uiUrl } from './collection.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const FG = (name) => import.meta.env.BASE_URL + 'ui/fieldguide/' + name;

// ---------- ป้ายแจ้งรางวัล (ซ้อนกันที่ด้านบน หายเอง) ----------
let feed = null;
function feedBox() { if (!feed) { feed = el('div'); feed.id = 'rewardFeed'; document.body.append(feed); } return feed; }
function line(cls, icon, text, img) {
  const d = el('div', 'rf ' + cls);
  if (img) { const i = new Image(); i.src = img; i.alt = ''; d.append(i); } else d.append(el('span', 'rfi', icon));
  d.append(el('span', 'rft', text)); return d;
}
// แปลง events → ป้าย · skipPoints = แต้มแสดงบนการ์ดอยู่แล้ว ไม่ต้องซ้ำ
export function notify(events, { skipPoints = false } = {}) {
  const box = feedBox(); let delay = 0;
  const push = (node, ms = 3600) => { setTimeout(() => { box.append(node); setTimeout(() => node.remove(), ms); while (box.children.length > 4) box.firstChild.remove(); }, delay); delay += 450; };
  for (const e of events || []) {
    if (e.type === 'points' && !skipPoints) push(line('pts', '⭐', `+${e.amount} แต้ม · ${e.label}`), 3000);
    else if (e.type === 'levelup') push(line('lvl', '🎉', `ขึ้นระดับ ${e.level}: ${e.name}!`), 5200);
    else if (e.type === 'badge') push(line('badge', e.icon, `ได้ตรา "${e.name}"`), 4600);
    else if (e.type === 'item') push(line('item', '🎁', `ได้ไอเทม: ${e.name}`, uiUrl(e.img)), 4600);
    else if (e.type === 'mission') push(line('mis', e.icon, `ภารกิจสำเร็จ: ${e.name}`), 4200);
    else if (e.type === 'missionsAll') push(line('lvl', '🏆', 'ภารกิจครบทุกข้อ!'), 4600);
    else if (e.type === 'note') push(line('note', '💡', e.text), 3600);
  }
}

// ---------- การ์ดพลัง (ใช้ powercard.js: createPowerCard) ----------
// แสดงเป็นหน้าต่างทับเกม · isNew = ค้นพบครั้งแรก → หัวข้อ "การ์ดใหม่!" + card.reveal() (แอนิเมชันเปิดการ์ด)
// source: 'game' (แตะสัตว์/ถ่ายรูป → ปุ่ม "ดูในสมุด") หรือ 'guide' (แตะการ์ดในสมุด → ปุ่ม "ดูรูปที่ถ่าย" ถ้ามีรูป) · found:false = การ์ดเงาดำ "???"
let card = null, cardApi = null, cardOpenedAt = 0; const cardQueue = [];
function cardBox() {
  if (card) return card;
  card = el('div'); card.id = 'animalCard'; card.hidden = true;
  card.addEventListener('click', (e) => {
    if (Date.now() - cardOpenedAt < 600) return;        // click ที่ตามหลังการแตะสัตว์ (หน้าต่างเพิ่งเปิดใต้นิ้ว) ต้องไม่พลิกการ์ด/ปิดหน้าต่างทันที
    if (e.target === card || e.target.closest('[data-cclose]')) closeCard();
    else if (e.target.closest('[data-cguide]')) { closeCard(); openGuide(); }
    else if (e.target.closest('[data-cphoto]')) { const id = card.dataset.id; closeCard(); window.dispatchEvent(new CustomEvent('kyc:guidephoto', { detail: id })); }
  });
  document.body.append(card); return card;
}
function closeCard() {
  card.hidden = true; if (cardApi) { cardApi.destroy(); cardApi = null; }
  const next = cardQueue.shift(); if (next) setTimeout(() => showAnimalCard(...next), 250);        // ค้นพบหลายตัวในรูปเดียว → เปิดทีละใบ
}
export const isCardOpen = () => !!card && !card.hidden;
export function showAnimalCard(id, events = [], opts = {}) {
  if (isCardOpen()) { cardQueue.push([id, events, opts]); return; }
  const animal = cardAnimal(id); if (!animal) return;
  const found = opts.found != null ? opts.found : P.hasSeen(id) || !!guideData()[id];
  const lv = P.levelInfo();
  cardApi = createPowerCard(animal, { found, level: { tier: lv.level.n, title: lv.level.name, points: lv.points }, logo: PC_LOGO });
  const box = cardBox(); box.dataset.id = id;
  const wrap = el('div', 'acWrap');
  wrap.append(el('div', 'acTitle', opts.isNew ? '🎉 การ์ดใหม่!' : found ? 'การ์ดพลัง' : 'ยังไม่เจอตัวนี้'));
  const pts = events.filter((e) => e.type === 'points'), sum = pts.reduce((a, e) => a + e.amount, 0);
  if (sum) { const c = el('div', 'acPts'); c.append(el('b', null, `+${sum}`), el('span', null, ' ' + pts[0].label)); wrap.append(c); }
  const holder = el('div', 'acCard'); holder.append(cardApi.el); wrap.append(holder);
  if (found && opts.photoMissing) wrap.append(el('p', 'acHint', '📸 ยังไม่มีรูปในสมุด — ถ่ายรูปตัวนี้เพื่อเก็บไว้ในสมุด'));
  wrap.append(el('div', 'acTapHint', 'แตะการ์ดเพื่อพลิก'));
  const btns = el('div', 'acBtns');
  if (opts.source === 'guide') { if (opts.hasPhoto) { const b = el('button', 'acBtn', '📷 ดูรูปที่ถ่าย'); b.dataset.cphoto = '1'; btns.append(b); } }
  else { const b = el('button', 'acBtn', '📖 ดูในสมุด'); b.dataset.cguide = '1'; btns.append(b); }
  const x = el('button', 'acBtn wood', 'ปิด'); x.dataset.cclose = '1'; btns.append(x); wrap.append(btns);
  box.replaceChildren(wrap); box.hidden = false; cardOpenedAt = Date.now();
  cardApi.el.style.pointerEvents = 'none'; const ce = cardApi.el; setTimeout(() => { ce.style.pointerEvents = ''; }, 600);
  if (opts.isNew && found) cardApi.reveal();
  notify(events.filter((e) => e.type !== 'points'));               // ตรา/ระดับ/ไอเทม/ภารกิจที่เกิดจากการแตะนี้ ขึ้นเป็นป้ายแยก (แต้มแสดงบนหน้าต่างนี้แล้ว)
}

// ---------- หน้าความก้าวหน้า ----------
function buildProgress() {
  const page = $('pageProgress') || (() => { const p = el('section', 'page'); p.id = 'pageProgress'; p.hidden = true; document.body.append(p); return p; })();
  const lv = P.levelInfo(), s = P.getState(), missions = P.missionList();
  page.replaceChildren();
  const head = el('header'); const back = el('button', 'round back'); back.dataset.close = '1'; back.setAttribute('aria-label', 'กลับ');
  const bi = new Image(); bi.src = uiUrl('icon_back'); bi.alt = ''; back.append(bi);
  const h2 = el('h2', 'plank wood'); h2.append(el('span', null, 'ความก้าวหน้า')); head.append(back, h2, el('b', 'count', '')); page.append(head);
  back.addEventListener('click', () => { page.hidden = true; });

  const lc = el('div', 'pgCard pgLevel');
  lc.append(el('div', 'pgLvName', `ระดับ ${lv.level.n} · ${lv.level.name}`), el('div', 'pgPts', `${lv.points} แต้ม`));
  const bar = el('div', 'pgBar'); const fill = el('i'); fill.style.width = Math.round(lv.pct * 100) + '%'; bar.append(fill); lc.append(bar);
  lc.append(el('small', null, lv.next ? `อีก ${lv.next.at - lv.points} แต้มถึงระดับ ${lv.next.n}: ${lv.next.name}` : 'ระดับสูงสุดแล้ว — เก่งมาก!'));
  page.append(lc);

  const mc = el('div', 'pgCard'); mc.append(el('h3', null, '🎯 ภารกิจทริปนี้'));
  if (!missions.length) mc.append(el('p', 'pgMuted', 'กด "เริ่มผจญภัย" เพื่อรับภารกิจ'));
  for (const m of missions) {
    const r = el('div', 'pgMis' + (m.done ? ' done' : '')); r.append(el('span', 'pgMi', m.done ? '✅' : m.icon), el('span', 'pgMn', m.name), el('span', 'pgMv', `${m.value}/${m.goal}`)); mc.append(r);
  }
  mc.append(el('small', 'pgMuted', `ภารกิจละ +30 แต้ม · ครบทุกข้อ +50 แต้ม · ทริปใหม่สุ่มภารกิจใหม่`)); page.append(mc);

  const bc = el('div', 'pgCard'); const got = P.BADGES.filter((b) => s.badges[b.id]).length;
  bc.append(el('h3', null, `🏅 ตราสัญลักษณ์ ${got}/${P.BADGES.length}`));
  const grid = el('div', 'pgBadges');
  for (const b of P.BADGES) { const on = !!s.badges[b.id], t = el('div', 'pgBadge' + (on ? ' on' : '')); t.append(el('span', 'bi', on ? b.icon : '❔'), el('b', null, on ? b.name : '???'), el('small', null, b.how)); grid.append(t); }
  bc.append(grid); page.append(bc);

  const st = el('div', 'pgCard'); st.append(el('h3', null, '📊 สถิติ'));
  st.append(el('p', null, `ค้นพบสัตว์แล้ว ${P.seenIds().length}/${P.SPECIES_IDS.length} ชนิด · ภาพหายาก ${s.stats.rare} ใบ · ภาพ ★★★ ${s.stats.star3} ใบ · จบทริป ${s.stats.finished} ครั้ง`));
  page.append(st);
  return page;
}
export function openProgress() { buildProgress().hidden = false; }

export function initProgressUI() {
  const btn = $('openProgress'); if (btn) btn.addEventListener('click', openProgress);
  // สมุดภาคสนามแตะการ์ด → แสดงการ์ดพลังของตัวนั้น (ยังไม่เจอ = การ์ดเงา)
  window.addEventListener('kyc:card', (e) => { const { id, hasPhoto, found } = e.detail || {}; showAnimalCard(id, [], { source: 'guide', hasPhoto, found, isNew: false }); });
  // ปุ่ม "การ์ดพลัง" ในหน้าดูรูปของสมุด (หน้าดูรูปเดิม)
  const gd = $('guideDetail');
  if (gd) gd.addEventListener('click', (ev) => {
    if (!ev.target.closest('[data-power]')) return;
    const id = gd.dataset.id; if (!id) return;
    gd.hidden = true; showAnimalCard(id, [], { source: 'guide', hasPhoto: !!guideData()[id] });
  });
}
