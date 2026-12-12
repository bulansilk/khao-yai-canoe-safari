// progressUI.js — หน้าจอของระบบคะแนน: การ์ดพลังตอนแตะสัตว์ · ป้ายแจ้งรางวัล · หน้า "ความก้าวหน้า" (ระดับ ภารกิจ ตรา)
import * as P from './progress.js';
import { CARDS, POWER_LABELS } from './cards.js';
import { SPECIES, openGuide } from './guide.js';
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

// ---------- การ์ดพลัง ----------
let card = null;
function cardBox() {
  if (card) return card;
  card = el('div'); card.id = 'animalCard'; card.hidden = true;
  card.addEventListener('click', (e) => { if (e.target === card || e.target.closest('[data-cclose]')) card.hidden = true; else if (e.target.closest('[data-cguide]')) { card.hidden = true; openGuide(); } });
  document.body.append(card); return card;
}
export const isCardOpen = () => !!card && !card.hidden;
export function showAnimalCard(id, events = [], { photoMissing = false } = {}) {
  const sp = SPECIES.find((s) => s.id === id), c = CARDS[id]; if (!sp || !c) return;
  const box = cardBox(), panel = el('div', 'acPanel');
  panel.append(el('div', 'acRibbon', 'การ์ดพลัง'));
  const head = el('div', 'acHead');
  const art = new Image(); art.alt = ''; art.className = 'acArt';
  art.src = sp.dyn ? (sp.art || uiUrl('card_normal')) : FG(`card_${id}.png`);      // สัตว์ใหม่: รูปการ์ดที่อัปโหลด ไม่มี = กรอบกลาง
  const info = el('div', 'acInfo'); info.append(el('h3', null, sp.name));
  const pts = events.filter((e) => e.type === 'points').reduce((a, e) => a + e.amount, 0);
  if (pts) { const b = el('div', 'acPts'); b.append(el('b', null, `+${pts}`), el('span', null, ' ' + (events.find((e) => e.type === 'points').label || 'แต้ม'))); info.append(b); }
  else info.append(el('div', 'acPts old', 'เจอตัวนี้แล้ว'));
  const stats = el('div', 'acStats');
  for (const [k, label, ico] of POWER_LABELS) {
    const r = el('div', 'acRow'); r.append(el('span', 'acL', `${ico} ${label}`));
    const bar = el('span', 'acBar'); for (let i = 1; i <= 5; i++) bar.append(el('i', i <= c[k] ? 'on' : ''));
    r.append(bar); stats.append(r);
  }
  info.append(stats); head.append(art, info); panel.append(head);
  const sp2 = el('div', 'acSpecial'); sp2.append(el('b', null, `✨ พลังพิเศษ: ${c.special}`), el('span', null, c.text)); panel.append(sp2);
  panel.append(el('p', 'acFact', sp.fact));
  if (photoMissing) panel.append(el('p', 'acHint', '📸 ยังไม่มีรูปในสมุด — ถ่ายรูปตัวนี้เพื่อใส่ในการ์ด'));
  const lv = P.levelInfo(); panel.append(el('div', 'acLv', `ระดับ ${lv.level.n} ${lv.level.name} · ${lv.points} แต้ม`));
  const btns = el('div', 'acBtns');
  const b1 = el('button', 'acBtn', '📖 ดูในสมุด'); b1.dataset.cguide = '1'; const b2 = el('button', 'acBtn wood', 'ปิด'); b2.dataset.cclose = '1';
  btns.append(b1, b2); panel.append(btns);
  box.replaceChildren(panel); box.hidden = false;
  notify(events, { skipPoints: true });            // ตรา/ระดับ/ไอเทม/ภารกิจ ที่เกิดจากการแตะนี้ ขึ้นเป็นป้ายแยก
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
  // ปุ่ม "การ์ดพลัง" ในหน้าดูการ์ดของสมุดภาคสนาม
  const gd = $('guideDetail');
  if (gd) gd.addEventListener('click', (e) => {
    if (!e.target.closest('[data-power]')) return;
    const id = gd.dataset.id; if (!id || !P.hasSeen(id)) return;
    gd.hidden = true; showAnimalCard(id, [], { photoMissing: false });
  });
}
