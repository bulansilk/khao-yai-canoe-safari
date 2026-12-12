// speciesData.js — ข้อมูลสัตว์ในสมุดภาคสนามที่มากับเกม (ตรรกะล้วน ไม่มีหน้าจอ — เซิร์ฟเวอร์แอดมินอ่านไฟล์นี้เพื่อให้แก้ข้อความ/การ์ดได้)
// สัตว์ที่เพิ่มผ่านแอดมินไม่อยู่ในไฟล์นี้ — ลงทะเบียนตอนเปิดเกมจาก config (ดู registerDynamic ใน guide.js)
export const BUILTIN_SPECIES = [
  { id: 'elephant', name: 'ช้างป่า', cat: 'big', fact: 'ช้างป่าใช้งวงได้เหมือนมือ และกินอาหารได้มากกว่า 100 กิโลกรัมต่อวัน', no: 1, en: 'Asian Elephant', habitat: 'water', secret: false },
  { id: 'gaur', name: 'กระทิง', cat: 'big', fact: 'กระทิงเป็นวัวป่าที่ตัวใหญ่ที่สุดในโลก ตัวผู้หนักได้ราว 1 ตัน', no: 2, en: 'Gaur', habitat: 'grass', secret: false },
  { id: 'tiger', name: 'เสือโคร่ง', cat: 'big', fact: 'ลายของเสือโคร่งไม่ซ้ำกันเลยสักตัว เหมือนลายนิ้วมือของคนเรา', no: 3, en: 'Indochinese Tiger', habitat: 'forest', secret: true },
  { id: 'hornbill', name: 'นกกก', cat: 'bird', fact: 'นกกกกินผลไม้แล้วกระจายเมล็ดไปทั่วป่า จึงเป็นนักปลูกป่าตัวจริงของเขาใหญ่', no: 4, en: 'Great Hornbill', habitat: 'canopy', secret: false },
  { id: 'deer', name: 'กวางม้า', cat: 'big', fact: 'กวางม้าเป็นกวางที่ตัวใหญ่ที่สุดในเมืองไทย ตัวผู้ผลัดเขาใหม่ทุกปี', no: 5, en: 'Sambar Deer', habitat: 'grass', secret: false },
  { id: 'macaque', name: 'ลิงกัง', cat: 'monkey', fact: 'ลิงกังช่วยกันหาเหาให้เพื่อนในฝูง เป็นวิธีบอกว่าเรารักกัน', no: 6, en: 'Pig-tailed Macaque', habitat: 'forest', secret: false },
  { id: 'takong', name: 'ตะกอง', cat: 'reptile', fact: 'ตะกองชอบนอนผึ่งแดดบนขอนไม้ริมน้ำ และกระโดดลงน้ำทันทีเมื่อตกใจ', no: 7, en: 'Chinese Water Dragon', habitat: 'water', secret: false },
  { id: 'gibbon', name: 'ชะนี', cat: 'monkey', fact: 'ชะนีไม่มีหาง โหนกิ่งไม้ด้วยแขนที่ยาวมาก และร้องเพลงเสียงใสทักทายกันตอนเช้า', no: 8, en: 'White-handed Gibbon', habitat: 'canopy', secret: true },
];
