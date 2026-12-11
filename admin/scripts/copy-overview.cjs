// เอกสาร "ภาพรวมเกม" มีไฟล์ต้นฉบับเดียวที่ ../docs/ — คัดลอกไปไว้ใน dist ตอน build เพื่อให้เสิร์ฟที่ /admin/overview.html
const fs = require('fs'), path = require('path');
fs.copyFileSync(path.join(__dirname, '..', '..', 'docs', 'BL-Khaoyai-Canoe-Safari-Overview.html'), path.join(__dirname, '..', 'dist', 'overview.html'));
console.log('copied overview.html');
