// เอกสาร "ภาพรวมเกม" มีไฟล์ต้นฉบับเดียวที่ ../docs/ — คัดลอกไปไว้ใน dist ตอน build เพื่อให้เสิร์ฟที่ /admin/overview.html
const fs = require('fs'), path = require('path');
fs.copyFileSync(path.join(__dirname, '..', '..', 'docs', 'BL-Khaoyai-Canoe-Safari-Overview.html'), path.join(__dirname, '..', 'dist', 'overview.html'));
fs.copyFileSync(path.join(__dirname, '..', '..', 'docs', 'BL-Khaoyai-Game-Summary.html'), path.join(__dirname, '..', 'dist', 'summary.html'));
console.log('copied overview.html + summary.html');
