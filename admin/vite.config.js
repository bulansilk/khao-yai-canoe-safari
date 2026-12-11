import { defineConfig } from 'vite';
// เสิร์ฟใต้ /admin/ จากเซิร์ฟเวอร์เดียวกับ API; ตอน dev ส่ง /api ไปที่เซิร์ฟเวอร์ (PORT 4100 ใน .env ทดสอบ)
export default defineConfig({ base: '/admin/', server: { fs: { allow: ['..'] }, port: 5180, proxy: { '/api': 'http://localhost:4100' } } });
