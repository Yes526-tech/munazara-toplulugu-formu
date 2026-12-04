CREATE TABLE teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  normalized_name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO teams (name, normalized_name)
SELECT 'Aktarim ' || id, 'aktarim-' || id FROM registrations;

CREATE TABLE registrations_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  participant_number INTEGER NOT NULL CHECK (participant_number IN (1, 2)),
  full_name TEXT NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  gender TEXT NOT NULL CHECK (gender IN ('kadin', 'erkek', 'ikili-disinda', 'belirtmek-istemiyorum')),
  email TEXT NOT NULL,
  phone TEXT NOT NULL CHECK (length(phone) BETWEEN 7 AND 25),
  birth_date TEXT NOT NULL,
  education TEXT NOT NULL CHECK (education IN ('lise', 'on-lisans', 'lisans', 'yuksek-lisans', 'doktora', 'diger')),
  meal TEXT NOT NULL CHECK (meal IN ('standart', 'vejetaryen', 'vegan')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (team_id, participant_number)
);

INSERT INTO registrations_new (id, team_id, participant_number, full_name, gender, email, phone, birth_date, education, meal, created_at)
SELECT r.id, t.id, 1, r.full_name, r.gender, r.email, r.phone, r.birth_date, r.education, r.meal, r.created_at
FROM registrations r JOIN teams t ON t.normalized_name = 'aktarim-' || r.id;

DROP TABLE registrations;
ALTER TABLE registrations_new RENAME TO registrations;

CREATE UNIQUE INDEX registrations_email_unique ON registrations (email COLLATE NOCASE);
CREATE INDEX registrations_team_idx ON registrations (team_id, participant_number);

CREATE TABLE draws (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  status TEXT NOT NULL CHECK (status IN ('drawing', 'complete')),
  seed_hex TEXT NOT NULL,
  seed_hash TEXT NOT NULL,
  assignments_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TRIGGER teams_capacity
BEFORE INSERT ON teams
WHEN (SELECT COUNT(*) FROM teams) >= 100
BEGIN SELECT RAISE(ABORT, 'teams_full'); END;

CREATE TRIGGER registrations_capacity
BEFORE INSERT ON registrations
WHEN (SELECT COUNT(*) FROM registrations) >= 200
BEGIN SELECT RAISE(ABORT, 'registrations_full'); END;

CREATE TRIGGER registrations_locked_after_draw
BEFORE INSERT ON registrations
WHEN EXISTS (SELECT 1 FROM draws)
BEGIN SELECT RAISE(ABORT, 'draw_locked'); END;

CREATE TRIGGER registrations_no_delete_after_draw
BEFORE DELETE ON registrations
WHEN EXISTS (SELECT 1 FROM draws)
BEGIN SELECT RAISE(ABORT, 'draw_locked'); END;

CREATE TRIGGER registrations_remove_empty_team
AFTER DELETE ON registrations
WHEN NOT EXISTS (SELECT 1 FROM registrations WHERE team_id = OLD.team_id)
BEGIN DELETE FROM teams WHERE id = OLD.team_id; END;
