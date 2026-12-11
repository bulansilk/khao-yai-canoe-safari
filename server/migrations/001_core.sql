-- แกนระบบแอดมิน — เก็บ "ฉบับร่าง" ของ config; เผยแพร่ = สร้าง snapshot ใน config_versions
CREATE TABLE IF NOT EXISTS admins (
  admin_id   SERIAL PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name       TEXT NOT NULL DEFAULT '',
  role       TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner','editor')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS zones (
  zone_id    TEXT PRIMARY KEY,                       -- id คงที่ ห้ามเปลี่ยนหลังสร้าง
  name       TEXT NOT NULL,
  sort_no    INT  NOT NULL DEFAULT 0,
  status     TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','closed')),
  data       JSONB NOT NULL DEFAULT '{}'::jsonb,     -- ธีม/เงื่อนไขปลดล็อก/ฯลฯ (เฟสถัดไป)
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS checkpoints (
  checkpoint_id TEXT PRIMARY KEY,                    -- id คงที่ (ตรงกับ id ในเกม)
  zone_id    TEXT REFERENCES zones(zone_id) ON DELETE SET NULL,
  sort_no    INT  NOT NULL DEFAULT 0,                -- ลำดับจุด
  enabled    BOOLEAN NOT NULL DEFAULT true,
  data       JSONB NOT NULL,                         -- ออบเจกต์จุดเต็มรูปแบบตามที่เกมอ่าน (name, lat, lng, radius, scene, …)
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS checkpoints_zone_sort ON checkpoints(zone_id, sort_no);

-- ค่าทับของสัตว์ (เฉพาะฟิลด์ที่แก้; ว่าง = ใช้ค่าฝังในเกม)
CREATE TABLE IF NOT EXISTS animals (
  animal_id  TEXT PRIMARY KEY,
  data       JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS items (
  kind       TEXT NOT NULL CHECK (kind IN ('reward','zoneItem','stamp')),
  item_id    TEXT NOT NULL,
  sort_no    INT  NOT NULL DEFAULT 0,
  data       JSONB NOT NULL,                         -- { name, img, zone?, … }
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, item_id)
);

CREATE TABLE IF NOT EXISTS config_versions (
  version    SERIAL PRIMARY KEY,
  snapshot   JSONB NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  published_by INT REFERENCES admins(admin_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         BIGSERIAL PRIMARY KEY,
  admin_id   INT REFERENCES admins(admin_id) ON DELETE SET NULL,
  action     TEXT NOT NULL,                          -- เช่น checkpoint.update
  target     TEXT NOT NULL DEFAULT '',
  before     JSONB,
  after      JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
