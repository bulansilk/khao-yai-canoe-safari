import QRCode from 'qrcode';
import { api } from './api.js';
import { h, toast } from './dom.js';
import { printBoats } from './boatprint.js';

export async function boatsPage(root) {
  const box = h('div', { class: 'page', style: 'max-width:1000px' }); root.replaceChildren(box);
  async function load() {
    const d = await api('GET', '/boats'), staff = await api('GET', '/staff');
    const server = d.serverUrl || location.origin, game = d.gameUrl.replace(/\/?$/, '/');
    const qr = (url, label, name) => {
      const img = h('img', { alt: label, style: 'width:132px;height:132px;background:#fff;border-radius:8px' });
      const dl = h('a', { class: 'hint', download: name, href: '#' }, 'ดาวน์โหลด PNG');
      QRCode.toDataURL(url, { margin: 2, width: 600 }).then((u) => { img.src = u; dl.href = u; });
      return h('div', { style: 'display:grid;gap:4px;justify-items:center;text-align:center;min-width:140px' }, h('b', { style: 'font-size:13px' }, label), img, dl);
    };
    const cnt = h('input', { type: 'number', min: 1, max: 40, value: 15, style: 'width:80px' }), pre = h('input', { value: 'B', maxlength: 2, style: 'width:50px' });
    box.replaceChildren(
      h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 6px' }, '🛶 เรือและ QR'),
        h('div', { class: 'hint', style: 'line-height:1.6' }, 'แต่ละลำมี QR 2 ใบ: ',
          h('b', null, 'QR ผู้โดยสาร'), ' (ติดที่เรือ — สแกนแล้วเกมจำว่านั่งลำไหน) และ ', h('b', null, 'QR ลูกเรือ'), ' (ให้ลูกเรือเก็บไว้ — สแกนแล้วกรอกจำนวนผู้โดยสาร กดออกเรือ/ถึงท่า) · QR ลูกเรือเป็นความลับ อย่าติดให้ผู้โดยสารเห็น ถ้าหลุดกด "ออกลิงก์ลูกเรือใหม่"'),
        h('div', { style: 'margin-top:10px' }, h('button', { class: 'pri', onclick: () => printBoats(d.boats.filter((x) => x.active), game, server, staff) }, '🖨 พิมพ์สติกเกอร์หัวเรือ + บัตรแขวนสตาฟ 2 ใบ (ทุกลำที่เปิดใช้)')),
        h('div', { style: 'display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap' }, 'สร้างเรือ', pre, 'เลข 01 ถึง', cnt, 'ลำ', h('button', { class: 'pri', onclick: async () => { try { const r = await api('POST', '/boats/bulk', { count: Number(cnt.value), prefix: pre.value }); toast(r.made ? `สร้างเรือใหม่ ${r.made} ลำ` : 'มีครบแล้ว ไม่ได้สร้างเพิ่ม'); load(); } catch (e) { toast(e.message, true); } } }, 'สร้าง'))),
      h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 6px' }, '🚩 บัตรสตาฟ (สตาฟนำ / สตาฟปิดท้าย)'),
        h('div', { class: 'hint', style: 'line-height:1.6;margin-bottom:8px' }, 'สตาฟนำสแกน → ใส่จำนวนคายัค/จำนวนคน → "ออกเดินทาง" · สตาฟปิดท้ายสแกน → เห็นรอบที่อยู่บนน้ำ → นับคายัคครบแล้วกด "ถึงท่าครบ" · QR เป็นความลับ ถ้าบัตรหาย/เปลี่ยนคน กด "ออกลิงก์ใหม่" (ใบเก่าใช้ไม่ได้ทันที)'),
        h('div', { style: 'display:flex;gap:24px;flex-wrap:wrap' },
          ...[['lead', 'สตาฟนำ'], ['sweep', 'สตาฟปิดท้าย']].map(([k, t]) => h('div', { style: 'display:grid;gap:6px;justify-items:center' }, qr(server + '/staff/' + staff[k], `QR ${t} (ความลับ)`, `staff-${k}.png`),
            h('button', { onclick: async () => { if (!confirm('ออกลิงก์ใหม่ให้' + t + '? QR เก่าจะใช้ไม่ได้ทันที')) return; await api('POST', `/staff/${k}/regen`); toast('ออกลิงก์ใหม่แล้ว'); load(); } }, 'ออกลิงก์ใหม่'))))),
      h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 6px' }, '🌼 QR ประจำโซน (ติดที่หน้างาน)'),
        h('div', { class: 'hint', style: 'line-height:1.6;margin-bottom:8px' }, 'สแกนแล้วเข้าโซนนั้นตรงๆ และได้แสตมป์ของโซน · แสตมป์/คะแนนรวมกับตอนพายคายัคในมือถือเครื่องเดียวกัน · พายคายัคใช้ QR หัวเรือด้านล่าง'),
        h('div', { style: 'display:flex;gap:24px;flex-wrap:wrap' }, qr(game + '?zone=hobbit', 'QR โซนบ้านฮ็อบบิท (สวนดอกไม้)', 'zone-hobbit.png'))),
      ...d.boats.map((b) => {
        const name = h('input', { value: b.name, maxlength: 40 }), cap = h('input', { type: 'number', min: 1, max: 60, value: b.capacity, style: 'width:70px' }), act = h('input', { type: 'checkbox', checked: b.active });
        return h('div', { class: 'card', style: b.active ? '' : 'opacity:.55' },
          h('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px' }, h('b', { style: 'font-size:1.2rem' }, b.id), name, 'นั่งได้', cap, 'คน', h('label', { style: 'display:flex;gap:4px;align-items:center' }, act, 'ใช้งาน'),
            h('button', { class: 'pri', onclick: async () => { try { await api('PUT', '/boats/' + b.id, { name: name.value, capacity: Number(cap.value), active: act.checked }); toast('บันทึกแล้ว'); load(); } catch (e) { toast(e.message, true); } } }, 'บันทึก'),
            h('button', { onclick: async () => { if (!confirm('ออกลิงก์ลูกเรือใหม่สำหรับ ' + b.id + '? QR ลูกเรือเก่าจะใช้ไม่ได้ทันที')) return; await api('POST', `/boats/${b.id}/regen-token`); toast('ออกลิงก์ใหม่แล้ว'); load(); } }, 'ออกลิงก์ลูกเรือใหม่'),
            h('button', { onclick: async () => { if (!confirm('ปิดรอบที่ค้างอยู่ของ ' + b.id + ' (เรือถึงท่าแล้ว)?')) return; const r = await api('POST', `/boats/${b.id}/close-run`); toast(r.closed ? 'ปิดรอบแล้ว' : 'ไม่มีรอบค้าง'); } }, 'ปิดรอบที่ค้าง')),
          h('div', { style: 'display:flex;gap:24px;flex-wrap:wrap' }, qr(game + '?boat=' + b.id, `QR ผู้โดยสาร ${b.id} (ติดที่เรือ)`, `boat-${b.id}-passenger.png`), qr(server + '/crew/' + b.crewToken, `QR ลูกเรือ ${b.id} (ความลับ)`, `boat-${b.id}-crew.png`)));
      }));
  }
  load();
}
