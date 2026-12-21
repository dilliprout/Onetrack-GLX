-- Migration 000078: Store ticket-like fields (category, custom_category, image_path) on sub-tickets.
ALTER TABLE feedback.ticket_subtasks
    ADD COLUMN IF NOT EXISTS category        VARCHAR(128),
    ADD COLUMN IF NOT EXISTS custom_category VARCHAR(255),
    ADD COLUMN IF NOT EXISTS image_path      TEXT;
