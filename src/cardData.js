// cardData.js — แปลงข้อมูลสัตว์ในเกม (SPECIES + CARDS + ANIMALS.guide ที่แอดมินตั้ง) เป็นรูปแบบที่ powercard.js ต้องการ
//   animal = { id, no, name, en, habitat, secret, stats: { body, speed, smart, rare }, power: { name, desc }, fact, img }
import { SPECIES } from './guide.js';
import { CARDS } from './cards.js';
import { uiUrl } from './collection.js';

const BASE = import.meta.env.BASE_URL;
export const PC_LOGO = BASE + 'ui/powercard/logo.webp';
export const PC_FONT_NOTE = 'ตั้ง --pc-font ใน style.css (ฟอนต์เดียวกับเกม)';
export function cardAnimal(id) {
  const sp = SPECIES.find((s) => s.id === id); if (!sp) return null;
  const c = CARDS[id] || {};
  const img = sp.dyn ? (sp.art || BASE + 'ui/powercard/hekzgo_sticker.webp') : BASE + `ui/powercard/${id}.webp`;     // สัตว์ใหม่ไม่มีรูป = ใช้มาสคอตแทนไปก่อน
  return {
    id, no: sp.no || 0, name: sp.name, en: sp.en || '', habitat: sp.habitat || 'forest', secret: !!sp.secret,
    stats: { body: c.power || 1, speed: c.speed || 1, smart: c.brain || 1, rare: c.rarity || 1 },
    power: { name: c.special || '—', desc: c.text || '' }, fact: sp.fact || '', img,
  };
}
