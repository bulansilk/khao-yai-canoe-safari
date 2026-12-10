// ดูท่าชะนีบนหน้าเว็บทดสอบ: node tools/gibbon-preview.mjs <โฟลเดอร์ผล> [cute|real] [travel|hang|front|weights]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const [, , OUT, STYLE = 'cute', MODE = 'travel', PARAMS = '{}'] = process.argv;
const PORT = 5198, DBG = 9335, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: process.cwd(), shell: true, stdio: 'ignore' });
for (let i = 0; i < 40; i++) { try { if ((await fetch(`http://localhost:${PORT}/`)).ok) break; } catch { /* ยังไม่พร้อม */ } await sleep(500); }   // รอ vite พร้อมจริง
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'kyc-gp-'))}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
await sleep(3000);
const tabs = await (await fetch(`http://127.0.0.1:${DBG}/json`)).json();
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const logs = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') logs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); else if (d.method === 'Log.entryAdded') logs.push(d.params.entry.level + ': ' + d.params.entry.text + ' ' + (d.params.entry.url || '')); else if (d.method === 'Runtime.consoleAPICalled') logs.push('console: ' + d.params.args.map((a) => a.value ?? a.description ?? '').join(' ')); };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails)); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable'); await send('Page.navigate', { url: `http://localhost:${PORT}/tools/gibbon-preview.html` });
for (let i = 0; i < 60 && !(await ev('window.ready === true')); i++) await sleep(500);
console.log('probe:', await ev("import('/src/gibbon.js').then(m=>Object.keys(m).join()).catch(e=>'ERR '+e.message)"), await ev('document.readyState'), await ev('typeof window.run'));
const file = `gibbon_${STYLE}.glb`, height = STYLE === 'cute' ? 0.8 : 0.75;
const phases = MODE === 'travel' ? [0.15, 0.4, 0.7, 0.95] : MODE === 'hang' ? [0.1, 0.7, 1.3, 1.9] : [0.05, 0.05];
try {
  const url = await ev(`run(${JSON.stringify(file)}, ${height}, ${PARAMS}, ${JSON.stringify(MODE)}, ${JSON.stringify(phases)})`);
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `gibbon_${STYLE}_${MODE}.png`), Buffer.from(url.split(',')[1], 'base64')); console.log('ok');
} catch (e) { console.log('ERR', e.message); }
console.log(logs.join('\n'));
chrome.kill(); spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); await sleep(500); process.exit(0);
