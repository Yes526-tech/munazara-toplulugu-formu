CREATE TABLE IF NOT EXISTS app_state (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  CONSTRAINT app_state_singleton CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO app_state (id) VALUES (1);

CREATE TABLE IF NOT EXISTS teams (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  normalized_name VARCHAR(255) NOT NULL,
  review_status VARCHAR(16) NOT NULL DEFAULT 'pending',
  reviewed_at DATETIME NULL,
  approval_email_status VARCHAR(16) NOT NULL DEFAULT 'not_sent',
  approval_email_updated_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY teams_normalized_name_unique (normalized_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_turkish_ci;

CREATE TABLE IF NOT EXISTS registrations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  team_id BIGINT UNSIGNED NOT NULL,
  participant_number TINYINT UNSIGNED NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  school VARCHAR(160) NOT NULL DEFAULT '',
  department VARCHAR(160) NOT NULL DEFAULT '',
  class_level VARCHAR(32) NOT NULL DEFAULT '',
  meal_preference VARCHAR(24) NOT NULL DEFAULT 'standart',
  food_needs_details TEXT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  -- Kept nullable for records made with earlier versions of the form.
  gender VARCHAR(32) NULL,
  birth_date DATE NULL,
  education VARCHAR(32) NULL,
  meal VARCHAR(24) NULL,
  email_updates_accepted TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY registrations_team_participant_unique (team_id, participant_number),
  UNIQUE KEY registrations_email_unique (email),
  KEY registrations_team_idx (team_id, participant_number),
  CONSTRAINT registrations_team_fk FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  CONSTRAINT registrations_participant_number CHECK (participant_number IN (1, 2)),
  CONSTRAINT registrations_email_updates CHECK (email_updates_accepted IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS draws (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  status VARCHAR(16) NOT NULL,
  seed_hex CHAR(64) NOT NULL,
  seed_hash CHAR(64) NOT NULL,
  assignments_json LONGTEXT NULL,
  created_at DATETIME NOT NULL,
  completed_at DATETIME NULL,
  CONSTRAINT draws_singleton CHECK (id = 1),
  CONSTRAINT draws_status CHECK (status IN ('drawing', 'complete'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
