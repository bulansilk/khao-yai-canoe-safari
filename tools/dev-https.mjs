// เปิดเซิร์ฟเวอร์ทดสอบแบบ HTTPS ให้ iPhone/Android ในเครือข่ายเดียวกันเข้าได้ (กล้องหน้า/เซนเซอร์บนเว็บต้องใช้ HTTPS)
//   ใช้: npm run dev:https   → ขึ้นลิงก์ https://<IP เครื่องนี้>:5173 ให้เปิดในมือถือ
//   สร้างใบรับรองแบบเซ็นเองด้วย openssl เก็บใน .certs/ (ไม่ขึ้น git) — มือถือจะเตือน "การเชื่อมต่อไม่เป็นส่วนตัว" ให้กดไปต่อ
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
fs.mkdirSync('.certs', { recursive: true });
const stamp = '.certs/ips.txt', want = ips.join(',');
if (!fs.existsSync('.certs/key.pem') || !fs.existsSync('.certs/cert.pem') || (fs.existsSync(stamp) ? fs.readFileSync(stamp, 'utf8') : '') !== want) {
  const san = ['DNS:localhost', 'IP:127.0.0.1', ...ips.map((a) => 'IP:' + a)].join(',');
  const r = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', '.certs/key.pem', '-out', '.certs/cert.pem', '-days', '365', '-subj', '/CN=khaoyai-dev', '-addext', 'subjectAltName=' + san], { stdio: 'inherit' });
  if (r.status !== 0) { console.error('สร้างใบรับรองไม่สำเร็จ — ต้องมี openssl (มากับ Git for Windows)'); process.exit(1); }
  fs.writeFileSync(stamp, want);
}
console.log('\nเปิดในมือถือ (เครือข่ายไวไฟเดียวกัน):');
for (const a of ips) console.log('  https://' + a + ':5173/?debug=1');
console.log('\nถ้ามือถือเตือนว่าการเชื่อมต่อไม่เป็นส่วนตัว: กด "แสดงรายละเอียด" → "เข้าชมเว็บไซต์นี้" แล้วอนุญาตกล้อง\n');
spawn('npx', ['vite', '--host', '--port', '5173', '--strictPort'], { stdio: 'inherit', shell: true, env: { ...process.env, KYC_HTTPS: '1' } });
