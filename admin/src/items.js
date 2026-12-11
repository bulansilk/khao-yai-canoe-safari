import { api } from './api.js';
import { h, toast } from './dom.js';

const SECTIONS = [['reward', 'ของสะสมจากเส้นทาง'], ['zoneItem', 'ไอเทมพิเศษประจำโซน'], ['stamp', 'แสตมป์']];
const imgUrl = (v) => (!v ? '' : v.startsWith('asset:') ? '/media/' + v.slice(6) : '/game-assets/ui/' + v + '.png');

export async function itemsPage(root) {
  const box = h('div', { class: 'page' }); root.replaceChildren(box);
  async function load() {
    const [items, assets, an] = await Promise.all([api('GET', '/items'), api('GET', '/assets'), api('GET', '/animals')]);
    const ui = an.builtin.ui, uploaded = assets.filter((a) => a.kind === 'image');
    const imgSel = (value, onchange) => h('select', { onchange }, h('option', { value: '' }, '— เลือกรูป —'),
      h('optgroup', { label: 'ที่มากับเกม' }, ui.map((f) => h('option', { value: f, selected: f === value }, f))),
      h('optgroup', { label: 'ที่อัปโหลด' }, uploaded.map((a) => h('option', { value: 'asset:' + a.filename, selected: 'asset:' + a.filename === value }, a.original_name))));
    box.replaceChildren(...SECTIONS.map(([kind, title]) => {
      const rows = items.filter((i) => i.kind === kind);
      const draft = (x) => ({ name: x.name, img: x.img, zone: x.zone });
      const line = (it) => {
        const v = draft(it);
        const thumb = h('img', { src: imgUrl(v.img), style: 'height:38px;width:38px;object-fit:contain' });
        const mv = (d) => async () => { const ids = rows.map((r) => r.id); const i = ids.indexOf(it.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; try { await api('POST', '/items-order', { kind, ids }); load(); } catch (e) { toast(e.message, true); } };
        const i = rows.indexOf(it);
        return h('tr', null, h('td', null, thumb), h('td', null, h('input', { value: v.name, oninput: (e) => { v.name = e.target.value; } }), h('div', { class: 'hint' }, it.id)),
          h('td', null, imgSel(v.img, (e) => { v.img = e.target.value; thumb.src = imgUrl(v.img); })),
          kind === 'zoneItem' ? h('td', null, h('input', { value: v.zone || '', placeholder: 'โซน', oninput: (e) => { v.zone = e.target.value; } })) : null,
          h('td', { style: 'white-space:nowrap' }, h('button', { disabled: i === 0, onclick: mv(-1) }, '↑'), h('button', { disabled: i === rows.length - 1, onclick: mv(1) }, '↓'),
            h('button', { class: 'pri', onclick: async () => { try { await api('PUT', `/items/${kind}/${it.id}`, v); toast('บันทึกฉบับร่างแล้ว'); } catch (e) { toast(e.message, true); } } }, 'บันทึก'),
            h('button', { class: 'danger', onclick: async () => { if (!confirm('ลบ "' + it.name + '" ?')) return; try { await api('DELETE', `/items/${kind}/${it.id}`); load(); } catch (e) { toast(e.message, true); } } }, 'ลบ')));
      };
      const nid = h('input', { placeholder: 'id (a-z 0-9 _)', style: 'width:140px' }), nname = h('input', { placeholder: 'ชื่อ' }); let nimg = '';
      const add = h('div', { style: 'display:flex;gap:6px;margin-top:10px;flex-wrap:wrap' }, nid, nname, imgSel('', (e) => { nimg = e.target.value; }),
        h('button', { class: 'pri', onclick: async () => { try { await api('POST', '/items', { kind, id: nid.value.trim(), name: nname.value, img: nimg }); load(); } catch (e) { toast(e.message, true); } } }, '+ เพิ่ม'));
      return h('div', { class: 'card' }, h('h3', { style: 'margin:0 0 6px' }, title), h('table', null, ...rows.map(line)), add);
    }), h('div', { class: 'hint' }, 'บันทึกแล้วยังไม่ถึงผู้เล่น — ไปแท็บ "เผยแพร่" · วิธีได้ไอเทม/แสตมป์ (ผูกกับจุดไหน) ยังกำหนดในโค้ดเกม'));
  }
  load();
}
