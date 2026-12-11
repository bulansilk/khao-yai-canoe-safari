import { api } from './api.js';
import { h, toast } from './dom.js';
const ST = { draft: 'ฉบับร่าง (ยังไม่เปิดให้ผู้เล่น)', open: 'เปิด', closed: 'ปิด' };
export async function zonesPage(root) {
  const box = h('div', { class: 'page' }); root.replaceChildren(box);
  async function load() {
    const zones = await api('GET', '/zones');
    const nid = h('input', { placeholder: 'id (a-z 0-9 _)' }), nname = h('input', { placeholder: 'ชื่อโซน' });
    box.replaceChildren(h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 6px' }, 'โซน'),
      h('div', { class: 'hint', style: 'margin-bottom:8px' }, 'จุดพบสัตว์ในโซนที่ไม่ได้ "เปิด" จะไม่ถูกเผยแพร่ให้ผู้เล่น — สร้างโซนใหม่เป็นฉบับร่างไว้ตั้งพิกัดก่อน แล้วค่อยเปิดวันเปิดตัว'),
      h('table', null, h('tr', null, ['ชื่อ', 'สถานะ', 'จำนวนจุด', ''].map((t) => h('th', null, t))), ...zones.map((z) => {
        const name = h('input', { value: z.name }), st = h('select', null, Object.entries(ST).map(([k, t]) => h('option', { value: k, selected: k === z.status }, t)));
        return h('tr', null, h('td', null, name, h('div', { class: 'hint' }, z.id)), h('td', null, st), h('td', null, z.checkpoints),
          h('td', null, h('button', { class: 'pri', onclick: async () => { try { await api('PUT', '/zones/' + z.id, { name: name.value, status: st.value }); toast('บันทึกฉบับร่างแล้ว'); load(); } catch (e) { toast(e.message, true); } } }, 'บันทึก')));
      })),
      h('div', { style: 'display:flex;gap:6px;margin-top:10px' }, nid, nname, h('button', { class: 'pri', onclick: async () => { try { await api('POST', '/zones', { id: nid.value.trim(), name: nname.value }); load(); } catch (e) { toast(e.message, true); } } }, '+ เพิ่มโซน'))));
  }
  load();
}
