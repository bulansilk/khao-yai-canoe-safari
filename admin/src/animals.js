import { api } from './api.js';
import { h, toast, put } from './dom.js';
import { createViewer } from './viewer.js';

const LABEL = { cute: 'น่ารัก', real: 'สมจริง' };
const MOTION_LABEL = { still: 'นิ่ง (ตัวสัตว์ขยับเอง)', bouncy: 'โยกตัว + กระโดดดึ๋ง (น่ารัก)', calm: 'นิ่งสงบ หันหัวช้าๆ (สมจริง)' };
const modelUrl = (v) => (v && v.startsWith('asset:') ? '/media/' + v.slice(6) : '/game-assets/models/' + v);
const soundUrl = (v) => (v && v.startsWith('asset:') ? '/media/' + v.slice(6) : '/game-assets/sounds/' + v);
const clone = (o) => JSON.parse(JSON.stringify(o));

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
    edit = { id: '', name: '', sounds: {}, styles: { cute: { file: '', height: 1, motion: 'bouncy', dist: 8 }, real: { file: '', height: 1, motion: 'calm', dist: 8 } } };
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
      lab('ระยะวางห่างผู้เล่น (เมตร)', dist), lab('ท่าทางการเคลื่อนไหว', motion),
      h('div', { class: 'hint' }, 'ท่าที่เลือกได้คือที่มีในเกม — พฤติกรรมพิเศษ (กินน้ำ ขึ้นขอนไม้ ฯลฯ) เป็นของฉากเฉพาะที่เขียนไว้ในโค้ด'),
      snd('call', 'เสียงร้อง'), snd('land', 'เสียงตอนลงเกาะ'),
      h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'pri', onclick: save }, 'บันทึกฉบับร่าง'),
        !creating && a && a.builtin && Object.keys(a.overrides).length ? h('button', { onclick: reset }, 'คืนค่าเดิมของเกม') : null,
        !creating && a && !a.builtin ? h('button', { class: 'danger', onclick: reset }, 'ลบสัตว์') : null),
      h('div', { class: 'hint' }, 'บันทึกแล้วยังไม่ถึงผู้เล่น — ไปแท็บ "เผยแพร่"'));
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
      const t = {}; for (const k of ['file', 'height', 'dist', 'motion']) if (edit.styles[st][k] !== undefined && edit.styles[st][k] !== (d.styles[st] || {})[k]) t[k] = edit.styles[st][k];
      if (Object.keys(t).length) (out.styles ||= {})[st] = t;
    }
    return out;
  }
  async function save() {
    try {
      if (creating) { await api('POST', '/animals', { id: edit.id, name: edit.name, sounds: edit.sounds, styles: edit.styles }); sel = edit.id; creating = false; }
      else { const a = cur(); await api('PUT', '/animals/' + sel, a.builtin ? diff() : { name: edit.name, sounds: edit.sounds, styles: edit.styles }); }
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
