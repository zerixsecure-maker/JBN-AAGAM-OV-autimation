export const SCHEMA = `
CREATE TABLE IF NOT EXISTS members (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX IF NOT EXISTS members_name_key ON members (lower(name));

CREATE TABLE IF NOT EXISTS visitors (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  sponsor TEXT NOT NULL DEFAULT '',
  visit_date DATE NOT NULL,
  interested TEXT NOT NULL DEFAULT 'yes' CHECK (interested IN ('yes','maybe','no')),
  stage TEXT NOT NULL,
  ov_due DATE,
  ov_date DATE,
  ov_time TEXT NOT NULL DEFAULT '',
  ov_mode TEXT NOT NULL DEFAULT 'physical' CHECK (ov_mode IN ('physical','virtual')),
  ov_done_on DATE,
  vote_due DATE,
  references_note TEXT NOT NULL DEFAULT '',
  positives TEXT NOT NULL DEFAULT '',
  negatives TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '' CHECK (recommendation IN ('','yes','no')),
  conclusion TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT NOT NULL DEFAULT '',
  decided_by TEXT NOT NULL DEFAULT '',
  decision_note TEXT NOT NULL DEFAULT '',
  decided_on DATE,
  induction_date DATE,
  inducted BOOLEAN NOT NULL DEFAULT false,
  drive_folder_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assignments (
  visitor_id INT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  member_id INT NOT NULL REFERENCES members(id),
  PRIMARY KEY (visitor_id, member_id)
);

CREATE TABLE IF NOT EXISTS votes (
  visitor_id INT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  member_id INT NOT NULL REFERENCES members(id),
  vote TEXT NOT NULL CHECK (vote IN ('yes','no','abstain')),
  comment TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (visitor_id, member_id)
);

CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY,
  visitor_id INT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('orientation','ov','photos')),
  filename TEXT NOT NULL,
  content BYTEA,
  size INT NOT NULL,
  drive_file_id TEXT,
  drive_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activity (
  id SERIAL PRIMARY KEY,
  visitor_id INT REFERENCES visitors(id) ON DELETE SET NULL,
  member_id INT REFERENCES members(id),
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS observations (
  visitor_id INT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  member_id INT NOT NULL REFERENCES members(id),
  references_note TEXT NOT NULL DEFAULT '',
  positives TEXT NOT NULL DEFAULT '',
  negatives TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '' CHECK (recommendation IN ('','yes','no')),
  remarks TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (visitor_id, member_id)
);

ALTER TABLE members ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS inclusions TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS exclusions TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS clash_with TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS clash_note TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS clash_by TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS clash_on DATE;
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS removed_by TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS removed_on DATE;
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS removed_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS folder_title TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS ov_history (
  id SERIAL PRIMARY KEY,
  visitor_id INT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  ov_date DATE,
  ov_time TEXT NOT NULL DEFAULT '',
  members TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS status_text TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS status_by TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS status_at TIMESTAMPTZ;
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS future_kind TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS future_note TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS future_by TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS future_on DATE;
ALTER TABLE visitors DROP CONSTRAINT IF EXISTS visitors_stage_check;
ALTER TABLE visitors ADD CONSTRAINT visitors_stage_check CHECK (stage IN
  ('review','ov_pending','discussion','voting','approved','rejected','dropped','clash','removed','future'));
-- Tickets whose OV was cancelled before this stage existed: still waiting with no plan, so file them under future reference.
UPDATE visitors v SET stage = 'future', future_kind = 'ov_cancelled', future_on = CURRENT_DATE,
  future_note = COALESCE((SELECT h.reason FROM ov_history h WHERE h.visitor_id = v.id AND h.event = 'cancelled' ORDER BY h.id DESC LIMIT 1), ''),
  future_by = COALESCE((SELECT h.by_name FROM ov_history h WHERE h.visitor_id = v.id AND h.event = 'cancelled' ORDER BY h.id DESC LIMIT 1), '')
WHERE v.stage = 'ov_pending' AND v.ov_date IS NULL AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.visitor_id = v.id)
  AND (SELECT h.event FROM ov_history h WHERE h.visitor_id = v.id ORDER BY h.id DESC LIMIT 1) = 'cancelled';

-- Upgrades a database created by the earlier version, which had logins.
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS reviewed_by TEXT NOT NULL DEFAULT '';
ALTER TABLE visitors ADD COLUMN IF NOT EXISTS decided_by TEXT NOT NULL DEFAULT '';
ALTER TABLE votes DROP COLUMN IF EXISTS recorded_by;
ALTER TABLE documents DROP COLUMN IF EXISTS uploaded_by;
`;
