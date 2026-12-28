-- Migration 000078: Persist delivery/read status and recipient read receipts for tender chat messages.
CREATE TABLE IF NOT EXISTS bid.tender_chat_read_receipts (
    message_id UUID NOT NULL REFERENCES bid.tender_chat_messages(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    read_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_tender_chat_read_receipts_user
    ON bid.tender_chat_read_receipts(user_id);
