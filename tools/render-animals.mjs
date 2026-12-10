// สร้าง public/ui/animals/<id>_sil.png (เงาดำ) จากโมเดล .glb ด้วย Chrome แบบไม่มีหน้าจอ — ใช้เมื่อเพิ่มสัตว์ใหม่/เปลี่ยนโมเดล
// ใช้: node tools/render-animals.mjs   (ต้องไม่มี process ใช้พอร์ต 5199/9334 ; ตั้ง CHROME=path ถ้า Chrome อยู่ที่อื่น)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const PORT = 5199, DBG = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const JOBS = [  // [id, ไฟล์โมเดล, หมุน yaw (เรเดียน) ให้หน้าสัตว์หันซ้ายเหมือนกันหมด]
  ['hornbill', 'hekzgo.glb'], ['elephant', 'elephant_cute.glb'], ['gaur', 'gaur_cute.glb'], ['deer', 'deer_cute.glb'],
  ['macaque', 'macaque_grooming_cute.glb'], ['tiger', 'tiger_cute.glb'], ['takong', 'takong_cute.glb'], ['gibbon', 'gibbon_cute.glb'],
];
// ดูตัวอย่างโมเดล: PREVIEW='[["ชื่อไฟล์ผล","x.glb","color",yawเรเดียน]]' OUT=โฟลเดอร์ node tools/render-animals.mjs
const PREVIEW = process.env.PREVIEW ? JSON.parse(process.env.PREVIEW) : null;
const OUT = process.env.OUT || path.join(process.cwd(), 'public', 'ui', 'animals'); fs.mkdirSync(OUT, { recursive: true });
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: process.cwd(), shell: true, stdio: 'ignore' });
for (let i = 0; i < 40; i++) { try { if ((await fetch(`http://localhost:${PORT}/`)).ok) break; } catch { /* ยังไม่พร้อม */ } await sleep(500); }   // รอ vite พร้อมจริง
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kyc-render-'));
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${prof}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
await sleep(3000);
const tabs = await (await fetch(`http://127.0.0.1:${DBG}/json`)).json();
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails)); return r.result?.result?.value; };
await send('Page.enable'); await send('Page.navigate', { url: `http://localhost:${PORT}/tools/render-animals.html` });
for (let i = 0; i < 60 && !(await ev('window.ready === true')); i++) await sleep(500);
const save = (name, url) => fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'));
if (PREVIEW) {
  for (const [name, file, mode, yaw] of PREVIEW) { save(name + '.png', await ev(`renderModel(${JSON.stringify(file)}, ${JSON.stringify(mode)}, ${yaw})`)); console.log('ok', name); }
  chrome.kill(); spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); await sleep(500); process.exit(0);
}
for (const [aid, file] of JOBS) {
  save(`${aid}_sil.png`, await ev(`renderModel(${JSON.stringify(file)}, 'sil')`));
  if (aid === 'hornbill') save('hornbill_color.png', await ev(`renderModel(${JSON.stringify(file)}, 'color')`));
  console.log('ok', aid);
}
chrome.kill(); spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); await sleep(500); process.exit(0);
