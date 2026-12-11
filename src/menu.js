// menu.js — ปุ่มเมนูกลม (กล่องไอเทม / สมุดแสตมป์) + 2 หน้าที่เปิดทับเกม
// รูปไอคอนอยู่ public/ui/ (ตัดจากชีตด้วย tools/slice-ui.py) · ข้อมูลของที่เก็บ = src/collection.js
import { openGuide, initGuide } from './guide.js';
import { initTrip, openMap, closeTrip } from './trip.js';
import { openPhotoSpot } from './photospot.js';
import { initProgressUI } from './progressUI.js';
import { REWARDS, ZONE_ITEMS, STAMPS, uiUrl, has, countOf } from './collection.js';

const $ = (id) => document.getElementById(id);
let tab = 'reward';

function tile(def, got, sub) {
  const d = document.createElement('div');
  d.className = 'tile' + (got ? '' : ' locked');
  const img = document.createElement('img'); img.src = uiUrl(def.img); img.alt = ''; img.draggable = false;
  const n = document.createElement('span'); n.textContent = got ? def.name : '???';
  d.append(img, n);
  if (sub && got) { const s = document.createElement('small'); s.textContent = sub; d.append(s); }
  return d;
}

function renderItems() {
  const list = tab === 'reward' ? REWARDS : ZONE_ITEMS;
  const grid = $('itemsGrid'); grid.replaceChildren();
  for (const def of list) grid.append(tile(def, has(tab, def.id), def.zone));
  $('itemsCount').textContent = `${countOf(tab)}/${list.length}`;
  document.querySelectorAll('#pageItems .tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
}

function renderStamps() {
  const grid = $('stampsGrid'); grid.replaceChildren();
  for (const def of STAMPS) grid.append(tile(def, has('stamp', def.id)));
  $('stampsCount').textContent = `${countOf('stamp')}/${STAMPS.length}`;
}

const open = (page, render) => { render(); $(page).hidden = false; };

export function initMenu() {
  $('openItems').addEventListener('click', () => open('pageItems', renderItems));
  initGuide(); initTrip(); initProgressUI();
  $('openMap').addEventListener('click', openMap);
  $('openSpot').addEventListener('click', openPhotoSpot);
  $('openGuide').addEventListener('click', openGuide);
  $('openStamps').addEventListener('click', () => open('pageStamps', renderStamps));
  document.querySelectorAll('.page [data-close]').forEach((b) => b.addEventListener('click', () => { b.closest('.page').hidden = true; }));
  document.querySelectorAll('#pageItems .tabs button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; renderItems(); }));
}

// เมนูโชว์พร้อมปุ่มชัตเตอร์ ซ่อนพร้อมกัน (ช่องแคบ/ก่อนเริ่ม) — ซ่อนแล้วปิดหน้าที่เปิดค้างด้วย
export function setMenuVisible(on) {
  $('menuBar').hidden = !on;
  if (!on) { document.querySelectorAll('.page').forEach((p) => { p.hidden = true; }); closeTrip(); }
}
