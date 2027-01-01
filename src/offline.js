// offline.js — ปุ่ม "เก็บเกมไว้เล่นออฟไลน์" ที่หน้าแรก + ลบไฟล์เก่าเมื่อเกมอัปเดต (คู่กับ public/sw.js)
// รายการไฟล์ offline.json สร้างตอน build (vite.config.js) · โหลดเฉพาะสไตล์ที่เลือกอยู่ (อีกสไตล์กดเพิ่มทีหลังได้)
import { ANIMALS } from './animals.js';
import { MP_FILES } from './photospot.js';

const CACHE = 'kyc-files-v1';            // ตรงกับ sw.js
const BASE = import.meta.env.BASE_URL;
const KEY = 'kyc_offline';               // สไตล์ที่ดาวน์โหลดครบแล้ว เช่น ["cute"]
const abs = (p) => new URL(BASE + p, location.href).href;
const saved = () => { try { return (JSON.parse(localStorage.getItem(KEY)) || []).map((x) => (x.includes(':') ? x : 'kayak:' + x)); } catch { return []; } };      // รูปแบบ 'โซน:สไตล์' (ค่าเก่าไม่มีโซน = kayak)
const other = (style) => (style === 'real' ? /_cute\b|_cute[._]/ : /_real\b|_real[._]/);

// ลบไฟล์ที่เปลี่ยน/ถูกถอดตั้งแต่ครั้งก่อน แล้วคืนรายการไฟล์ล่าสุด (ไม่มีเน็ต = ใช้รายการที่เก็บไว้)
async function syncManifest(cache) {
  const key = abs('offline.json');
  const old = await cache.match(key).then((r) => r && r.json()).catch(() => null);
  let now = null;
  try { const r = await fetch(key, { cache: 'no-store' }); if (r.ok) now = await r.json(); } catch { /* ออฟไลน์ */ }
  if (!now) return old;
  if (old) for (const [p, , hash] of old.files) if (!now.files.some((f) => f[0] === p && f[2] === hash)) await cache.delete(abs(p));
  await cache.put(key, new Response(JSON.stringify(now), { headers: { 'content-type': 'application/json' } }));
  return now;
}

// ไฟล์ที่แอดมินอัปโหลด (URL เต็ม) ของสไตล์นี้
function mediaUrls(style) {
  const out = [];
  const walk = (v) => { if (typeof v === 'string') { if (/^https?:\/\/.+\/media\//.test(v)) out.push(v); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  for (const a of Object.values(ANIMALS)) { walk(a.styles && a.styles[style]); walk(a.sounds); }
  return out;
}

export async function download(style, onProgress, zone = 'kayak') {
  const cache = await caches.open(CACHE);
  const man = await syncManifest(cache); if (!man) throw new Error('no manifest');
  const skip = other(style);
  // โซนสวน: ไม่ต้องโหลดโมเดลสัตว์ริมน้ำ · โซนพายเรือ: ไม่ต้องโหลดตัวละครบ้านฮ็อบบิท (ไฟล์ใหญ่)
  const zoneSkip = zone === 'hobbit' ? /^models\/(?!hobbit\/|selfie)/ : /^models\/hobbit\//;
  const list = man.files.filter(([p]) => !skip.test(p) && !zoneSkip.test(p)).map(([p, size]) => [p === 'index.html' ? abs('') : abs(p), size]);
  for (const u of [...MP_FILES, ...mediaUrls(style)]) list.push([u, 0]);
  const total = list.reduce((a, x) => a + x[1], 0) || 1;
  let done = 0, failed = 0, i = 0;
  const worker = async () => {
    while (i < list.length) {
      const [u, size] = list[i++];
      try {
        if (!(await cache.match(u))) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); await cache.put(u, r); }
      } catch (e) { failed++; console.warn('[offline] โหลดไม่ได้', u, e); }
      done += size; onProgress(Math.min(1, done / total));
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (failed) throw new Error(failed + ' files');
  localStorage.setItem(KEY, JSON.stringify([...new Set([...saved(), zone + ':' + style])]));
}

export function initOffline(button, getStyle, getZone = () => 'kayak') {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !('caches' in window)) return;
  navigator.serviceWorker.register(BASE + 'sw.js').catch((e) => console.warn('[offline]', e));
  let busy = false;
  const label = (t) => { button.textContent = t; };
  const name = () => (getStyle() === 'real' ? 'แบบสมจริง' : 'แบบน่ารัก');
  const zn = () => (getZone() === 'hobbit' ? 'บ้านฮ็อบบิท' : 'พายคายัค');
  const idle = () => label(saved().includes(getZone() + ':' + getStyle()) ? `✓ พร้อมเล่นออฟไลน์แล้ว (${zn()} · ${name()})` : `เก็บเกมไว้เล่นตอนไม่มีเน็ต · ${zn()} · ${name()} (ควรใช้ไวไฟ)`);
  const run = async () => {
    if (busy) return; busy = true;
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});       // ขอไม่ให้เครื่องลบทิ้งเอง
      await download(getStyle(), (x) => label(`กำลังดาวน์โหลด ${Math.round(x * 100)}% · อย่าปิดหน้านี้`), getZone());
      idle();
    } catch (e) { console.warn('[offline]', e); label('ดาวน์โหลดไม่ครบ แตะเพื่อลองอีกครั้ง'); }
    busy = false;
  };
  button.addEventListener('click', run);
  button.hidden = false; idle();
  // เกมอัปเดต: ลบไฟล์เก่า แล้วเติมให้ครบเงียบๆ ถ้าเคยดาวน์โหลดไว้
  caches.open(CACHE).then(syncManifest).then(() => { if (saved().includes(getZone() + ':' + getStyle()) && navigator.onLine) download(getStyle(), () => {}, getZone()).then(idle).catch(() => {}); }).catch(() => {});
  return { refresh: () => { if (!busy) idle(); } };
}
