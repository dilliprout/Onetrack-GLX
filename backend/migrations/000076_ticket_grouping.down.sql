DROP INDEX IF EXISTS feedback.idx_tickets_parent;
ALTER TABLE feedback.tickets DROP CONSTRAINT IF EXISTS chk_tickets_no_self_parent;
ALTER TABLE feedback.tickets DROP COLUMN IF EXISTS parent_ticket_id;
