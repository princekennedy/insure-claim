CREATE TABLE staff_notifications (
    id                BIGSERIAL PRIMARY KEY,
    created_by        BIGINT,
    updated_by        BIGINT,
    recipient_id      BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    notification_type VARCHAR(48)  NOT NULL,
    title             VARCHAR(160) NOT NULL,
    message           VARCHAR(500) NOT NULL,
    target_url        VARCHAR(512) NOT NULL,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    read_at           TIMESTAMPTZ
);

CREATE INDEX idx_staff_notifications_recipient_created
    ON staff_notifications (recipient_id, created_at DESC);

CREATE INDEX idx_staff_notifications_unread
    ON staff_notifications (recipient_id)
    WHERE read_at IS NULL;
