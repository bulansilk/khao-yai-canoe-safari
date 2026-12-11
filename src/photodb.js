// photodb.js — เก็บภาพ "ถ่ายรูปกับฉาก" ไว้ในเครื่องผู้เล่น (IndexedDB) ไม่ส่งขึ้นเซิร์ฟเวอร์ — ใช้ในหน้าสรุปทริปและโปสการ์ด
//   ฐานข้อมูล 'kyc' ตาราง 'photos' : { id (auto), blob (PNG), scene, style, time }
//   ทุกฟังก์ชันไม่โยน error (โหมดส่วนตัว/ที่เก็บเต็ม → คืนค่าว่าง) เกมจึงไม่พังเพราะที่เก็บ
const DB = 'kyc', STORE = 'photos';

function open() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('no-idb'));
    const rq = indexedDB.open(DB, 1);
    rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains(STORE)) rq.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }); };
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => reject(rq.error);
  });
}
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode), st = t.objectStore(STORE); let out;
    Promise.resolve(fn(st)).then((v) => { out = v; }).catch(reject);
    t.oncomplete = () => { db.close(); resolve(out); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
};
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function addPhoto(blob, meta = {}) {
  try { return await tx('readwrite', (st) => req(st.add({ blob, scene: meta.scene || '', style: meta.style || '', time: Date.now() }))); }
  catch { return null; }
}
// ภาพล่าสุดก่อน (limit ใบ) — [{ id, blob, scene, style, time }]
export async function listPhotos(limit = 8) {
  try {
    const all = await tx('readonly', (st) => req(st.getAll()));
    return all.sort((a, b) => b.time - a.time).slice(0, limit);
  } catch { return []; }
}
export async function latestPhoto() { return (await listPhotos(1))[0] || null; }
export async function countPhotos() { try { return await tx('readonly', (st) => req(st.count())); } catch { return 0; } }
export async function clearPhotos() { try { await tx('readwrite', (st) => req(st.clear())); } catch { /* ข้าม */ } }
