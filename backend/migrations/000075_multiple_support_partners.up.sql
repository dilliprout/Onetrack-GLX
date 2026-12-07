-- Migration 000075: Support multiple supporting partner organizations on a bid workspace.
-- Keeps support_partner_name (widened to TEXT) as the comma-joined display/summary string
-- for backward compatibility while storing the exact list in support_partner_names (JSONB).

ALTER TABLE bid.bid_workspaces
    ALTER COLUMN support_partner_name TYPE TEXT;

ALTER TABLE bid.bid_workspaces
    ADD COLUMN IF NOT EXISTS support_partner_names JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE bid.bid_workspaces
SET support_partner_names = jsonb_build_array(btrim(support_partner_name))
WHERE support_partner_name IS NOT NULL
  AND btrim(support_partner_name) <> ''
  AND (support_partner_names IS NULL OR support_partner_names = '[]'::jsonb);
