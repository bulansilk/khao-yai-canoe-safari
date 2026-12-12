import { api } from './api.js';
import { h, $, toast } from './dom.js';
import { checkpointsPage } from './checkpoints.js';
import { publishPage } from './publish.js';
import { animalsPage } from './animals.js';
import { mediaPage } from './media.js';
import { itemsPage } from './items.js';
import { zonesPage } from './zones.js';
import { guidePage } from './guide.js';
import { overviewPage, summaryPage } from './overview.js';
import { scoringPage } from './scoring.js';
import { livePage } from './live.js';
import { boatsPage } from './boats.js';
import { usersPage } from './users.js';
import { featuresPage } from './features.js';

const app = $('#app');
let me = null;

async function boot() {
  try { me = await api('GET', '/auth/me'); } catch { me = null; }
  me ? shell('live') : loginView();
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
  const all = [['live', 'ภาพรวมวันนี้'], ['boats', 'เรือและ QR'], ['summary', 'สรุปวิธีเล่น'], ['overview', 'ภาพรวมเกม'], ['checkpoints', 'จุดพบสัตว์ + แผนที่'], ['animals', 'สัตว์'], ['scoring', 'คะแนน/ภารกิจ'], ['features', 'สวิตช์ฟีเจอร์'], ['items', 'ไอเทม/แสตมป์'], ['zones', 'โซน'], ['media', 'คลังไฟล์'], ['publish', 'เผยแพร่'], ['users', 'ผู้ใช้'], ['guide', 'คู่มือ']];
  const allow = { owner: null, editor: ['users'], viewer: ['live'] }[me.role];   // owner เห็นทุกแท็บ · editor ไม่เห็น "ผู้ใช้" · viewer เห็นเฉพาะภาพรวมวันนี้
  const tabs = me.role === 'viewer' ? all.filter(([k]) => allow.includes(k)) : all.filter(([k]) => !(me.role === 'editor' && allow.includes(k)));
  const pages = { live: livePage, boats: boatsPage, users: usersPage, checkpoints: checkpointsPage, animals: animalsPage, items: itemsPage, zones: zonesPage, media: mediaPage, publish: publishPage, guide: guidePage, overview: overviewPage, summary: summaryPage, scoring: scoringPage, features: featuresPage };
  const nav = h('nav', null, tabs.map(([k, t]) => h('button', { class: k === tab ? 'on' : '', onclick: () => shell(k) }, t)));
  const out = h('button', { onclick: async () => { await api('POST', '/auth/logout'); me = null; loginView(); } }, 'ออก');
  app.replaceChildren(h('div', { class: 'top' }, h('b', null, '🛶 Khaoyai Canoe Safari'), nav, h('span', { class: 'hint' }, `${me.name || ''} (${{ owner: 'เจ้าของ', editor: 'ผู้แก้ไข', viewer: 'ผู้ดู' }[me.role]})`), out), body);
  pages[tab](body, { me, toast, goPublish: () => shell('publish') });
}
boot();
