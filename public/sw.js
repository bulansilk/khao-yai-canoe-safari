// sw.js — เล่นออฟไลน์ (กลางน้ำสัญญาณหาย): ไฟล์เกมที่เคยโหลดหรือกดดาวน์โหลดไว้ (src/offline.js) ใช้จากเครื่องได้
// หน้าเว็บและข้อมูลจุด = ดึงใหม่ก่อน (ได้ของล่าสุดเสมอเมื่อมีเน็ต) ไม่ได้ใน 4 วินาที ค่อยใช้ของในเครื่อง
// ไฟล์อื่น (โมเดล ภาพ เสียง สคริปต์) = ใช้ของในเครื่องก่อน · ไฟล์ที่เปลี่ยนหลัง deploy ถูกลบโดย offline.js (เทียบรหัสใน offline.json)
const CACHE = 'kyc-files-v1';
const ROOT = new URL('./', self.location).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function keep(cache, key, res) {
  if (res && res.status === 200) { try { await cache.put(key, res.clone()); } catch { /* พื้นที่เต็ม — เล่นต่อได้ */ } }
  return res;
}
async function fresh(req, key) {
  const cache = await caches.open(CACHE);
  const net = fetch(req).then((r) => keep(cache, key, r));
  const slow = new Promise((res) => setTimeout(res, 4000));
  try { const r = await Promise.race([net, slow]); if (r && r.ok) return r; } catch { /* ออฟไลน์ */ }
  return (await cache.match(key)) || net;
}
async function cached(req) {
  const cache = await caches.open(CACHE);
  return (await cache.match(req.url)) || keep(cache, req.url, await fetch(req));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.href.startsWith(ROOT)) {
    const path = url.href.slice(ROOT.length).split(/[?#]/)[0];
    if (req.mode === 'navigate') { if (path === '' || path === 'index.html') e.respondWith(fresh(req, ROOT)); return; }
    if (path === 'offline.json' || path === 'sw.js') return;
    e.respondWith(path.startsWith('data/') ? fresh(req, req.url) : cached(req));
  } else if (url.href.startsWith('https://cdn.jsdelivr.net/npm/@mediapipe/') || url.pathname.startsWith('/media/')) {
    e.respondWith(cached(req));                       // ตัวตัดตัวคน (ถ่ายรูปกับฉาก) และไฟล์ที่แอดมินอัปโหลด
  }
});
