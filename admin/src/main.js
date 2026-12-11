import { api } from './api.js';
import { h, $, toast } from './dom.js';
import { checkpointsPage } from './checkpoints.js';
import { publishPage } from './publish.js';
import { animalsPage } from './animals.js';
import { mediaPage } from './media.js';
import { itemsPage } from './items.js';
import { zonesPage } from './zones.js';
import { guidePage } from './guide.js';
import { overviewPage } from './overview.js';
import { scoringPage } from './scoring.js';

const app = $('#app');
let me = null;

async function boot() {
  try { me = await api('GET', '/auth/me'); } catch { me = null; }
  me ? shell('overview') : loginView();
}

function loginView() {
  const email = h('input', { type: 'email', placeholder: 'อีเมล', autocomplete: 'username' });
  const pw = h('input', { type: 'password', placeholder: 'รหัสผ่าน', autocomplete: 'current-password' });
  const msg = h('div', { class: 'err' });
  const go = async () => {
    msg.textContent = '';
    try { await api('POST', '/auth/login', { email: email.value, password: pw.value }); await boot(); }
    catch (e) { msg.textContent = e.status === 429 ? 'ลองผิดหลายครั้ง รอสักครู่แล้วลองใหม่' : 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'; }
  };
  pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  app.replaceChildren(h('div', { class: 'login' }, h('h2', null, 'แอดมิน Khaoyai Canoe Safari'), email, pw, h('button', { class: 'pri', onclick: go }, 'เข้าสู่ระบบ'), msg));
}

let dirtyHint = null;
function shell(tab) {
  const body = h('div');
  const tabs = [['overview', 'ภาพรวมเกม'], ['checkpoints', 'จุดพบสัตว์ + แผนที่'], ['animals', 'สัตว์'], ['scoring', 'คะแนน/ภารกิจ'], ['items', 'ไอเทม/แสตมป์'], ['zones', 'โซน'], ['media', 'คลังไฟล์'], ['publish', 'เผยแพร่'], ['guide', 'คู่มือ']];
  const pages = { checkpoints: checkpointsPage, animals: animalsPage, items: itemsPage, zones: zonesPage, media: mediaPage, publish: publishPage, guide: guidePage, overview: overviewPage, scoring: scoringPage };
  const nav = h('nav', null, tabs.map(([k, t]) => h('button', { class: k === tab ? 'on' : '', onclick: () => shell(k) }, t)));
  const out = h('button', { onclick: async () => { await api('POST', '/auth/logout'); me = null; loginView(); } }, 'ออก');
  app.replaceChildren(h('div', { class: 'top' }, h('b', null, '🛶 Khaoyai Canoe Safari'), nav, h('span', { class: 'hint' }, `${me.name || ''} (${me.role === 'owner' ? 'เจ้าของ' : 'ผู้แก้ไข'})`), out), body);
  pages[tab](body, { me, toast, goPublish: () => shell('publish') });
}
boot();
