import { api } from './api.js';
import { h, toast } from './dom.js';

const ROLE = { owner: 'เจ้าของ (ทำได้ทุกอย่าง รวมเผยแพร่/จัดการผู้ใช้)', editor: 'ผู้แก้ไข (แก้ฉบับร่าง เรือ ไฟล์ — เผยแพร่ไม่ได้)', viewer: 'ผู้ดู (เห็นเฉพาะ "ภาพรวมวันนี้")' };
export async function usersPage(root, ctx) {
  const box = h('div', { class: 'page' }); root.replaceChildren(box);
  async function load() {
    const users = await api('GET', '/users');
    const e = h('input', { placeholder: 'อีเมล', type: 'email' }), n = h('input', { placeholder: 'ชื่อ (เช่น พนักงานท่าเรือ)' }), p = h('input', { placeholder: 'รหัสผ่านเริ่มต้น ≥10 ตัว', type: 'text' });
    const role = h('select', null, Object.entries(ROLE).map(([k, t]) => h('option', { value: k, selected: k === 'viewer' }, t)));
    box.replaceChildren(
      h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 6px' }, '👥 ผู้ใช้แอดมิน'), h('div', { class: 'hint' }, 'ผู้ดู = พนักงานท่าเรือที่ต้องเห็นว่าเรือไหนออก/ถึงจุดไหน แต่แก้อะไรไม่ได้ · เปลี่ยนสิทธิ์หรือลบบัญชีมีผลทันที'),
        h('table', null, h('tr', null, ['ชื่อ', 'อีเมล', 'บทบาท', ''].map((t) => h('th', null, t))), ...users.map((u) => {
          const sel = h('select', null, Object.keys(ROLE).map((k) => h('option', { value: k, selected: k === u.role }, k === 'owner' ? 'เจ้าของ' : k === 'editor' ? 'ผู้แก้ไข' : 'ผู้ดู')));
          return h('tr', null, h('td', null, u.name || '-'), h('td', null, u.email), h('td', null, sel), h('td', { style: 'white-space:nowrap' },
            h('button', { onclick: async () => { try { await api('PUT', '/users/' + u.id, { role: sel.value }); toast('บันทึกบทบาทแล้ว'); load(); } catch (x) { toast(x.message, true); } } }, 'บันทึก'),
            h('button', { onclick: async () => { const pw = prompt('ตั้งรหัสผ่านใหม่ให้ ' + u.email + ' (≥10 ตัว)'); if (!pw) return; try { await api('PUT', '/users/' + u.id, { password: pw }); toast('เปลี่ยนรหัสผ่านแล้ว'); } catch (x) { toast(x.message, true); } } }, 'ตั้งรหัสใหม่'),
            h('button', { class: 'danger', onclick: async () => { if (!confirm('ลบบัญชี ' + u.email + ' ?')) return; try { await api('DELETE', '/users/' + u.id); load(); } catch (x) { toast(x.message, true); } } }, 'ลบ')));
        }))),
      h('div', { class: 'card', style: 'display:grid;gap:8px' }, h('h3', { style: 'margin:0' }, '+ เพิ่มผู้ใช้'), e, n, p, role,
        h('button', { class: 'pri', onclick: async () => { try { await api('POST', '/users', { email: e.value, name: n.value, password: p.value, role: role.value }); toast('เพิ่มผู้ใช้แล้ว — แจ้งอีเมลและรหัสผ่านให้เขา'); load(); } catch (x) { toast(x.message, true); } } }, 'เพิ่มผู้ใช้')));
  }
  load();
}
