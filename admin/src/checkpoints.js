import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from './api.js';
import { h, toast, put } from './dom.js';

const SCENE_LABEL = { elephant_banana: 'ช้างกินกล้วยป่า', elephant_play: 'ช้างเล่นน้ำ', takong_log: 'ตะกองบนขอนไม้', tiger_secret: 'เสือโคร่ง (จุดลับ)', macaque_family: 'ลิงกังหาเหา', gibbon_secret: 'ชะนีห้อยโหน', pier_finish: 'จุดสิ้นสุด (โชว์ AR)', hobbit_house: 'บ้านฮ็อบบิท (ทุ่งดอกไม้)' };
const ANIMAL_LABEL = { gaur: 'กระทิง', deer: 'กวางม้า', hornbill: 'นกกก', macaque: 'ลิงกัง', tiger: 'เสือโคร่ง', gibbon: 'ชะนี', takong: 'ตะกอง', elephant: 'ช้าง', elephant_calf: 'ลูกช้าง', wild_banana: 'กล้วยป่า' };
const TYPE_LABEL = { '': 'จุดปกติ', strait: 'เขตช่องแคบ (ปิดกล้อง)', finale: 'ท่าปลายทาง (โชว์อำลา)' };
const SIGN_RADIUS = 25;                 // จุดที่ล็อกด้วยป้าย: ใกล้ในระยะนี้จึงเปิดกล้องหาป้าย
const DEFAULT_VIEW = [14.43, 101.37];

