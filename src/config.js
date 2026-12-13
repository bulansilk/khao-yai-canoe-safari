// config.js — ค่าตั้งที่แอดมินเผยแพร่ (config.json) ทับค่าที่ฝังในโค้ด — ดู docs/admin-system-plan.md
//
// หลักการ: เกม "ไม่รอเน็ต" และ "ไม่พังถ้า config เสีย"
//   1) ค่าฝังในโค้ด (animals.js / collection.js / data/checkpoints.json) เป็นฐานเสมอ
//   2) ตอนเปิดเกม: ใช้ config ที่แคชไว้ในเครื่อง (localStorage) ทับ — ทำตอนโหลดโมดูลนี้ ก่อนโมดูลอื่นอ่าน ANIMALS
//   3) แล้วดึง config ใหม่เงียบๆ (refreshConfig) เก็บไว้ใช้รอบถัดไป — ไม่เปลี่ยนค่ากลางเกม
//   ปิดทั้งระบบ = ไม่ตั้ง VITE_CONFIG_URL (ไฟล์ .env.production) หรือเปิดเกมด้วย ?config=off (ล้างแคช, กลับใช้ค่าฝัง)
//
// รูปแบบ config (schema 1) — ทุกฟิลด์ไม่บังคับ:
//   { schema: 1, version: 12, publishedAt: '2026-12-11T…',
//     animals: { <id>: { name?, sounds?, styles: { cute|real: { …ทับเฉพาะฟิลด์ที่ระบุ… } } } },   // สัตว์ id ใหม่ = เพิ่มสัตว์
//     checkpoints: [ …รายการเต็มของจุด… ],                                                         // มี = แทนที่ data/checkpoints.json ทั้งไฟล์
//     items: { rewards: [...], zoneItems: [...], stamps: [...] } }                                  // มี = แทนที่รายการนั้นทั้งชุด
import { ANIMALS } from './animals.js';
import { validateScoring, applyScoring } from './progress.js';
import { validateFeatures, applyFeatures } from './features.js';
import { REWARDS, ZONE_ITEMS, STAMPS } from './collection.js';

const KEY = 'kyc_config';
const URL_ = import.meta.env.VITE_CONFIG_URL || '';
const MAX_BYTES = 512 * 1024;                 // config ใหญ่เกินนี้ = ผิดปกติ ทิ้ง
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[a-z0-9_]{1,40}$/;

