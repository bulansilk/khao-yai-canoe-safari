import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
// เลขเวอร์ชันที่แสดงใต้ปุ่มเริ่มที่หน้าแรก (git commit + วันที่) — ไว้เช็คว่าแอปบนมือถือเป็นของล่าสุดไหม (PWA หน้าโฮมแคชของเก่าได้)
let build = 'dev';
try { build = execSync('git rev-parse --short HEAD').toString().trim() + ' · ' + new Date().toISOString().slice(0, 10); } catch { /* ไม่มี git */ }
// base './' ทำให้ใช้ได้บน GitHub Pages (อยู่ใต้ /ชื่อ-repo/)
// npm run dev:https (tools/dev-https.mjs) ตั้ง KYC_HTTPS=1 → เปิดเซิร์ฟเวอร์ทดสอบแบบ HTTPS ด้วยใบรับรองใน .certs/ (กล้องหน้าบนมือถือต้องใช้ HTTPS)
const https = process.env.KYC_HTTPS ? { key: fs.readFileSync('.certs/key.pem'), cert: fs.readFileSync('.certs/cert.pem') } : undefined;
export default defineConfig({ base: './', define: { __BUILD__: JSON.stringify(build) }, server: https ? { https } : {} });
