-- ค่าตั้งทั่วไปของเกม (ตอนนี้ใช้เก็บ "ค่าคะแนน/ภารกิจ/ตรา" ที่แอดมินปรับ — เฉพาะส่วนที่ต่างจากค่าฝังในเกม)
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  data       JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
