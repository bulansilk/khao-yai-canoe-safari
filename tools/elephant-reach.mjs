// วัดว่าปลายงวงแม่ช้างเอื้อมไปไกล/สูงแค่ไหนในแต่ละท่า (พิกัดฉาก เมตร, +Z = หน้าแม่ช้าง) — ใช้ตั้งตำแหน่งกอกล้วย (PLANT_Z ใน src/elephantScenes.js)
// ใช้: npm run build && node tools/elephant-reach.mjs <โฟลเดอร์ชั่วคราว> simBanana      (รัน 30 วินาที)
// ต้องวัดซ้ำทุกครั้งที่เปลี่ยน params ของช้างใน src/animals.js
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
await ev("document.getElementById('place').hidden=true");
console.log('debug panel:', await ev("document.getElementById('debug')?.textContent"));
const BTN = process.argv[3];
await orient(0);
await ev(`document.getElementById('${BTN}').click()`);
for (let i = 0; i < 40 && !(await ev("window.__kyc.scenes().shown()")); i++) await sleep(500);
await orient(20); await sleep(500);
const rec = {};  // state -> รายการตำแหน่งปลายงวงของแม่
const t0 = Date.now();
while (Date.now() - t0 < 30000) {
  const inf = JSON.parse(await ev("JSON.stringify(window.__kyc.scenes().info())")); const mom = inf.find((x) => x.role === 'mom');
  (rec[mom.state] ||= []).push(mom.tip); await sleep(120);
}
const stat = (arr) => { const f = (i) => arr.map((t) => t[i]); const mn = (a) => Math.min(...a).toFixed(2), mx = (a) => Math.max(...a).toFixed(2); return `x[${mn(f(0))},${mx(f(0))}] y[${mn(f(1))},${mx(f(1))}] z[${mn(f(2))},${mx(f(2))}] n=${arr.length}`; };
for (const [k, v] of Object.entries(rec)) console.log(k.padEnd(8), stat(v));
console.log('--- logs (' + logs.length + ')'); logs.slice(0, 30).forEach((l) => console.log(l));
ws.close(); chrome.kill(); server.kill();
spawn('taskkill', ['/F', '/T', '/PID', String(server.pid)], { stdio: 'ignore' });
process.exit(0);
