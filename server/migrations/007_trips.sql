-- รอบทริป (แทนลูกเรือต่อลำ): สตาฟนำกดออกเดินทาง ใส่จำนวนคายัคและจำนวนคน · สตาฟนำหรือปิดท้ายกดถึงท่าครบ
CREATE TABLE IF NOT EXISTS staff_tokens (
  role       TEXT PRIMARY KEY CHECK (role IN ('lead','sweep')),
  token      TEXT NOT NULL UNIQUE,               -- ความลับในลิงก์ QR บัตรสตาฟ (เปลี่ยนได้ถ้าหลุด)
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS trips (
  trip_id     SERIAL PRIMARY KEY,
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  returned_at TIMESTAMPTZ,
  kayaks      INT NOT NULL CHECK (kayaks BETWEEN 1 AND 40),
  people      INT NOT NULL CHECK (people BETWEEN 1 AND 100),
  closed_by   TEXT                                 -- lead | sweep | admin | auto
);
CREATE INDEX IF NOT EXISTS trips_started ON trips(started_at DESC);
