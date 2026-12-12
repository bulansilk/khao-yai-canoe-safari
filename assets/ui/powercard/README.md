# การ์ดพลัง (powercard.js)

- `powercard.js`: สร้างการ์ด ไม่ต้องใช้ไลบรารีอื่น (CSS ฝังในไฟล์)
- `animals.json`: ข้อมูลตัวอย่าง 8 ตัว รูปแบบเดียวกับข้อมูลในแอดมิน (stats 1-5)
- `img/*.webp`: รูปสัตว์ตัดพื้นหลังแล้ว (มี .png ต้นฉบับด้วย)
- `index.html`: หน้าตัวอย่าง

## ใช้งาน
```js
import { createPowerCard } from './powercard.js';
const card = createPowerCard(animal, { found: true, level: { tier: 1, title: 'ลูกเรือฝึกหัด', points: 120 }, logo: 'img/logo.webp' });
box.appendChild(card.el);   // กำหนดความกว้างที่ตัวห่อ เช่น width: min(84vw, 360px)
card.reveal();              // แอนิเมชันการ์ดใหม่ (ตอนเพิ่งเจอสัตว์)
card.flip();                // พลิกหน้า-หลัง
card.update(newAnimal, { found: false }); // อัปเดตเมื่อแอดมินแก้ค่า
```
- สีกรอบตามความหายาก: 1-2 ไม้ (พบบ่อย), 3 เขียวหยก (หายาก), 4 ม่วง (หายากมาก), 5 หรือ secret: true ทองประกายรุ้ง (สัตว์ลับ)
- habitat: forest / water / grass / canopy (สีพื้นหลังรูป + ป้ายถิ่นที่อยู่)
- found: false = การ์ดเงาดำ "???"
