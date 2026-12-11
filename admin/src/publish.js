import { api } from './api.js';
import { h, toast } from './dom.js';

export async function publishPage(root, ctx) {
  const owner = ctx.me.role === 'owner';
  const box = h('div', { class: 'page' });
  root.replaceChildren(box);
  async function load() {
    const [d, versions] = await Promise.all([api('GET', '/draft'), api('GET', '/versions')]);
    const note = h('input', { placeholder: 'หมายเหตุการเผยแพร่ (เช่น ย้ายพิกัดจุดเสือ)', maxlength: 300, style: 'width:100%' });
    const blocked = d.errors.length > 0;
    box.replaceChildren(
      h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'สถานะฉบับร่าง'),
        h('div', null, 'ที่ผู้เล่นใช้อยู่: ', d.liveVersion ? 'เวอร์ชัน ' + d.liveVersion : 'ยังไม่เคยเผยแพร่ (เกมใช้ค่าฝังในโค้ด)'),
        h('div', null, d.changed ? '● มีการเปลี่ยนแปลงที่ยังไม่เผยแพร่' : '✓ ตรงกับที่เผยแพร่แล้ว'),
        d.errors.length ? h('div', null, h('b', { class: 'err' }, 'ต้องแก้ก่อนเผยแพร่:'), h('ul', { class: 'err' }, d.errors.map((e) => h('li', null, e)))) : null,
        d.warnings.length ? h('div', null, h('b', { class: 'warn' }, 'คำเตือน (เผยแพร่ได้):'), h('ul', { class: 'warn' }, d.warnings.map((e) => h('li', null, e)))) : null,
        owner ? h('div', { style: 'display:grid;gap:8px;margin-top:12px' }, note,
          h('button', { class: 'pri', disabled: blocked || !d.changed, onclick: async () => {
            if (!confirm('เผยแพร่ให้ผู้เล่นทุกคน? (เกมจะใช้ค่าใหม่ตอนเปิดครั้งถัดไป)')) return;
            try { const r = await api('POST', '/publish', { note: note.value }); toast('เผยแพร่เวอร์ชัน ' + r.version + ' แล้ว'); load(); } catch (e) { toast(e.body && e.body.errors ? e.body.errors.join('\n') : e.message, true); }
          } }, 'เผยแพร่')) : h('div', { class: 'hint', style: 'margin-top:10px' }, 'เฉพาะเจ้าของเผยแพร่ได้ — ผู้แก้ไขแก้ฉบับร่างได้อย่างเดียว')),
      h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, 'ประวัติเวอร์ชัน'),
        h('table', null, h('tr', null, ['เวอร์ชัน', 'เวลา', 'โดย', 'หมายเหตุ', ''].map((t) => h('th', null, t))),
          versions.map((v) => h('tr', null, h('td', null, v.version + (v.version === d.liveVersion ? ' (ใช้อยู่)' : '')), h('td', null, new Date(v.created_at).toLocaleString('th-TH')), h('td', null, v.by || '-'), h('td', null, v.note),
            h('td', null, owner && v.version !== d.liveVersion ? h('button', { onclick: async () => {
              if (!confirm('ย้อนกลับไปใช้เวอร์ชัน ' + v.version + '? (จะออกเป็นเลขเวอร์ชันใหม่ ฉบับร่างไม่ถูกแตะ)')) return;
              try { const r = await api('POST', `/versions/${v.version}/rollback`); toast('ย้อนกลับแล้ว → เวอร์ชัน ' + r.version); load(); } catch (e) { toast(e.message, true); }
            } }, 'ย้อนกลับ') : null))))));
  }
  load();
}
