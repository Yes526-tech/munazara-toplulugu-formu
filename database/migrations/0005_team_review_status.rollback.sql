-- Destructive rollback: this removes review decisions and approval-mail state.
-- Export or otherwise preserve that information before running this file.
ALTER TABLE teams
  DROP COLUMN IF EXISTS approval_email_updated_at,
  DROP COLUMN IF EXISTS approval_email_status,
  DROP COLUMN IF EXISTS reviewed_at,
  DROP COLUMN IF EXISTS review_status;
