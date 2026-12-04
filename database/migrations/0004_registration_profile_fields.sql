-- Expand the existing registration table without deleting legacy participant data.
ALTER TABLE registrations
  ADD COLUMN IF NOT EXISTS school VARCHAR(160) NOT NULL DEFAULT '' AFTER full_name,
  ADD COLUMN IF NOT EXISTS department VARCHAR(160) NOT NULL DEFAULT '' AFTER school,
  ADD COLUMN IF NOT EXISTS class_level VARCHAR(32) NOT NULL DEFAULT '' AFTER department,
  ADD COLUMN IF NOT EXISTS meal_preference VARCHAR(24) NOT NULL DEFAULT 'standart' AFTER class_level,
  ADD COLUMN IF NOT EXISTS food_needs_details TEXT NULL AFTER meal_preference,
  MODIFY COLUMN gender VARCHAR(32) NULL,
  MODIFY COLUMN birth_date DATE NULL,
  MODIFY COLUMN education VARCHAR(32) NULL,
  MODIFY COLUMN meal VARCHAR(24) NULL;
