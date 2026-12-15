ALTER TABLE password_reset_otps ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE password_reset_otps ADD COLUMN IF NOT EXISTS updated_by BIGINT;
