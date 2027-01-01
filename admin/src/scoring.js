import QRCode from 'qrcode';
import { api } from './api.js';
import { h, toast } from './dom.js';

const POINT_FIELDS = [
  ['photo.1', 'ถ่ายได้ ★ (แต้มต่อรูป)', 0, 1000], ['photo.2', 'ถ่ายได้ ★★', 0, 1000], ['photo.3', 'ถ่ายได้ ★★★ (ภาพหายาก)', 0, 1000],
  ['rareBonus', 'โบนัสภาพหายาก (เพิ่มจาก ★★★)', 0, 1000], ['newSpecies', 'ค้นพบสัตว์ชนิดใหม่ (ครั้งแรก)', 0, 1000], ['newSecret', 'ค้นพบสัตว์ลับ (เสือ/ชะนี ครั้งแรก)', 0, 1000],
  ['arrive', 'ถึงจุดเช็คพอยต์ (ต่อจุด ครั้งแรกของทริป)', 0, 1000], ['finish', 'จบทริป (ดูโชว์อำลาจบ)', 0, 2000], ['groupPhoto', 'ถ่ายรูปหมู่ในโชว์อำลา', 0, 1000],
  ['mission', 'ภารกิจสำเร็จ 1 ข้อ', 0, 1000], ['missionAll', 'โบนัสทำภารกิจครบทุกข้อ', 0, 2000], ['claim', 'สแกน QR โซนอื่น (ครั้งแรกของแต่ละโซน)', 0, 1000],
];
const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const clone = (o) => JSON.parse(JSON.stringify(o));

