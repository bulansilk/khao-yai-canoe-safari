// zone.js — โซนที่ผู้เล่นกำลังเล่น (พายคายัค / บ้านฮ็อบบิท) · แสตมป์/คะแนน/สมุดสัตว์ใช้ร่วมกันทุกโซน (เก็บชุดเดียวในมือถือ)
// โซนเปิดจาก QR หน้างาน: ?boat=B07 → พายคายัค · ?zone=hobbit → บ้านฮ็อบบิท · ลิงก์เปล่า → ให้เลือกที่หน้าแรก · จำโซนล่าสุดไว้ 12 ชั่วโมง
// กติกาต่อโซน: พายคายัค = GPS + ล็อกชัตเตอร์เมื่อเรือเร็ว + ช่องแคบ · บ้านฮ็อบบิท = ไม่ใช้ GPS ไม่มีกติกาพายเรือ
const KEY = 'kyc_zone', MAX_AGE = 12 * 3600e3;
export const ZONES = {
  kayak: { name: 'พายคายัค', icon: '🛶', gps: true },
  hobbit: { name: 'บ้านฮ็อบบิท', icon: '🌼', gps: false, scene: 'hobbit_house', claim: 'flower' },
};
export function setZone(id) { if (!ZONES[id]) return null; try { localStorage.setItem(KEY, JSON.stringify({ id, t: Date.now() })); } catch { /* ข้าม */ } return id; }
export function clearZone() { try { localStorage.removeItem(KEY); } catch { /* ข้าม */ } }
export function zone() { try { const z = JSON.parse(localStorage.getItem(KEY)); return z && ZONES[z.id] && Date.now() - z.t < MAX_AGE ? z.id : null; } catch { return null; } }