const BASE = import.meta.env.BASE_URL;
const MEDIA_ORIGIN = URL_ ? new URL(URL_, location.href).origin : '';       // ไฟล์ที่แอดมินอัปโหลดอยู่ที่เซิร์ฟเวอร์เดียวกับ config
// ไฟล์สื่อ: ชื่อไฟล์เปล่า (ของที่มากับเกม ใน public/<kind>/) หรือ URL เต็มของเซิร์ฟเวอร์แอดมิน — ไม่รับโดเมนอื่น
export const assetUrl = (kind, f) => (/^https?:\/\//.test(f) ? f : BASE + kind + '/' + f);
const okAsset = (f) => typeof f === 'string' && (/^[\w.-]{1,120}$/.test(f) || (MEDIA_ORIGIN && f.startsWith(MEDIA_ORIGIN + '/media/') && f.length < 300));

// สมุดภาคสนามของสัตว์ (ดู guide.js registerDynamic): ข้อความสั้น ตัวเลข 1–5 และรูปจากเซิร์ฟเวอร์แอดมินเท่านั้น
const str = (v, max) => v == null || (typeof v === 'string' && v.length <= max);
const okGuide = (g) => isObj(g) && (g.enabled == null || typeof g.enabled === 'boolean') && (g.secret == null || typeof g.secret === 'boolean')
  && str(g.fact, 300) && str(g.en, 40) && (g.habitat == null || ['forest', 'water', 'grass', 'canopy'].includes(g.habitat)) && (g.no == null || (Number.isInteger(g.no) && g.no >= 1 && g.no <= 99)) && (g.cat == null || ['big', 'bird', 'monkey', 'reptile'].includes(g.cat))
  && (g.art == null || g.art === '' || okAsset(g.art)) && (g.sil == null || g.sil === '' || okAsset(g.sil))
  && (g.card == null || (isObj(g.card) && ['power', 'speed', 'brain', 'rarity'].every((k) => g.card[k] == null || (Number.isInteger(g.card[k]) && g.card[k] >= 1 && g.card[k] <= 5)) && str(g.card.special, 40) && str(g.card.text, 160)));

let active = null;                            // config ที่ใช้อยู่ตอนนี้ (หลังตรวจแล้ว) หรือ null

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

// ทับเฉพาะฟิลด์ที่ระบุ (object ซ้อน object รวมลึก, อาร์เรย์/ค่าเดี่ยว = แทนที่) — กัน prototype pollution
export function deepMerge(target, patch) {
  for (const k of Object.keys(patch)) {
    if (BAD_KEYS.has(k)) continue;
    const v = patch[k];
    if (isObj(v) && isObj(target[k])) deepMerge(target[k], v);
    else target[k] = isObj(v) ? deepMerge({}, v) : (Array.isArray(v) ? JSON.parse(JSON.stringify(v)) : v);
  }
  return target;
}

// ตรวจรูปแบบ — คืน config ที่สะอาดแล้ว หรือ null ถ้าใช้ไม่ได้ (ทิ้งทั้งก้อน ไม่ใช้ครึ่งๆ กลางๆ)
export function validateConfig(cfg) {
  if (!isObj(cfg) || cfg.schema !== 1) return null;
  const out = { schema: 1, version: Number(cfg.version) || 0, publishedAt: String(cfg.publishedAt || '') };
  if (cfg.animals != null) {
    if (!isObj(cfg.animals)) return null;
    out.animals = {};
    for (const [id, a] of Object.entries(cfg.animals)) {
      if (!ID_RE.test(id) || !isObj(a)) return null;
      if (a.styles != null && !isObj(a.styles)) return null;
      // สัตว์ใหม่ (ไม่มีในโค้ด) ต้องมีโมเดลครบทั้งสองสไตล์ ไม่งั้นเกมโหลดแล้วพัง
      if (!ANIMALS[id]) {
        const st = a.styles || {};
        if (!['cute', 'real'].every((s) => isObj(st[s]) && typeof st[s].file === 'string' && Number(st[s].height) > 0)) return null;
      }
      for (const st of Object.values(a.styles || {})) {      // ไฟล์ที่อ้างถึง (โมเดล/เสียง) ต้องเป็นชื่อไฟล์ปลอดภัยหรือ URL ของเซิร์ฟเวอร์แอดมินเท่านั้น
        if (!isObj(st)) return null;
        for (const f of [st.file, st.fly && st.fly.file, st.flock && st.flock.file, st.sleep && st.sleep.file, st.alert && st.alert.file]) if (f != null && !okAsset(f)) return null;
      }
      if (a.sounds != null) { if (!isObj(a.sounds) || !Object.values(a.sounds).every(okAsset)) return null; }
      if (a.guide != null && !okGuide(a.guide)) return null;
      out.animals[id] = a;
    }
  }
  if (cfg.checkpoints != null) {
    if (!Array.isArray(cfg.checkpoints)) return null;
    const ids = new Set();
    for (const c of cfg.checkpoints) {
      if (!isObj(c) || !ID_RE.test(String(c.id)) || ids.has(c.id)) return null;
      ids.add(c.id);
      for (const f of ['lat', 'lng']) if (c[f] != null && !Number.isFinite(c[f])) return null;
      if (Number.isFinite(c.lat) && (Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180)) return null;
    }
    out.checkpoints = cfg.checkpoints;
  }
  if (cfg.scoring != null) { const sc = validateScoring(cfg.scoring); if (!sc) return null; out.scoring = sc; }
  if (cfg.features != null) { const ft = validateFeatures(cfg.features); if (!ft) return null; out.features = ft; }
  if (cfg.items != null) {
    if (!isObj(cfg.items)) return null;
    out.items = {};
    for (const k of ['rewards', 'zoneItems', 'stamps']) {
      if (cfg.items[k] == null) continue;
      if (!Array.isArray(cfg.items[k]) || !cfg.items[k].every((i) => isObj(i) && ID_RE.test(String(i.id)) && typeof i.name === 'string' && okAsset(i.img))) return null;
      out.items[k] = cfg.items[k];
    }
  }
  return out;
}

function apply(cfg) {
  if (cfg.animals) for (const [id, a] of Object.entries(cfg.animals)) {
    if (ANIMALS[id]) deepMerge(ANIMALS[id], a); else ANIMALS[id] = deepMerge({}, a);
  }
  const swap = (arr, list) => { if (list) arr.splice(0, arr.length, ...list); };
  if (cfg.items) { swap(REWARDS, cfg.items.rewards); swap(ZONE_ITEMS, cfg.items.zoneItems); swap(STAMPS, cfg.items.stamps); }
  if (cfg.scoring) applyScoring(cfg.scoring);
  if (cfg.features) applyFeatures(cfg.features);
  active = cfg;
}

// ทำตอนโหลดโมดูล: ใช้ config ที่แคชไว้ (ถ้ามีและถูกต้อง)
(function boot() {
  try {
    const q = new URLSearchParams(location.search).get('config');
    if (q === 'off') { localStorage.removeItem(KEY); localStorage.setItem('kyc_config_off', '1'); }
    if (q === 'on') localStorage.removeItem('kyc_config_off');
    if (!URL_ || localStorage.getItem('kyc_config_off')) return;
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const cfg = validateConfig(JSON.parse(raw));
    if (cfg) apply(cfg); else localStorage.removeItem(KEY);       // แคชเสีย → ทิ้ง ใช้ค่าฝัง
  } catch (e) { console.warn('[config] ใช้ config แคชไม่ได้ — ใช้ค่าฝังแทน', e); }
})();

// ดึง config ใหม่เงียบๆ เก็บไว้ใช้รอบถัดไป (เรียกหลังเกมเริ่ม; ล้มเหลว = ไม่เป็นไร)
export async function refreshConfig() {
  if (!URL_ || localStorage.getItem('kyc_config_off')) return;
  try {
    const r = await fetch(URL_, { cache: 'no-cache' });
    if (!r.ok) return;
    const text = await r.text();
    if (text.length > MAX_BYTES) return;
    const cfg = validateConfig(JSON.parse(text));
    if (!cfg) { console.warn('[config] config ใหม่รูปแบบไม่ถูกต้อง — ไม่ใช้'); return; }
    if (active && cfg.version < active.version) return;            // ไม่ถอยเวอร์ชันเอง (ย้อนกลับ = แอดมินเผยแพร่เลขใหม่)
    localStorage.setItem(KEY, text);
  } catch { /* ออฟไลน์ — ข้าม */ }
}

export const configCheckpoints = () => (active && active.checkpoints) || null;
export const configVersion = () => (active ? active.version : 0);
export const serverOrigin = () => { try { return URL_ ? new URL(URL_, location.href).origin : ''; } catch { return ''; } };   // เซิร์ฟเวอร์แอดมิน (ใช้ส่งเหตุการณ์ทริปนิรนาม)
