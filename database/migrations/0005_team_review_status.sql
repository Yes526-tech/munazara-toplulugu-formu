-- Add admin review state without deleting existing teams or registrations.
-- Existing records start as pending so an administrator can review them.
ALTER TABLE teams
  ADD COLUMN IF NOT EXISTS review_status VARCHAR(16) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_at DATETIME NULL,
  ADD COLUMN IF NOT EXISTS approval_email_status VARCHAR(16) NOT NULL DEFAULT 'not_sent',
  ADD COLUMN IF NOT EXISTS approval_email_updated_at DATETIME NULL;
