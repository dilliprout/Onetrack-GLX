-- Migration 000080: Add account_number and po_number to bid.tender_bg_details
-- Ensures databases that already applied an earlier version of 000079_bg_management
-- have both columns without failing on fresh databases.

ALTER TABLE bid.tender_bg_details
    ADD COLUMN IF NOT EXISTS account_number TEXT,
    ADD COLUMN IF NOT EXISTS po_number TEXT;
