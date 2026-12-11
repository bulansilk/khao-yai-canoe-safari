CREATE TABLE IF NOT EXISTS assets (
  asset_id   SERIAL PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('model','sound','image')),
  filename   TEXT NOT NULL UNIQUE,           -- ชื่อไฟล์บนดิสก์ <sha8>-<slug>.<ext> (เนื้อหาเดียวกัน = ชื่อเดียวกัน แคชถาวรได้)
  original_name TEXT NOT NULL,
  bytes      INT NOT NULL,
  sha256     TEXT NOT NULL,
  info       JSONB NOT NULL DEFAULT '{}'::jsonb,   -- GLB: จำนวน mesh/ตาราง/โพลิกอนโดยประมาณ ฯลฯ
  uploaded_by INT REFERENCES admins(admin_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