export async function checkpointsPage(root, ctx) {
  let list = [], zones = [], meta = { scenes: [], animals: [], signs: [] }, sel = null, pickMode = false, isNew = false;
  const listEl = h('div', { class: 'list' }), mapEl = h('div', { id: 'map' }), formEl = h('div', { class: 'form' });
  root.replaceChildren(h('div', { class: 'cp' }, listEl, mapEl, formEl));

  const map = L.map(mapEl).setView(DEFAULT_VIEW, 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  setTimeout(() => map.invalidateSize(), 50);

  async function load(keepSel) {
    [list, meta, zones] = await Promise.all([api('GET', '/checkpoints'), api('GET', '/meta'), api('GET', '/zones')]);
    if (!keepSel || !list.find((c) => c.id === sel)) sel = list[0] ? list[0].id : null;
    render();
  }
  const cur = () => list.find((c) => c.id === sel);
  const located = (c) => Number.isFinite(c.lat) && Number.isFinite(c.lng);

  function renderList() {
    put(listEl, 
      h('div', { style: 'display:flex;gap:6px;margin-bottom:8px' }, h('button', { class: 'pri', onclick: () => { isNew = true; sel = null; renderForm(); renderMap(); } }, '+ เพิ่มจุด'), h('span', { class: 'hint', style: 'align-self:center' }, 'ลำดับ = ลำดับในรายการ')),
      ...list.map((c, i) => h('div', { class: 'row' + (c.id === sel ? ' sel' : '') + (c.enabled ? '' : ' off'), onclick: () => { sel = c.id; isNew = false; render(); if (located(c)) map.panTo([c.lat, c.lng]); } },
        h('span', { class: 'no' }, i + 1),
        h('div', { class: 'nm' }, c.name, h('small', null, (c.sign ? 'ป้าย: ' + (ANIMAL_LABEL[c.sign.id] || c.sign.id) : null) || SCENE_LABEL[c.scene] || ANIMAL_LABEL[c.animal] || TYPE_LABEL[c.type || ''] || c.id)),
        located(c) ? h('span', { class: 'badge ok' }, 'มีพิกัด') : h('span', { class: 'badge' }, 'ไม่มีพิกัด'),
        h('button', { title: 'เลื่อนขึ้น', disabled: i === 0, onclick: (e) => { e.stopPropagation(); move(i, -1); } }, '↑'),
        h('button', { title: 'เลื่อนลง', disabled: i === list.length - 1, onclick: (e) => { e.stopPropagation(); move(i, 1); } }, '↓'))));
  }
  async function move(i, d) {
    const ids = list.map((c) => c.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    try { await api('POST', '/checkpoints-order', { ids }); await load(true); } catch (e) { toast(e.message, true); }
  }

  let marker = null, circles = [];
  function renderMap() {
    layer.clearLayers(); marker = null; circles = [];
    for (const c of list.filter(located)) {
      const on = c.id === sel;
      const m = L.circleMarker([c.lat, c.lng], { radius: on ? 9 : 6, color: on ? '#6fcf8a' : '#8fa797', fillOpacity: .9, weight: on ? 3 : 1 }).addTo(layer);
      m.bindTooltip((list.indexOf(c) + 1) + '. ' + c.name, { permanent: on, direction: 'top' });
      m.on('click', () => { sel = c.id; isNew = false; render(); });
      if (on) circleSet(c);
    }
  }
  function circleSet(c) {
    circles.forEach((x) => x.remove()); circles = [];
    const r = Number(c.radius) || 30, a = Number(c.approachRadius) || 120;
    circles.push(L.circle([c.lat, c.lng], { radius: a, color: '#f2c14e', weight: 1, fillOpacity: .05, dashArray: '4' }).addTo(layer), L.circle([c.lat, c.lng], { radius: r, color: '#6fcf8a', weight: 2, fillOpacity: .15 }).addTo(layer));
  }
  map.on('click', (e) => {
    if (!pickMode) return;
    $lat.value = e.latlng.lat.toFixed(6); $lng.value = e.latlng.lng.toFixed(6); setPick(false); preview();
  });

  let $lat, $lng, pickBtn;
  function setPick(v) { pickMode = v; mapEl.style.cursor = v ? 'crosshair' : ''; if (pickBtn) { pickBtn.textContent = v ? 'คลิกบนแผนที่เพื่อวางจุด…' : '📍 เลือกพิกัดจากแผนที่'; pickBtn.classList.toggle('pri', v); } }
  function preview() {            // วาดจุด/วงชั่วคราวตามค่าในฟอร์ม ก่อนกดบันทึก
    const lat = parseFloat($lat.value), lng = parseFloat($lng.value);
    renderMap();
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const c = { lat, lng, radius: parseFloat(F.radius.value), approachRadius: parseFloat(F.approachRadius.value) };
      layer.addLayer(L.circleMarker([lat, lng], { radius: 9, color: '#fff', fillColor: '#6fcf8a', fillOpacity: 1, weight: 3 })); circleSet(c);
    }
  }

  let F = {};
  function renderForm() {
    const c = isNew ? { enabled: true } : cur();
    if (!c) { put(formEl, h('div', { class: 'hint' }, 'ยังไม่มีจุด — กด "+ เพิ่มจุด"')); return; }
    const opt = (v, t, s) => h('option', { value: v, selected: s === v }, t);
    const num = (v) => (v == null ? '' : v);
    F = {
      id: h('input', { value: c.id || '', disabled: !isNew, placeholder: 'a-z 0-9 _ (เปลี่ยนไม่ได้หลังสร้าง)' }),
      name: h('input', { value: c.name || '', maxlength: 80 }),
      lat: h('input', { value: num(c.lat), inputmode: 'decimal', placeholder: '14.4xxxx' }), lng: h('input', { value: num(c.lng), inputmode: 'decimal', placeholder: '101.3xxxx' }),
      radius: h('input', { type: 'number', value: num(c.radius ?? 30), min: 5, max: 500 }), approachRadius: h('input', { type: 'number', value: num(c.approachRadius ?? 120), min: 5, max: 1000 }),
      approachMessage: h('textarea', { rows: 2, maxlength: 200 }, c.approachMessage || ''),
      scene: h('select', null, opt('', '— ไม่มี (ใช้สัตว์ทั่วไป) —', c.scene || ''), meta.scenes.map((s) => opt(s, SCENE_LABEL[s] || s, c.scene))),
      animal: h('select', null, opt('', '— ไม่ระบุ —', c.animal || ''), meta.animals.map((s) => opt(s, ANIMAL_LABEL[s] || s, c.animal))),
      type: h('select', null, Object.entries(TYPE_LABEL).map(([k, t]) => opt(k, t, c.type || ''))),
      hFrom: h('input', { type: 'number', min: 0, max: 24, value: c.hours ? c.hours[0] : '' }), hTo: h('input', { type: 'number', min: 0, max: 24, value: c.hours ? c.hours[1] : '' }),
      chance: h('input', { type: 'number', step: '0.05', min: 0, max: 1, value: num(c.chance) }),
      fleeRadius: h('input', { type: 'number', min: 0, value: num(c.fleeRadius) }),
      sign: h('select', null, opt('', '— ไม่ใช้ป้าย —', c.sign?.id || ''), (meta.signs || []).map((s, i) => opt(s, `ป้าย ${i + 1}: ${ANIMAL_LABEL[s] || s}`, c.sign?.id))),
      ox: h('input', { type: 'number', step: '0.05', min: -10, max: 10, value: c.sign?.ox ?? 0.75 }), oz: h('input', { type: 'number', step: '0.05', min: -10, max: 10, value: c.sign?.oz ?? 0.35 }),
      sc: h('input', { type: 'number', step: '0.1', min: 0.1, max: 10, value: c.sign?.sc ?? 1 }),
      zone: h('select', null, h('option', { value: '' }, '— ไม่อยู่ในโซน —'), zones.map((z) => opt(z.id, z.name + (z.status === 'open' ? '' : ' [' + z.status + ']'), c.zone_id))),
      enabled: h('input', { type: 'checkbox', checked: c.enabled !== false }),
    };
    $lat = F.lat; $lng = F.lng;
    pickBtn = h('button', { onclick: () => setPick(!pickMode) }, '📍 เลือกพิกัดจากแผนที่');
    setPick(false);
    for (const k of ['lat', 'lng', 'radius', 'approachRadius']) F[k].addEventListener('input', preview);
    const tip = h('div', { class: 'hint' }, 'วงเขียว = ระยะ "ถึงจุด" (radius) · วงเหลือง = ระยะ "เตือนใกล้ถึง" (approachRadius)');
    const signBox = h('div', { class: 'two' }, lab('ซ้าย(-) / ขวา(+)', F.ox), lab('ยื่นออกจากป้าย', F.oz), lab('ตัวคูณขนาด (1 = ขนาดจริง)', F.sc));
    const signTip = h('div', { class: 'hint' }, `หน่วยระยะ = ความกว้างป้าย A4 (0.21 ม.) เช่น 4.3 = 0.9 ม. · ใช้ป้ายแล้วจุดนี้จะไม่ใช้ฉาก/สัตว์ด้านบน · แนะนำ radius ${SIGN_RADIUS} ม.`);
    const showSign = () => { signBox.hidden = signTip.hidden = !F.sign.value; };
    F.sign.addEventListener('change', () => { showSign(); if (F.sign.value && F.radius.value === '30') { F.radius.value = SIGN_RADIUS; preview(); } });
    showSign();
    put(formEl, 
      h('h3', { style: 'margin:0' }, isNew ? 'จุดใหม่' : c.name),
      isNew ? lab('id', F.id) : null, lab('ชื่อจุด', F.name),
      h('div', { class: 'two' }, lab('ละติจูด', F.lat), lab('ลองจิจูด', F.lng)), pickBtn,
      h('div', { class: 'two' }, lab('radius (ม.)', F.radius), lab('เตือนใกล้ถึง (ม.)', F.approachRadius)), tip,
      lab('ข้อความตอนใกล้ถึง', F.approachMessage),
      lab('โซน', F.zone), lab('ฉากที่เปิด (แม่แบบ)', F.scene), lab('สัตว์ (ถ้าไม่ใช้ฉาก)', F.animal), lab('ประเภทจุด', F.type),
      lab('ล็อกด้วยป้าย (ส่องป้ายแล้วสัตว์ยืนที่เดิม)', F.sign), signBox, signTip,
      h('div', { class: 'two' }, lab('ปรากฏตั้งแต่ชั่วโมง', F.hFrom), lab('ถึงชั่วโมง (ไม่รวม)', F.hTo)),
      h('div', { class: 'two' }, lab('โอกาสปรากฏ 0–1', F.chance), lab('ระยะหนี (ม.) ตะกอง', F.fleeRadius)),
      h('label', { style: 'display:flex;gap:8px;align-items:center' }, F.enabled, 'เปิดใช้จุดนี้'),
      h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'pri', onclick: save }, 'บันทึกฉบับร่าง'), isNew ? null : h('button', { class: 'danger', onclick: del }, 'ลบ')),
      h('div', { class: 'hint' }, 'บันทึกแล้วยังไม่ถึงผู้เล่น — ต้องไปแท็บ "เผยแพร่"'));
  }
  const lab = (t, el) => h('label', null, t, el);
  const numOrU = (el) => (el.value === '' ? undefined : Number(el.value));

  async function save() {
    const body = {
      name: F.name.value.trim(), lat: numOrU(F.lat), lng: numOrU(F.lng), radius: numOrU(F.radius), approachRadius: numOrU(F.approachRadius),
      approachMessage: F.approachMessage.value.trim() || undefined, scene: F.scene.value || undefined, animal: F.animal.value || undefined, type: F.type.value || undefined,
      hours: F.hFrom.value !== '' && F.hTo.value !== '' ? [Number(F.hFrom.value), Number(F.hTo.value)] : undefined,
      sign: F.sign.value ? { id: F.sign.value, ox: numOrU(F.ox), oz: numOrU(F.oz), sc: numOrU(F.sc) } : undefined,
      chance: numOrU(F.chance), fleeRadius: numOrU(F.fleeRadius), enabled: F.enabled.checked, zone_id: F.zone.value || null,
    };
    try {
      if (isNew) { body.id = F.id.value.trim(); await api('POST', '/checkpoints', body); sel = body.id; isNew = false; }
      else await api('PUT', '/checkpoints/' + encodeURIComponent(sel), body);
      toast('บันทึกฉบับร่างแล้ว'); await load(true);
    } catch (e) { toast(e.message, true); }
  }
  async function del() {
    if (!confirm('ลบจุด "' + cur().name + '" ?\n(ลบจากฉบับร่าง — ผู้เล่นยังเห็นจนกว่าจะเผยแพร่)')) return;
    try { await api('DELETE', '/checkpoints/' + encodeURIComponent(sel)); toast('ลบแล้ว'); sel = null; await load(); } catch (e) { toast(e.message, true); }
  }

  function render() { renderList(); renderMap(); renderForm(); }
  await load();
  const pts = list.filter(located).map((c) => [c.lat, c.lng]);
  if (pts.length) map.fitBounds(pts, { maxZoom: 16, padding: [40, 40] });
}
