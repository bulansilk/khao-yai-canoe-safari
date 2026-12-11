// ตัวช่วยสร้าง DOM — ใส่ข้อความด้วย textContent เสมอ (ข้อมูลจากฐานข้อมูลไม่เคยถูกตีเป็น HTML)
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, ''); else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export function toast(msg, bad) { const t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, msg); document.body.append(t); setTimeout(() => t.remove(), bad ? 6000 : 2500); }
// replaceChildren แต่ข้าม null/false (replaceChildren เดิมจะพิมพ์คำว่า "null" ลงหน้า)
export const put = (el, ...kids) => el.replaceChildren(...kids.flat().filter((x) => x != null && x !== false));