export async function scoringPage(root) {
  const box = h('div', { class: 'page' }); root.replaceChildren(box);
  const data = await api('GET', '/scoring');
  const D = data.defaults, O = data.overrides || {};
  // ค่าที่แก้ได้ = ค่าเดิม + ค่าที่เคยแก้ไว้
  const E = { points: clone(D.points), levels: D.levels.map((l, i) => ({ ...l, ...((O.levels || [])[i] || {}) })), missions: {}, badges: {} };
  for (const [k, v] of Object.entries(O.points || {})) { if (k === 'photo') Object.assign(E.points.photo, v); else E.points[k] = v; }
  for (const m of D.missions) E.missions[m.id] = { enabled: true, goal: m.goal, ...((O.missions || {})[m.id] || {}) };
  for (const b of D.badges) E.badges[b.id] = { enabled: true, ...((O.badges || {})[b.id] || {}) };

  const num = (v, on, step = 1) => h('input', { type: 'number', value: v, step, style: 'width:90px', oninput: (e) => on(e.target.value === '' ? NaN : Number(e.target.value)) });
  const pointRow = ([path, label]) => {
    const keys = path.split('.'); const set = (v) => { if (keys.length === 2) E.points[keys[0]][keys[1]] = v; else E.points[keys[0]] = v; };
    return h('tr', null, h('td', null, label), h('td', null, num(get(E.points, path), set)), h('td', { class: 'hint' }, 'ค่าเดิม ' + get(D.points, path)));
  };
  const pct = (get_, set_, label) => h('tr', null, h('td', null, label), h('td', null, num(Math.round(get_() * 100), (v) => set_(v / 100))), h('td', { class: 'hint' }, 'เป็น % · ค่าเดิม ' + Math.round(get_(true) * 100) + '%'));

  const missionRows = D.missions.map((m) => {
    const st = E.missions[m.id], hasN = m.name.includes('{n}');
    return h('tr', null, h('td', null, h('input', { type: 'checkbox', checked: st.enabled, onchange: (e) => { st.enabled = e.target.checked; } })),
      h('td', null, m.icon + ' ' + m.name.replace('{n}', '…'), h('div', { class: 'hint' }, 'กลุ่ม ' + m.group)),
      h('td', null, hasN ? num(st.goal, (v) => { st.goal = v; }) : h('span', { class: 'hint' }, '—')), h('td', { class: 'hint' }, hasN ? 'ค่าเดิม ' + m.goal : ''));
  });
  const badgeRows = D.badges.map((b) => { const st = E.badges[b.id]; return h('tr', null, h('td', null, h('input', { type: 'checkbox', checked: st.enabled, onchange: (e) => { st.enabled = e.target.checked; } })), h('td', null, b.icon + ' ' + b.name), h('td', { class: 'hint' }, b.how)); });

  const diff = () => {
    const out = {}, pts = {};
    for (const [path] of POINT_FIELDS) { const v = get(E.points, path), d = get(D.points, path); if (v !== d) { const k = path.split('.'); if (k.length === 2) (pts.photo ||= {})[k[1]] = v; else pts[k[0]] = v; } }
    if (E.points.featherChance !== D.points.featherChance) pts.featherChance = E.points.featherChance;
    if (JSON.stringify(E.points.repeat) !== JSON.stringify(D.points.repeat)) pts.repeat = E.points.repeat;
    if (Object.keys(pts).length) out.points = pts;
    if (E.levels.some((l, i) => l.at !== D.levels[i].at || l.name !== D.levels[i].name)) out.levels = E.levels.map((l) => ({ at: l.at, name: l.name }));
    const ms = {}; for (const m of D.missions) { const e = E.missions[m.id], o = {}; if (!e.enabled) o.enabled = false; if (e.goal !== m.goal) o.goal = e.goal; if (Object.keys(o).length) ms[m.id] = o; }
    if (Object.keys(ms).length) out.missions = ms;
    const bs = {}; for (const b of D.badges) if (!E.badges[b.id].enabled) bs[b.id] = { enabled: false };
    if (Object.keys(bs).length) out.badges = bs;
    return out;
  };

  const qrCards = D.claims.map((c) => {
    const url = data.gameUrl.replace(/\/?$/, '/') + '?claim=' + c.code;
    const img = h('img', { alt: 'QR ' + c.name, style: 'width:150px;height:150px;background:#fff;border-radius:8px' });
    QRCode.toDataURL(url, { margin: 2, width: 600 }).then((d) => { img.src = d; dl.href = d; });
    const dl = h('a', { download: `qr-${c.code}.png`, href: '#', class: 'hint' }, 'ดาวน์โหลด PNG (พิมพ์ติดที่หน้างาน)');
    return h('div', { class: 'card', style: 'display:grid;gap:6px;justify-items:center;text-align:center' }, h('b', null, c.name), img, h('code', { style: 'font-size:11px;word-break:break-all' }, url), dl,
      h('div', { class: 'hint' }, 'ได้: ' + c.items.join(', ') + ' + ' + E.points.claim + ' แต้ม'));
  });

  box.append(
    h('div', { class: 'card hint' }, 'ตัวเลขทั้งหมดบนหน้านี้คือกติกาที่เกมใช้ — ไม่แก้ = ใช้ค่าเดิมของเกม · บันทึกแล้วต้อง "เผยแพร่" ผู้เล่นจึงเห็น · ผู้เล่นที่แต้มสะสมไว้แล้วจะไม่ถูกคิดย้อนหลัง ระดับจะคำนวณใหม่ตามเกณฑ์ใหม่'),
    h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 8px' }, '⭐ แต้ม'), h('table', null,
      ...POINT_FIELDS.map(pointRow),
      pct((d) => (d ? D.points.featherChance : E.points.featherChance), (v) => { E.points.featherChance = v; }, 'โอกาสได้ "ขนนกกกทอง" เมื่อได้ภาพหายาก'),
      pct((d) => (d ? D.points.repeat[1] : E.points.repeat[1]), (v) => { E.points.repeat[1] = v; }, 'ถ่ายชนิดเดิมซ้ำครั้งที่ 2 ได้กี่ % ของแต้ม'),
      pct((d) => (d ? D.points.repeat[2] : E.points.repeat[2]), (v) => { E.points.repeat[2] = v; }, 'ถ่ายชนิดเดิมซ้ำครั้งที่ 3 เป็นต้นไป ได้กี่ % ของแต้ม'))),
    h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 8px' }, '🏆 ระดับนักสำรวจ'), h('table', null, h('tr', null, ['ระดับ', 'ชื่อ', 'ต้องมีแต้มสะสม'].map((t) => h('th', null, t))),
      ...E.levels.map((l, i) => h('tr', null, h('td', null, l.n), h('td', null, h('input', { value: l.name, maxlength: 30, oninput: (e) => { l.name = e.target.value; } })),
        h('td', null, i === 0 ? h('span', { class: 'hint' }, '0 (เริ่มต้น)') : num(l.at, (v) => { l.at = v; })))))),
    h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 8px' }, '🎯 ภารกิจประจำทริป (สุ่ม 5 ข้อจากที่เปิดไว้ — ต้องเปิดอย่างน้อย 5 ข้อ)'), h('table', null, h('tr', null, ['เปิด', 'ภารกิจ', 'เป้าหมาย', ''].map((t) => h('th', null, t))), ...missionRows)),
    h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 8px' }, '🏅 ตราสัญลักษณ์ (ติ๊กออก = ปิดตรานั้น ไม่แจก)'), h('table', null, ...badgeRows)),
    h('div', { style: 'display:flex;gap:8px;position:sticky;bottom:0;background:var(--bg);padding:8px 0' },
      h('button', { class: 'pri', onclick: async () => { try { await api('PUT', '/scoring', diff()); toast('บันทึกฉบับร่างแล้ว — ไปแท็บ "เผยแพร่"'); } catch (e) { toast(e.message, true); } } }, 'บันทึกฉบับร่าง'),
      h('button', { onclick: async () => { if (!confirm('คืนค่าเดิมของเกมทั้งหมด (คะแนน ระดับ ภารกิจ ตรา)?')) return; try { await api('PUT', '/scoring', {}); toast('คืนค่าเดิมแล้ว'); scoringPage(root); } catch (e) { toast(e.message, true); } } }, 'คืนค่าเดิมของเกมทั้งหมด')),
    h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 4px' }, '📍 QR ของโซนอื่น (ไอเทม/แสตมป์)'),
      h('div', { class: 'hint', style: 'margin-bottom:10px' }, 'พิมพ์ QR ไปติดที่โซนนั้น (คาเฟ่ที่เคาน์เตอร์ มินิซูที่ป้ายทางเข้า ฯลฯ) ผู้เล่นสแกนแล้วเกมเปิดและได้ไอเทม+แสตมป์ของโซนนั้นทันที (แต่ละโซนรับได้ครั้งเดียวต่อมือถือ) · ครบ 5 โซนรวมคายัคได้แสตมป์ "เที่ยวครบทุกโซน"'),
      h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px' }, ...qrCards)));
}
