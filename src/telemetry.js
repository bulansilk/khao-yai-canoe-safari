// telemetry.js — ส่ง "เหตุการณ์ทริปแบบนิรนาม" ให้ทีมงานเห็นภาพรวม (กี่ทริป เรือลำไหนถึงจุดไหน)
// หลักการความเป็นส่วนตัว: ส่งเฉพาะเมื่อผู้เล่น "ติ๊กยินยอม" เอง · ไม่ส่งชื่อ พิกัด GPS รูป · มีแค่ รหัสสุ่มของเครื่อง + รหัสเรือ + ชนิดเหตุการณ์ + รหัสจุดที่ถึง
// ไม่มีเน็ต = เก็บคิวในมือถือแล้วส่งทีหลัง · เซิร์ฟเวอร์แฮชรหัสเครื่องก่อนเก็บ และลบข้อมูลเกิน 90 วัน
import { serverOrigin } from './config.js';
import * as P from './progress.js';
import { feature } from './features.js';

const K = { did: 'kyc_did', consent: 'kyc_tel_consent', q: 'kyc_tq', boat: 'kyc_boat' };
const BOAT_MAX_AGE = 10 * 3600e3;                       // ลงเรือแล้วจำรหัสเรือไว้ 10 ชั่วโมง
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36));
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ข้าม */ } };

export const endpoint = () => { const o = serverOrigin(); return o ? o + '/api/t' : ''; };
export const available = () => !!endpoint() && feature('telemetry');
export const hasConsent = () => get(K.consent) === 'yes';
export function setConsent(yes) { set(K.consent, yes ? 'yes' : 'no'); if (!yes) { try { localStorage.removeItem(K.q); } catch { /* ข้าม */ } } else flush(); }
const did = () => { let d = get(K.did); if (!d) { d = uuid(); set(K.did, d); } return d; };

// รหัสเรือ (สแกน QR ที่เรือ → ?boat=B07)
export function setBoat(code) { const c = String(code || '').toUpperCase(); if (!/^[A-Z0-9]{1,6}$/.test(c)) return null; set(K.boat, JSON.stringify({ c, t: Date.now() })); return c; }
export function boat() { try { const b = JSON.parse(get(K.boat)); return b && Date.now() - b.t < BOAT_MAX_AGE ? b.c : null; } catch { return null; } }

let sending = false;
const queue = () => { try { return JSON.parse(get(K.q)) || []; } catch { return []; } };
export async function flush() {
  if (sending || !hasConsent() || !available()) return;
  const q = queue(); if (!q.length || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  sending = true;
  try {
    const batch = q.slice(0, 20);
    const r = await fetch(endpoint(), { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ did: did(), events: batch }), keepalive: true });
    if (r.ok || r.status === 400) set(K.q, JSON.stringify(queue().slice(batch.length)));      // 400 = ข้อมูลเสีย ทิ้ง ไม่ให้คิวค้างตลอด
  } catch { /* ออฟไลน์ — ไว้ส่งรอบหน้า */ } finally { sending = false; }
  if (queue().length) setTimeout(flush, 2000);
}
export function track(type, cp = null) {
  if (!hasConsent() || !available()) return;
  const t = P.currentTrip();
  const q = queue(); q.push({ id: uuid(), type, cp, boat: boat(), trip: t ? String(t.id) : null, t: Date.now() });
  set(K.q, JSON.stringify(q.slice(-200)));            // กันคิวโตไม่จำกัด
  flush();
}
export function initTelemetry() {
  if (!available()) return;
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') flush(); });
  setInterval(() => { if (document.visibilityState === 'visible' && P.currentTrip() && !P.currentTrip().finished) track('ping'); else flush(); }, 3 * 60e3);   // สัญญาณ "ยังเล่นอยู่" ทุก 3 นาที
  flush();
}
