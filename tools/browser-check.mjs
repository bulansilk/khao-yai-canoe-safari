// ทดสอบเกมจริงในเบราว์เซอร์ Chrome แบบไม่มีหน้าจอ (กล้อง/เซนเซอร์จำลอง) แล้วถ่ายภาพหน้าจอ + แสดง error
// ใช้: npm run build && node tools/browser-check.mjs <โฟลเดอร์เก็บภาพ>   (ตั้ง CHROME=path ถ้า Chrome อยู่ที่อื่น)
// เหตุผลที่มี: ทดสอบด้วย Node ล้วนไม่เจอบั๊กของข้อมูลที่ three.js โหลดจริง (เช่น interleaved attribute) — ต้องรันในเบราว์เซอร์
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const OUT = process.argv[2];
const PORT = 4173, DBG = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: process.cwd(), shell: true, stdio: 'ignore' });
await sleep(3500);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${OUT}/profile`,
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
await sleep(3000);
const tabs = await (await fetch(`http://127.0.0.1:${DBG}/json`)).json();
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const logs = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  else if (d.method === 'Runtime.consoleAPICalled') logs.push(`[console.${d.params.type}] ` + d.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  else if (d.method === 'Runtime.exceptionThrown') logs.push('[EXCEPTION] ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
  else if (d.method === 'Log.entryAdded') logs.push(`[log.${d.params.entry.level}] ${d.params.entry.text} ${d.params.entry.url || ''}`);
};
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64')); };
const orient = (alpha) => send('DeviceOrientation.setDeviceOrientationOverride', { alpha, beta: 90, gamma: 0 });

await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await orient(0);
await send('Page.navigate', { url: `http://localhost:${PORT}/?debug=1` });
await sleep(4000);
console.log('start button:', await ev("!!document.getElementById('start')"));
await ev("document.getElementById('start').click()"); await sleep(3500);
console.log('intro hidden:', await ev("document.getElementById('intro').hidden"));
await ev("document.getElementById('place').hidden=true"); // ข้ามขั้นวางนก
console.log('debug panel:', await ev("document.getElementById('debug')?.textContent"));
await ev("document.getElementById('simArrive').click()"); await sleep(6000);
const txt = async () => await ev("document.getElementById('debug')?.textContent");
const arrow = async () => await ev("(()=>{const a=document.getElementById('gaurArrow');return a.hidden?'ไม่มีลูกศร':'ลูกศร '+a.className+' '+a.textContent})()");
for (const [a, name] of [[0, 'A_arrow_expect_right'], [60, 'B_arrow_expect_left']]) { await orient(a); await sleep(1200); console.log(name, '=>', await arrow()); await shot(name); }
await orient(20); await sleep(800); console.log('C in view =>', await arrow());
for (let i = 0; i < 6; i++) { await sleep(1700); await shot('C_cute_' + i); }
await ev("document.querySelector('#styleSwitch button[data-style=real]').click()"); await sleep(5000);
console.log('after switch to real:', await txt());
for (let i = 0; i < 4; i++) { await sleep(1700); await shot('D_real_' + i); }
console.log('--- logs (' + logs.length + ')'); logs.slice(0, 30).forEach((l) => console.log(l));
ws.close(); chrome.kill(); server.kill();
spawn('taskkill', ['/F', '/T', '/PID', String(server.pid)], { stdio: 'ignore' });
process.exit(0);
