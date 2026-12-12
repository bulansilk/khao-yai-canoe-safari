import { api } from './api.js';
import { h, toast, put } from './dom.js';
import { createViewer } from './viewer.js';
import { createPowerCard } from '../../src/powercard.js';        // ตัวเดียวกับที่เกมใช้ — ตัวอย่างในแอดมินจึงตรงกับในเกม 100%

const LABEL = { cute: 'น่ารัก', real: 'สมจริง' };
const MOTION_LABEL = { still: 'นิ่ง (ตัวสัตว์ขยับเอง)', bouncy: 'โยกตัว + กระโดดดึ๋ง (น่ารัก)', calm: 'นิ่งสงบ หันหัวช้าๆ (สมจริง)' };
const modelUrl = (v) => (v && v.startsWith('asset:') ? '/media/' + v.slice(6) : '/game-assets/models/' + v);
const soundUrl = (v) => (v && v.startsWith('asset:') ? '/media/' + v.slice(6) : '/game-assets/sounds/' + v);
const clone = (o) => JSON.parse(JSON.stringify(o));
const CAT = { big: 'สัตว์ใหญ่/กีบ', bird: 'นก', monkey: 'ลิง/ชะนี', reptile: 'สัตว์เลื้อยคลาน' };
const POWERS = [['power', '💪 พลังกาย'], ['speed', '⚡ ความไว'], ['brain', '🧠 ความฉลาด'], ['rarity', '💎 ความหายาก']];
const HAB = { forest: '🌳 ป่าลึก', water: '💧 ริมน้ำ', grass: '🌾 ทุ่งหญ้า', canopy: '🍃 ยอดไม้' };
const newGuide = () => ({ enabled: false, cat: 'big', secret: false, en: '', habitat: 'forest', no: 9, fact: '', art: '', sil: '', card: { power: 3, speed: 3, brain: 3, rarity: 3, special: '', text: '' } });
// ค่าที่แก้ได้ในส่วนสมุดภาคสนาม: สัตว์เดิม = ค่าเดิมของเกม + ที่เคยแก้ · สัตว์ใหม่ = ที่ตั้งไว้ (หรือค่าว่าง)
function guideState(a) {
  const o = (a.overrides && a.overrides.guide) || {};
  if (a.builtin) { const d = (a.defaults && a.defaults.guide) || null; return d ? { fact: o.fact ?? d.fact, en: o.en ?? d.en, habitat: o.habitat ?? d.habitat, secret: o.secret ?? d.secret, no: o.no ?? d.no, card: { ...d.card, ...(o.card || {}) } } : null; }
  const g = newGuide(); return { ...g, ...o, card: { ...g.card, ...(o.card || {}) } };
}

