// collection.js — รายการไอเทม/แสตมป์ + ที่เก็บในเครื่อง (localStorage) — ใช้โดย src/menu.js
// ตอนนี้ยังไม่มีกติกา "ได้ของ" ในเกม (กล่องไอเทม/ด่านโซน) — เรียก collect(kind, id) จากจุดที่ผู้เล่นได้ของจริงภายหลัง
// kind: 'reward' = ของสะสมจากเส้นทาง · 'zone' = ไอเทมพิเศษประจำโซน · 'stamp' = แสตมป์โซน
const U = 'ui/';
export const REWARDS = [
  { id: 'binoculars', name: 'กล้องส่องทางไกล', img: 'reward_binoculars' },
  { id: 'tent', name: 'เต็นท์นักสำรวจ', img: 'reward_tent' },
  { id: 'coffee_set', name: 'ชุดกาแฟดริป', img: 'reward_coffee_set' },
  { id: 'lantern', name: 'ตะเกียงป่า', img: 'reward_lantern' },
  { id: 'hat', name: 'หมวกนักสำรวจ', img: 'reward_hat' },
  { id: 'paddle', name: 'ไม้พายคายัค', img: 'reward_paddle' },
  { id: 'hornbill_trophy', name: 'ถ้วยนกกก', img: 'reward_hornbill_trophy' },
  { id: 'medal', name: 'เหรียญรอยเท้า', img: 'reward_medal' },
  { id: 'journal', name: 'สมุดบันทึก', img: 'reward_journal' },
];
export const ZONE_ITEMS = [
  { id: 'coffee_branch', name: 'กิ่งกาแฟเขาใหญ่', zone: 'คาเฟ่', img: 'zone_coffee_branch' },
  { id: 'paw_pendant', name: 'จี้รอยเท้าทอง', zone: 'มินิซู', img: 'zone_paw_pendant' },
  { id: 'flower_wreath', name: 'พวงมาลัยดอกไม้', zone: 'ทุ่งดอกไม้', img: 'zone_flower_wreath' },
  { id: 'atv', name: 'ATV ลุยโคลน', zone: 'ATV', img: 'zone_atv' },
  { id: 'paddle', name: 'ไม้พายทอง', zone: 'คายัค', img: 'zone_paddle' },
  { id: 'feather', name: 'ขนนกกกทอง', zone: 'ไอเทมทองหายาก', img: 'zone_feather' },
];
// แสตมป์ 6 ดวง (ไฟล์ spare_* ใน public/ui/ เป็นสำรอง ยังไม่ใช้)
export const STAMPS = [
  { id: 'cafe', name: 'คาเฟ่', img: 'stamp_coffee' },
  { id: 'minizoo', name: 'มินิซู', img: 'stamp_elephant' },
  { id: 'flower', name: 'ทุ่งดอกไม้', img: 'stamp_flower' },
  { id: 'atv', name: 'ATV', img: 'stamp_atv' },
  { id: 'canoe', name: 'คายัค', img: 'stamp_canoe' },
  { id: 'all', name: 'เที่ยวครบทุกโซน', img: 'stamp_star' },
];
export const uiUrl = (img) => (/^https?:\/\//.test(img) ? img : import.meta.env.BASE_URL + U + img + '.png');   // URL เต็ม = รูปที่แอดมินอัปโหลด

const KEY = 'kyc.collection.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* โหมดส่วนตัว/เต็ม — ข้ามไป */ } };
export const has = (kind, id) => (load()[kind] || []).includes(id);
export function collect(kind, id) {
  const d = load(); const a = d[kind] || (d[kind] = []);
  if (a.includes(id)) return false;
  a.push(id); save(d); return true;                       // true = ได้ของใหม่
}
export const countOf = (kind) => (load()[kind] || []).length;
export const collectAll = () => { save({ reward: REWARDS.map((x) => x.id), zone: ZONE_ITEMS.map((x) => x.id), stamp: STAMPS.map((x) => x.id) }); };
export const clearAll = () => save({});
