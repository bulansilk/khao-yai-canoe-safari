// features.js — สวิตช์เปิด-ปิดฟีเจอร์ (ตรรกะล้วน ใช้ทั้งในเกมและเซิร์ฟเวอร์แอดมิน)
// ค่าเริ่มต้นด้านล่างใช้เมื่อไม่มี config จากแอดมิน · แอดมินแก้ค่าแล้วเผยแพร่ → เกมใช้ตอนเปิดครั้งถัดไป
// ล็อกชัตเตอร์เมื่อเรือเร็ว (ความปลอดภัย) ไม่อยู่ในรายการนี้ — ปิดไม่ได้จากแอดมิน
export const FEATURE_DEFS = [
  { id: 'telemetry', name: 'ส่งข้อมูลทริปนิรนามให้ทีมงาน (กล่องติ๊กยินยอมหน้าแรก)', default: false, warn: 'ปิดไว้ก่อนจนกว่าที่ปรึกษากฎหมายจะตรวจข้อความยินยอม (docs/privacy-notice-draft.md)' },
  { id: 'scoring', name: 'ระบบคะแนน ระดับ ภารกิจ ตรา (ปุ่ม 🏆)', default: true },
  { id: 'powerCards', name: 'แตะที่ตัวสัตว์ → ค้นพบ + การ์ดพลัง', default: true },
  { id: 'claims', name: 'QR โซนอื่น (คาเฟ่ มินิซู ทุ่งดอกไม้ ATV) รับไอเทม/แสตมป์', default: true },
  { id: 'boatCode', name: 'รหัสเรือ (สแกน QR ที่เรือ)', default: true },
  { id: 'finale', name: 'จุดสิ้นสุด (ฉาก AR) และโชว์อำลาบนเวที', default: true },
];
export const FEATURES = Object.fromEntries(FEATURE_DEFS.map((f) => [f.id, f.default]));
export const feature = (id) => !!FEATURES[id];
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
// ตรวจรูปแบบ — คืน object ที่สะอาด (เฉพาะคีย์ที่รู้จัก ค่า boolean) หรือ null ถ้าผิดรูป
export function validateFeatures(c) {
  if (!isObj(c)) return null;
  const out = {};
  for (const [k, v] of Object.entries(c)) { if (!FEATURE_DEFS.some((f) => f.id === k) || typeof v !== 'boolean') return null; out[k] = v; }
  return out;
}
export const applyFeatures = (c) => { const v = validateFeatures(c); if (!v) return false; Object.assign(FEATURES, v); return true; };
