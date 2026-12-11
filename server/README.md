# เซิร์ฟเวอร์แอดมิน (Express + Postgres)

พัฒนา/ทดสอบในเครื่อง
```
cp .env.example .env        # ตั้ง DATABASE_URL (DB ใหม่), JWT_SECRET ยาวๆ, PORT
npm install && npm run migrate && npm run seed     # seed = ใส่ค่าปัจจุบันของเกม (รันซ้ำได้ ไม่ทับที่แก้แล้ว)
node src/create-admin.js you@example.com 'รหัสผ่านยาว10ตัวขึ้นไป' owner "ชื่อ"
cd ../admin && npm install && npm run build        # หน้าแอดมินจะถูกเสิร์ฟที่ /admin/
npm run dev                  # เซิร์ฟเวอร์
npm test                     # ทดสอบครบวงจร (ต้องใช้ DB ที่ชื่อมีคำว่า test — ล้างข้อมูลทดสอบ)
```
เกมดึง config จาก `GET /api/config` (สาธารณะ) — ตั้ง `VITE_CONFIG_URL=https://<โดเมนเซิร์ฟเวอร์>/api/config` ตอน build เกม
ยังไม่ได้ deploy (ต้องตั้ง Railway service + Postgres + env: DATABASE_URL, JWT_SECRET, NODE_ENV=production)
