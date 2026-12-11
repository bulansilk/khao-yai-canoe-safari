-- สัตว์ลับเจอง่ายขึ้น (BL ตัดสินใจ 11 ธ.ค.): เสือ 3%→20%, ชะนี 5%→25% — เปลี่ยนเฉพาะแถวที่ยังเป็นค่าเริ่มต้นเดิม (ถ้าแอดมินแก้เองแล้วไม่แตะ)
UPDATE checkpoints SET data = jsonb_set(data, '{chance}', '0.2') WHERE data->>'scene' = 'tiger_secret' AND (data->>'chance')::numeric = 0.03;
UPDATE checkpoints SET data = jsonb_set(data, '{chance}', '0.25') WHERE data->>'scene' = 'gibbon_secret' AND (data->>'chance')::numeric = 0.05;
