-- Rollback Migration 000075: Drop support_partner_names JSONB column.
ALTER TABLE bid.bid_workspaces
    DROP COLUMN IF EXISTS support_partner_names;
