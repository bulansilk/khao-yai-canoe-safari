-- จุดสิ้นสุด (pier_finish): เข้า 60 ม. / เตือนใกล้ 150 ม. (ออกจากจุดที่รัศมี+20 = 80 ม. ตามตัวกรอง hysteresis ในเกม) — เปลี่ยนเฉพาะที่ยังเป็นค่าเริ่มต้นเดิม (40/120)
UPDATE checkpoints SET data = jsonb_set(jsonb_set(data, '{radius}', '60'), '{approachRadius}', '150')
 WHERE data->>'scene' = 'pier_finish' AND (data->>'radius')::numeric = 40 AND (data->>'approachRadius')::numeric = 120;
