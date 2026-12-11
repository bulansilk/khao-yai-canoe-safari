import { api } from './api.js';
import { h, toast } from './dom.js';

const KIND = { model: 'โมเดล 3D (.glb)', sound: 'เสียง/เพลง (.mp3 .m4a)', image: 'รูป (.png .jpg .webp)' };
const ACCEPT = { model: '.glb', sound: '.mp3,.m4a', image: '.png,.jpg,.jpeg,.webp' };
const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB');

export async function mediaPage(root) {
  const box = h('div', { class: 'page' }); root.replaceChildren(box);
  async function load() {
    const list = await api('GET', '/assets');
    const kind = h('select', null, Object.entries(KIND).map(([k, t]) => h('option', { value: k }, t)));
    const file = h('input', { type: 'file' });
    kind.addEventListener('change', () => { file.accept = ACCEPT[kind.value]; }); file.accept = ACCEPT.model;
    const up = h('button', { class: 'pri', onclick: async () => {
      const f = file.files[0]; if (!f) return toast('เลือกไฟล์ก่อน', true);
      up.disabled = true; up.textContent = 'กำลังอัปโหลด…';
      try {
        const r = await fetch(`/api/admin/assets?kind=${kind.value}&name=${encodeURIComponent(f.name)}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream', 'x-requested-with': 'kyc-admin' }, body: f });
        const j = await r.json(); if (!r.ok) throw new Error((j.details || [j.error]).join('\n'));
        toast((j.duplicate ? 'มีไฟล์นี้อยู่แล้ว' : 'อัปโหลดแล้ว') + (j.warnings.length ? '\n⚠ ' + j.warnings.join('\n⚠ ') : '')); load();
      } catch (e) { toast(e.message, true); up.disabled = false; up.textContent = 'อัปโหลด'; }
    } }, 'อัปโหลด');
    box.replaceChildren(
      h('div', { class: 'card', style: 'display:grid;gap:8px' }, h('h3', { style: 'margin:0' }, 'คลังไฟล์สื่อ'), h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, kind, file, up),
        h('div', { class: 'hint' }, 'ตรวจเนื้อไฟล์จริงก่อนรับ (GLB ต้องสมบูรณ์ ไม่อ้างไฟล์ภายนอก) · โมเดลแนะนำไม่เกิน 8 MB / 60,000 สามเหลี่ยมสำหรับมือถือ · เสียงไม่เกิน 6 MB')),
      h('div', { class: 'card' }, h('table', null, h('tr', null, ['ชนิด', 'ไฟล์', 'ขนาด', 'รายละเอียด', 'ตัวอย่าง', ''].map((t) => h('th', null, t))),
        ...list.map((a) => h('tr', null, h('td', null, { model: '3D', sound: 'เสียง', image: 'รูป' }[a.kind]), h('td', null, a.original_name, h('div', { class: 'hint' }, a.filename)), h('td', null, kb(a.bytes)),
          h('td', null, a.kind === 'model' ? `${(a.info.triangles || 0).toLocaleString()} สามเหลี่ยม · ${a.info.textures || 0} ผิว` : '', ...((a.info.warnings || []).map((w) => h('div', { class: 'warn hint' }, '⚠ ' + w)))),
          h('td', null, a.kind === 'sound' ? h('audio', { controls: true, preload: 'none', src: '/media/' + a.filename, style: 'height:30px;width:180px' }) : a.kind === 'image' ? h('img', { src: '/media/' + a.filename, style: 'height:40px' }) : null),
          h('td', null, h('button', { class: 'danger', onclick: async () => { if (!confirm('ลบ ' + a.original_name + ' ?')) return; try { await api('DELETE', '/assets/' + a.filename); load(); } catch (e) { toast(e.message, true); } } }, 'ลบ')))))));
  }
  load();
}
