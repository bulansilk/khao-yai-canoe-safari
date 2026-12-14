import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
// รายการไฟล์สำหรับเล่นออฟไลน์ (src/offline.js): [พาธ, ขนาด, รหัสเนื้อไฟล์]
const offlineList = () => ({
  name: 'offline-list', apply: 'build',
  closeBundle() {
    const files = fs.readdirSync('dist', { recursive: true, withFileTypes: true }).filter((d) => d.isFile())
      .map((d) => path.relative('dist', path.join(d.parentPath, d.name)).replaceAll('\\', '/'))
      .filter((p) => !/^(offline\.json|sw\.js)$|\.woff$|\.md$|LICENSE$|^ui\/signs\//.test(p)).sort()
      .map((p) => { const b = fs.readFileSync('dist/' + p); return [p, b.length, crypto.createHash('sha1').update(b).digest('hex').slice(0, 12)]; });
    fs.writeFileSync('dist/offline.json', JSON.stringify({ files }));
  },
});
// เลขเวอร์ชันที่แสดงใต้ปุ่มเริ่มที่หน้าแรก (git commit + วันที่) — ไว้เช็คว่าแอปบนมือถือเป็นของล่าสุดไหม (PWA หน้าโฮมแคชของเก่าได้)
let build = 'dev';
try { build = execSync('git rev-parse --short HEAD').toString().trim() + ' · ' + new Date().toISOString().slice(0, 10); } catch { /* ไม่มี git */ }
// base './' ทำให้ใช้ได้บน GitHub Pages (อยู่ใต้ /ชื่อ-repo/)
// npm run dev:https (tools/dev-https.mjs) ตั้ง KYC_HTTPS=1 → เปิดเซิร์ฟเวอร์ทดสอบแบบ HTTPS ด้วยใบรับรองใน .certs/ (กล้องหน้าบนมือถือต้องใช้ HTTPS)
const https = process.env.KYC_HTTPS ? { key: fs.readFileSync('.certs/key.pem'), cert: fs.readFileSync('.certs/cert.pem') } : undefined;
export default defineConfig({ base: './', plugins: [offlineList()], define: { __BUILD__: JSON.stringify(build) }, server: https ? { https } : {} });
