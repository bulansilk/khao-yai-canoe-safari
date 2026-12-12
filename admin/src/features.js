import { api } from './api.js';
import { h, toast } from './dom.js';

export async function featuresPage(root) {
  const box = h('div', { class: 'page' }); root.replaceChildren(box);
  const d = await api('GET', '/features');
  const E = Object.fromEntries(d.defs.map((f) => [f.id, d.overrides[f.id] ?? f.default]));
  box.append(
    h('div', { class: 'card hint' }, 'ติ๊กเปิด/ปิดฟีเจอร์ของเกม แล้วกด "บันทึก" และไปแท็บ "เผยแพร่" — ผู้เล่นจะเห็นผลตอนเปิดเกมครั้งถัดไป (ไม่ต้อง deploy ใหม่) · ปิดฟีเจอร์ที่มีปัญหาได้ทันที · ถ้าเกมเปิดโดยไม่มีสัญญาณ จะใช้ค่าล่าสุดที่เก็บไว้ในเครื่อง'),
    h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 8px' }, '🎛 สวิตช์ฟีเจอร์'), h('table', null, ...d.defs.map((f) => {
      const cb = h('input', { type: 'checkbox', checked: E[f.id], style: 'width:22px;height:22px', onchange: (e) => { E[f.id] = e.target.checked; } });
      return h('tr', null, h('td', { style: 'width:40px' }, cb), h('td', null, h('b', null, f.name), f.warn ? h('div', { class: 'warn hint' }, '⚠ ' + f.warn) : null, h('div', { class: 'hint' }, 'ค่าเริ่มต้นของเกม: ' + (f.default ? 'เปิด' : 'ปิด'))));
    })),
    h('div', { class: 'hint', style: 'margin-top:10px' }, '🔒 "ล็อกชัตเตอร์เมื่อเรือเร็วกว่า 3 กม./ชม." เป็นกฎความปลอดภัย เปิดตลอดและปิดจากหน้านี้ไม่ได้ (โหมดทดสอบ ?debug=1 ข้ามให้เฉพาะตอนทดสอบ)')),
    h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'pri', onclick: async () => {
      const diff = {}; for (const f of d.defs) if (E[f.id] !== f.default) diff[f.id] = E[f.id];
      try { await api('PUT', '/features', diff); toast('บันทึกฉบับร่างแล้ว — ไปแท็บ "เผยแพร่"'); } catch (e) { toast(e.message, true); }
    } }, 'บันทึกฉบับร่าง'),
    h('button', { onclick: async () => { if (!confirm('คืนสวิตช์ทั้งหมดเป็นค่าเริ่มต้นของเกม?')) return; await api('PUT', '/features', {}); toast('คืนค่าเริ่มต้นแล้ว'); featuresPage(root); } }, 'คืนค่าเริ่มต้นทั้งหมด')));
}
