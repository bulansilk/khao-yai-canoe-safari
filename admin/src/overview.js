import { h } from './dom.js';
// ภาพรวมเกม + เช็คลิสต์ (เอกสารต้นฉบับ docs/BL-Khaoyai-Canoe-Safari-Overview.html) — แสดงในกรอบ เช็คลิสต์จำค่าที่ติ๊กในเบราว์เซอร์นี้
export function summaryPage(root) {
  root.replaceChildren(h('iframe', { src: './summary.html', title: 'สรุปวิธีเล่น', style: 'border:0;width:100%;height:calc(100vh - 53px);display:block;background:#fbf3da' }));
}
export function overviewPage(root) {
  root.replaceChildren(h('iframe', { src: './overview.html', title: 'ภาพรวมเกม', style: 'border:0;width:100%;height:calc(100vh - 53px);display:block;background:#fbf3da' }),);
}