export async function animalsPage(root) {
  let data, assets, sel = null, edit = null, styleTab = 'cute', creating = false, viewer = null;
  const listEl = h('div', { class: 'list' }), viewEl = h('div', { class: 'viewwrap' }), formEl = h('div', { class: 'form' });
  const viewHost = h('div', { class: 'viewhost' }), info = h('div', { class: 'hint viewinfo' });
  viewEl.append(viewHost, info);
  root.replaceChildren(h('div', { class: 'cp' }, listEl, viewEl, formEl));

  async function load(keep) {
    [data, assets] = await Promise.all([api('GET', '/animals'), api('GET', '/assets')]);
    if (!keep || !data.animals.find((a) => a.id === sel)) sel = data.animals[0] && data.animals[0].id;
    pick(sel);
  }
  const cur = () => data.animals.find((a) => a.id === sel);
  function pick(id) {
    sel = id; creating = false; const a = cur(); if (!a) { edit = null; return render(); }
    const d = a.defaults || { name: a.id, sounds: {}, styles: { cute: {}, real: {} } };
    edit = { name: a.overrides.name ?? d.name, sounds: { ...d.sounds, ...(a.overrides.sounds || {}) }, styles: {} };
    for (const st of ['cute', 'real']) edit.styles[st] = { ...(d.styles[st] || {}), ...((a.overrides.styles || {})[st] || {}) };
    edit.guide = guideState(a);
    render();
  }

  function renderList() {
    put(listEl, 
      h('div', { style: 'margin-bottom:8px' }, h('button', { class: 'pri', onclick: startCreate }, '+ เพิ่มสัตว์ใหม่')),
      ...data.animals.map((a) => {
        const changed = a.overrides && Object.keys(a.overrides).length;
        return h('div', { class: 'row' + (a.id === sel && !creating ? ' sel' : ''), onclick: () => pick(a.id) },
          h('div', { class: 'nm' }, (a.overrides.name || (a.defaults && a.defaults.name) || a.id), h('small', null, a.id)),
          a.builtin ? (changed ? h('span', { class: 'badge' }, 'แก้ไขแล้ว') : null) : h('span', { class: 'badge ok' }, 'สัตว์ใหม่'));
      }));
  }
  function startCreate() {
    creating = true; sel = null;
    edit = { id: '', name: '', guide: newGuide(), sounds: {}, styles: { cute: { file: '', height: 1, motion: 'bouncy', dist: 8 }, real: { file: '', height: 1, motion: 'calm', dist: 8 } } };
    render();
  }

  const modelOpts = (value) => [h('option', { value: '' }, '— เลือกโมเดล —'),
    h('optgroup', { label: 'ที่มากับเกม' }, data.builtin.models.map((f) => h('option', { value: f, selected: f === value }, f))),
    h('optgroup', { label: 'ที่อัปโหลด' }, assets.filter((x) => x.kind === 'model').map((x) => h('option', { value: 'asset:' + x.filename, selected: 'asset:' + x.filename === value }, x.original_name + ' (' + x.filename.slice(0, 8) + ')')))];
  const soundOpts = (value) => [h('option', { value: '' }, '— ไม่มีเสียง —'),
    h('optgroup', { label: 'ชื่อที่เกมอ้างอยู่' }, [...new Set(data.animals.flatMap((a) => Object.values((a.defaults && a.defaults.sounds) || {})))].map((f) => h('option', { value: f, selected: f === value }, f))),
    h('optgroup', { label: 'ที่อัปโหลด' }, assets.filter((x) => x.kind === 'sound').map((x) => h('option', { value: 'asset:' + x.filename, selected: 'asset:' + x.filename === value }, x.original_name)))];

  function renderForm() {
    if (!edit) { put(formEl, h('div', { class: 'hint' }, 'ยังไม่มีสัตว์')); return; }
    const a = cur(), s = edit.styles[styleTab];
    const lab = (t, el) => h('label', null, t, el);
    const name = h('input', { value: edit.name, maxlength: 60, oninput: (e) => { edit.name = e.target.value; } });
    const idIn = creating ? h('input', { value: edit.id, placeholder: 'a-z 0-9 _ (เปลี่ยนไม่ได้)', oninput: (e) => { edit.id = e.target.value.trim(); } }) : null;
    const file = h('select', { onchange: (e) => { s.file = e.target.value; loadView(); } }, modelOpts(s.file));
    const height = h('input', { type: 'number', step: '0.05', min: 0.1, max: 8, value: s.height ?? '', oninput: (e) => { s.height = e.target.value === '' ? undefined : Number(e.target.value); slider.value = s.height || 1; viewer && viewer.setHeight(s.height); showInfo(); } });
    const slider = h('input', { type: 'range', min: 0.1, max: 4, step: 0.05, value: s.height || 1, oninput: (e) => { s.height = Number(e.target.value); height.value = s.height; viewer && viewer.setHeight(s.height); showInfo(); } });
    const dist = h('input', { type: 'number', step: '0.5', min: 2, max: 30, value: s.dist ?? '', oninput: (e) => { s.dist = e.target.value === '' ? undefined : Number(e.target.value); } });
    const turn = h('input', { type: 'number', step: '5', min: -180, max: 180, value: s.turn ?? '', placeholder: '0', oninput: (e) => { s.turn = e.target.value === '' ? undefined : Math.round(Number(e.target.value)); } });
    const motion = h('select', { onchange: (e) => { s.motion = e.target.value; viewer && viewer.setMotion(s.motion); } }, data.motions.map((m) => h('option', { value: m, selected: m === s.motion }, MOTION_LABEL[m] || m)));
    const snd = (k, label) => {
      const sel_ = h('select', { onchange: (e) => { if (e.target.value) edit.sounds[k] = e.target.value; else delete edit.sounds[k]; } }, soundOpts(edit.sounds[k]));
      return lab(label, h('div', { style: 'display:flex;gap:6px' }, sel_, h('button', { onclick: () => { const v = edit.sounds[k]; if (v) new Audio(soundUrl(v)).play().catch(() => toast('เล่นเสียงไม่ได้ (ไฟล์ยังไม่มี?)', true)); } }, '▶')));
    };
    put(formEl, 
      h('h3', { style: 'margin:0' }, creating ? 'สัตว์ใหม่' : edit.name),
      idIn ? lab('id', idIn) : null, lab('ชื่อสัตว์', name),
      h('div', { style: 'display:flex;gap:6px' }, ['cute', 'real'].map((k) => h('button', { class: k === styleTab ? 'pri' : '', onclick: () => { styleTab = k; renderForm(); loadView(); } }, 'สไตล์: ' + LABEL[k]))),
      lab('โมเดล 3D (.glb)', file), lab('ความสูงตัวสัตว์ (เมตร)', height), slider,
      lab('ระยะวางห่างผู้เล่น (เมตร)', dist), lab('หมุนตัวสัตว์ (องศา −180..180) ใช้เมื่อสัตว์หันหน้าไม่ตรงผู้เล่น (สัตว์ที่ไม่มีท่ากินน้ำ)', turn), lab('ท่าทางการเคลื่อนไหว', motion),
      h('div', { class: 'hint' }, 'ท่าที่เลือกได้คือที่มีในเกม — พฤติกรรมพิเศษ (กินน้ำ ขึ้นขอนไม้ ฯลฯ) เป็นของฉากเฉพาะที่เขียนไว้ในโค้ด'),
      snd('voice', 'เสียงสัตว์ตอนปรากฏ'), snd('call', 'เสียงร้องตอนใกล้ถึงจุด (นกนำทาง)'), snd('land', 'เสียงตอนลงเกาะ (นกนำทาง)'),
      guideSection(a),
      h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'pri', onclick: save }, 'บันทึกฉบับร่าง'),
        !creating && a && a.builtin && Object.keys(a.overrides).length ? h('button', { onclick: reset }, 'คืนค่าเดิมของเกม') : null,
        !creating && a && !a.builtin ? h('button', { class: 'danger', onclick: reset }, 'ลบสัตว์') : null),
      h('div', { class: 'hint' }, 'บันทึกแล้วยังไม่ถึงผู้เล่น — ไปแท็บ "เผยแพร่"'));
  }
  // ---------- สมุดภาคสนาม + การ์ดพลัง (พร้อมตัวอย่างการ์ดสด) ----------
  const cardAnimal = () => {                         // ข้อมูลที่แก้อยู่ → รูปแบบของ powercard.js
    const g = edit.guide, a = cur(), builtin = !creating && a && a.builtin, c = g.card;
    return { id: (a && a.id) || edit.id || 'new', no: g.no || 0, name: edit.name || '(ชื่อสัตว์)', en: g.en || '', habitat: g.habitat || 'forest', secret: !!g.secret,
      stats: { body: c.power, speed: c.speed, smart: c.brain, rare: c.rarity }, power: { name: c.special || '—', desc: c.text || '' }, fact: g.fact || '',
      img: builtin ? `/game-assets/ui/powercard/${a.id}.webp` : (g.art ? '/media/' + g.art.slice(6) : '/game-assets/ui/powercard/hekzgo_sticker.webp') };
  };
  function guideSection(a) {
    const g = edit.guide; if (!g) return h('div', { class: 'hint' }, 'สัตว์ตัวนี้ไม่มีการ์ดในสมุดภาคสนาม');
    const builtin = !creating && a && a.builtin, box = h('details', { open: true, style: 'border:1px solid var(--line);border-radius:10px;padding:8px' });
    let pc = null, found = true;
    const prev = h('div', { style: 'width:min(100%,330px);margin:14px auto 0' });
    const refresh = () => { const an = cardAnimal(), op = { found, level: { tier: 1, title: 'ตัวอย่าง', points: 0 }, logo: '/game-assets/ui/powercard/logo.webp' }; if (!pc) { pc = createPowerCard(an, op); prev.replaceChildren(pc.el); } else pc.update(an, op); };
    const lab = (t, el) => h('label', null, t, el);
    const imgs = assets.filter((x) => x.kind === 'image');
    const imgSel = (key, label) => lab(label, h('select', { onchange: (e) => { g[key] = e.target.value; refresh(); } }, h('option', { value: '' }, '— ไม่มี —'), imgs.map((x) => h('option', { value: 'asset:' + x.filename, selected: g[key] === 'asset:' + x.filename }, x.original_name))));
    const rows = [
      !builtin ? h('label', { style: 'display:flex;gap:8px;align-items:center' }, h('input', { type: 'checkbox', checked: g.enabled, onchange: (e) => { g.enabled = e.target.checked; } }), 'ให้ขึ้นในสมุดภาคสนาม (ผู้เล่นปลดล็อกการ์ดได้)') : null,
      !builtin ? lab('ประเภท', h('select', { onchange: (e) => { g.cat = e.target.value; } }, Object.entries(CAT).map(([k, t]) => h('option', { value: k, selected: k === g.cat }, t)))) : null,
      h('div', { class: 'two' }, lab('เลขที่การ์ด', h('input', { type: 'number', min: 1, max: 99, value: g.no, oninput: (e) => { g.no = Number(e.target.value) || 1; refresh(); } })), lab('ถิ่นที่อยู่', h('select', { onchange: (e) => { g.habitat = e.target.value; refresh(); } }, Object.entries(HAB).map(([k, t]) => h('option', { value: k, selected: k === g.habitat }, t))))),
      lab('ชื่ออังกฤษ', h('input', { value: g.en, maxlength: 40, oninput: (e) => { g.en = e.target.value; refresh(); } })),
      h('label', { style: 'display:flex;gap:8px;align-items:center' }, h('input', { type: 'checkbox', checked: !!g.secret, onchange: (e) => { g.secret = e.target.checked; refresh(); } }), 'สัตว์ลับ (กรอบทองประกายรุ้ง)'),
      lab('ข้อความความรู้ (ไม่เกิน 300 ตัวอักษร)', h('textarea', { rows: 3, maxlength: 300, oninput: (e) => { g.fact = e.target.value; refresh(); } }, g.fact)),
      ...POWERS.map(([k, l]) => { const v = h('span', null, g.card[k]); return lab(l, h('div', { style: 'display:flex;gap:8px;align-items:center' }, h('input', { type: 'range', min: 1, max: 5, step: 1, value: g.card[k], style: 'flex:1', oninput: (e) => { g.card[k] = Number(e.target.value); v.textContent = g.card[k]; refresh(); } }), v)); }),
      lab('ชื่อพลังพิเศษ', h('input', { value: g.card.special, maxlength: 40, oninput: (e) => { g.card.special = e.target.value; refresh(); } })),
      lab('ข้อความพลังพิเศษ', h('textarea', { rows: 2, maxlength: 160, oninput: (e) => { g.card.text = e.target.value; refresh(); } }, g.card.text)),
      !builtin ? imgSel('art', 'รูปสัตว์สำหรับการ์ดพลัง (PNG พื้นหลังโปร่งใส ตัดขอบสัตว์ ขนาดตั้งแต่ 600×600 px) — ไม่เลือก = ใช้มาสคอตแทนไปก่อน') : null,
      !builtin ? imgSel('sil', 'รูปเงาสัตว์ (ในหน้าดูการ์ดตอนยังไม่มีรูป) — ไม่เลือก = ไอคอนรอยเท้า') : null,
      !builtin ? h('div', { class: 'hint' }, 'สัตว์ใหม่ขึ้นต่อท้ายสมุด (หน้า 2 เมื่อเกิน 9 ตัว) · ยังไม่ขึ้นในโชว์อำลา · ต้องมีจุดพบสัตว์ที่เลือกสัตว์ตัวนี้ จึงจะเจอในเกม') : h('div', { class: 'hint' }, 'สัตว์ที่มากับเกมแก้ได้เฉพาะข้อความความรู้และค่าการ์ด (รูปการ์ดเป็นของเดิม)'),
    ];
    const seeBtn = h('label', { style: 'display:flex;gap:6px;align-items:center;justify-content:center;margin-top:8px;color:var(--mut);font-size:13px' }, h('input', { type: 'checkbox', onchange: (e) => { found = !e.target.checked; refresh(); } }), 'ดูแบบ "ยังไม่เจอ" (การ์ดเงา)');
    box.append(h('summary', { style: 'cursor:pointer;font-weight:600' }, '📖 สมุดภาคสนาม + การ์ดพลัง'), h('div', { class: 'form', style: 'border:0;padding:8px 0 0' }, ...rows.filter(Boolean)), prev, seeBtn, h('div', { class: 'hint', style: 'text-align:center' }, 'ตัวอย่างสด — แตะการ์ดเพื่อพลิก'));
    refresh(); return box;
  }

  function showInfo() {
    const z = viewer && viewer.state.size, s = edit && edit.styles[styleTab];
    info.textContent = z ? `ขนาดหลังปรับ: สูง ${z.h.toFixed(2)} ม. · กว้าง ${z.w.toFixed(2)} ม. · ลึก ${z.d.toFixed(2)} ม. (คนเทา = 1.7 ม.)` : (s && s.file ? 'โหลดโมเดลไม่ได้' : 'เลือกโมเดลเพื่อดูตัวอย่าง');
  }
  async function loadView() {
    if (!viewer) viewer = createViewer(viewHost);
    const s = edit && edit.styles[styleTab];
    if (!s || !s.file) { viewer.state.size = null; showInfo(); return; }
    viewer.setHeight(s.height || 1); viewer.setMotion(s.motion);
    info.textContent = 'กำลังโหลด…'; await viewer.load(modelUrl(s.file)); showInfo();
  }

  function diff() {                    // ส่งเฉพาะฟิลด์ที่ต่างจากค่าเดิมของเกม (สัตว์ที่มากับเกม)
    const a = cur(), d = a.defaults, out = {};
    if (edit.name !== d.name) out.name = edit.name;
    const snd = {}; for (const k of ['call', 'land']) if (edit.sounds[k] && edit.sounds[k] !== d.sounds[k]) snd[k] = edit.sounds[k];
    if (Object.keys(snd).length) out.sounds = snd;
    for (const st of ['cute', 'real']) {
      const t = {}; for (const k of ['file', 'height', 'dist', 'motion', 'turn']) if (edit.styles[st][k] !== undefined && edit.styles[st][k] !== (d.styles[st] || {})[k]) t[k] = edit.styles[st][k];
      if (Object.keys(t).length) (out.styles ||= {})[st] = t;
    }
    if (edit.guide && d.guide) {                         // สัตว์เดิม: ส่งเฉพาะ fact/ค่าการ์ดที่ต่างจากของเกม
      const o = {}, dg = d.guide;
      if (edit.guide.fact !== dg.fact) o.fact = edit.guide.fact;
      for (const k of ['en', 'habitat', 'secret', 'no']) if (edit.guide[k] !== dg[k]) o[k] = edit.guide[k];
      const c = {}; for (const k of ['power', 'speed', 'brain', 'rarity', 'special', 'text']) if (edit.guide.card[k] !== dg.card[k] && !(k === 'text' && edit.guide.card[k] === '' && dg.card[k] == null)) c[k] = edit.guide.card[k];
      if (Object.keys(c).length) o.card = c; if (Object.keys(o).length) out.guide = o;
    }
    return out;
  }
  async function save() {
    try {
      if (creating) { await api('POST', '/animals', { id: edit.id, name: edit.name, sounds: edit.sounds, styles: edit.styles, guide: edit.guide }); sel = edit.id; creating = false; }
      else { const a = cur(); await api('PUT', '/animals/' + sel, a.builtin ? diff() : { name: edit.name, sounds: edit.sounds, styles: edit.styles, guide: edit.guide }); }
      toast('บันทึกฉบับร่างแล้ว'); await load(true);
    } catch (e) { toast(e.message, true); }
  }
  async function reset() {
    const a = cur(); if (!confirm(a.builtin ? 'คืนค่าเดิมของเกมทั้งหมดสำหรับ ' + edit.name + '?' : 'ลบสัตว์ "' + edit.name + '" ?')) return;
    try { await api('DELETE', '/animals/' + sel + '/overrides'); toast('เรียบร้อย'); await load(true); } catch (e) { toast(e.message, true); }
  }
  function render() { renderList(); renderForm(); loadView(); }
  await load();
}
