CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  team TEXT NOT NULL CHECK (team IN (
    'hukumet-acilis', 'muhalefet-acilis', 'hukumet-kapanis', 'muhalefet-kapanis'
  )),
  gender TEXT NOT NULL CHECK (gender IN ('kadin', 'erkek', 'ikili-disinda', 'belirtmek-istemiyorum')),
  email TEXT NOT NULL,
  phone TEXT NOT NULL CHECK (length(phone) BETWEEN 7 AND 25),
  birth_date TEXT NOT NULL,
  education TEXT NOT NULL CHECK (education IN ('lise', 'on-lisans', 'lisans', 'yuksek-lisans', 'doktora', 'diger')),
  meal TEXT NOT NULL CHECK (meal IN ('standart', 'vejetaryen', 'vegan')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS registrations_email_unique ON registrations (email COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS registrations_team_idx ON registrations (team, created_at);

CREATE TRIGGER IF NOT EXISTS registrations_team_capacity
BEFORE INSERT ON registrations
FOR EACH ROW
WHEN (SELECT COUNT(*) FROM registrations WHERE team = NEW.team) >= 2
BEGIN
  SELECT RAISE(ABORT, 'team_full');
END;
