-- เรือ / รอบเรือ / เหตุการณ์ทริปนิรนาม / บทบาทผู้ดู
ALTER TABLE admins DROP CONSTRAINT IF EXISTS admins_role_check;
ALTER TABLE admins ADD CONSTRAINT admins_role_check CHECK (role IN ('owner','editor','viewer'));

CREATE TABLE IF NOT EXISTS boats (
  boat_id    TEXT PRIMARY KEY,                    -- รหัสเรือที่อยู่ใน QR ของนักท่องเที่ยว เช่น B07 (a-z A-Z 0-9 ไม่เกิน 6 ตัว)
  name       TEXT NOT NULL DEFAULT '',
  capacity   INT  NOT NULL DEFAULT 12,
  crew_token TEXT NOT NULL UNIQUE,                -- ความลับในลิงก์ QR ของลูกเรือ (เปลี่ยนได้ถ้าหลุด)
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS boat_runs (            -- 1 แถว = เรือออก 1 รอบ (ลูกเรือกดออกเรือ → กดถึงท่า)
  run_id      SERIAL PRIMARY KEY,
  boat_id     TEXT NOT NULL REFERENCES boats(boat_id) ON DELETE CASCADE,
  departed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  returned_at TIMESTAMPTZ,
  passengers  INT NOT NULL CHECK (passengers >= 0 AND passengers <= 100),
  closed_by   TEXT
);
CREATE INDEX IF NOT EXISTS boat_runs_boat_time ON boat_runs(boat_id, departed_at DESC);
CREATE TABLE IF NOT EXISTS telemetry_events (     -- ไม่มีชื่อ/พิกัด/รูป: รหัสเครื่องที่แฮชแล้ว + รหัสเรือ + ชนิดเหตุการณ์ + รหัสจุด
  id      BIGSERIAL PRIMARY KEY,
  evt_id  TEXT NOT NULL UNIQUE,                   -- กันส่งซ้ำ (คิวในมือถือส่งซ้ำได้)
  device  TEXT NOT NULL,
  trip    TEXT,
  boat    TEXT,
  type    TEXT NOT NULL CHECK (type IN ('start','arrive','finish','ping')),
  cp      TEXT,
  at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS telemetry_at ON telemetry_events(at);
CREATE INDEX IF NOT EXISTS telemetry_boat_at ON telemetry_events(boat, at);
