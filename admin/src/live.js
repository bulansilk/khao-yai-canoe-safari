import { api } from './api.js';
import { h } from './dom.js';

const hm = (t) => (t ? new Date(t).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }) : '-');
const ago = (t) => { if (!t) return '-'; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'เมื่อสักครู่' : m < 60 ? m + ' นาทีที่แล้ว' : Math.floor(m / 60) + ' ชม. ' + (m % 60) + ' นาทีที่แล้ว'; };

export async function livePage(root) {
  const box = h('div', { class: 'page', style: 'max-width:1000px' }); root.replaceChildren(box);
  let date = '', timer = null;
  async function load() {
    if (!box.isConnected) { clearInterval(timer); return; }
    const d = await api('GET', '/live' + (date ? '?date=' + date : ''));
    date = d.date;
    const dateIn = h('input', { type: 'date', value: d.date, onchange: (e) => { date = e.target.value; load(); } });
    const S = d.summary, card = (n, t, sub) => h('div', { class: 'card', style: 'text-align:center' }, h('div', { style: 'font-size:2rem;font-weight:700;color:var(--acc)' }, n == null ? '-' : n), h('div', null, t), sub ? h('div', { class: 'hint' }, sub) : null);
    const cpHeads = d.checkpoints;
    const strip = (b) => h('div', { style: 'display:flex;gap:3px;flex-wrap:wrap' }, ...cpHeads.map((c, i) => h('span', { title: c.name, style: `width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;border:2px solid ${b.reached.includes(c.id) ? 'var(--acc)' : 'var(--line)'};background:${b.reached.includes(c.id) ? 'var(--acc)' : 'transparent'};color:${b.reached.includes(c.id) ? '#06210f' : 'var(--mut)'}` }, i + 1)));
    const boatRows = d.boats.length ? d.boats.map((b) => h('tr', null,
      h('td', null, h('b', null, b.id), h('div', { class: 'hint' }, b.name)),
      h('td', null, b.state === 'out' ? h('span', { class: 'badge ok' }, 'อยู่บนน้ำ') : h('span', { class: 'badge' }, 'อยู่ที่ท่า' + (b.runsToday ? ` (ออกมา ${b.runsToday} รอบ)` : ''))),
      h('td', null, b.run ? hm(b.run.departedAt) : '-'), h('td', null, b.run ? b.run.passengers + ' คน' : b.passengersToday ? 'วันนี้ ' + b.passengersToday + ' คน' : '-'),
      h('td', null, b.phones + ' เครื่อง' + (b.finished ? ` (จบทริป ${b.finished})` : '')), h('td', null, strip(b)),
      h('td', null, b.last ? h('span', null, b.last.name, h('div', { class: 'hint' }, ago(b.lastAt))) : b.phones ? h('span', { class: 'hint' }, 'ยังไม่ถึงจุดแรก') : '-')))
      : [h('tr', null, h('td', { colspan: 7, class: 'hint' }, 'ยังไม่มีเรือออกหรือมือถือส่งข้อมูลในวันนี้'))];
    box.replaceChildren(
      h('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, h('h2', { style: 'margin:0' }, 'ภาพรวม' + (d.isToday ? 'วันนี้' : 'ย้อนหลัง')), dateIn, h('span', { class: 'hint' }, d.isToday ? 'อัปเดตอัตโนมัติทุก 30 วินาที · ล่าสุด ' + hm(d.now) : 'ดูย้อนหลัง'), h('button', { onclick: load }, '↻ รีเฟรช')),
      h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px' },
        card(S.boatsOut, 'เรือที่ออกอยู่ตอนนี้', d.isToday ? null : '(เฉพาะวันนี้)'), card(S.boatsRanToday, 'เรือที่ออกวันนี้', S.runsToday + ' รอบ'), card(S.passengersOut, 'ผู้โดยสารบนน้ำตอนนี้', 'จากที่ลูกเรือกรอก'), card(S.passengersToday, 'ผู้โดยสารทั้งวัน', 'จากที่ลูกเรือกรอก'),
        card(S.phonesActive, 'มือถือที่กำลังเล่น', 'ส่งสัญญาณใน 15 นาที'), card(S.phonesToday, 'มือถือที่เล่นทั้งวัน', 'เฉพาะคนที่ยินยอม')),
      (d.trips && d.trips.length) ? h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 8px' }, 'รอบทริปวันนี้ (สตาฟนำ/ปิดท้าย)'),
        h('table', null, h('tr', null, ['ออกเมื่อ', 'คายัค', 'คน', 'สถานะ', 'ถึงท่า', 'ปิดโดย', ''].map((x) => h('th', null, x))),
          ...d.trips.map((t) => h('tr', null, h('td', null, hm(t.startedAt)), h('td', null, t.kayaks + ' ลำ'), h('td', null, t.people + ' คน'),
            h('td', null, t.returnedAt ? h('span', { class: 'badge' }, 'ถึงท่าแล้ว') : h('span', { class: 'badge ok' }, 'อยู่บนน้ำ')), h('td', null, hm(t.returnedAt)),
            h('td', null, { lead: 'สตาฟนำ', sweep: 'สตาฟปิดท้าย', admin: 'แอดมิน', auto: 'ระบบ (ลืมกด)' }[t.closedBy] || ''),
            h('td', null, t.returnedAt ? '' : h('button', { onclick: async () => { if (!confirm('ปิดรอบนี้ (ถึงท่าแล้ว)?')) return; await api('POST', `/trips/${t.id}/close`); load(); } }, 'ปิดรอบ')))))) : document.createTextNode(''),
      h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 8px' }, 'แต่ละลำถึงจุดไหน'),
        h('div', { class: 'hint', style: 'margin-bottom:8px' }, 'วงกลมเรียงตามลำดับจุด (เขียว = มีมือถือในเรือลำนั้นไปถึงแล้ว) · เห็น "จุดล่าสุดที่ไปถึง" ไม่ใช่ตำแหน่งปัจจุบัน เพราะกลางป่าสัญญาณขาดๆ หายๆ'),
        h('div', { style: 'overflow-x:auto' }, h('table', null, h('tr', null, ['เรือ', 'สถานะ', 'ออกเมื่อ', 'ผู้โดยสาร', 'มือถือที่เล่น', 'ถึงจุด', 'ล่าสุด'].map((t) => h('th', null, t))),
          ...boatRows)),
        d.unassigned.phones ? h('div', { class: 'hint', style: 'margin-top:8px' }, `มีมือถือ ${d.unassigned.phones} เครื่องที่ไม่ได้สแกน QR เรือ (ไม่ทราบว่าอยู่ลำไหน)`) : null),
      h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 8px' }, 'จำนวนเรือที่ผ่านแต่ละจุด'), h('table', null, ...d.byCheckpoint.map((c, i) => h('tr', null, h('td', { style: 'width:30px' }, i + 1), h('td', null, c.name), h('td', null, h('div', { style: `height:12px;border-radius:6px;background:var(--acc);width:${Math.max(2, c.boats * 40)}px;max-width:100%` })), h('td', null, c.boats + ' ลำ'))))),
      h('div', { class: 'hint' }, 'ข้อมูลมือถือเป็นแบบนิรนาม (ไม่มีชื่อ/พิกัด/รูป) เฉพาะผู้เล่นที่ติ๊กยินยอม และลบอัตโนมัติเมื่อเกิน 90 วัน · จำนวนผู้โดยสารมาจากที่ลูกเรือกรอกเอง ไม่ใช่จากมือถือ'));
  }
  await load();
  timer = setInterval(() => { if (document.visibilityState === 'visible' && box.isConnected) load().catch(() => {}); }, 30000);
}
