ALTER TABLE kyc_verifications
    ADD COLUMN review_assignee_id BIGINT REFERENCES users (id) ON DELETE SET NULL;
