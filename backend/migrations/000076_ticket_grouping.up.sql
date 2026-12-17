-- Migration 000076: Group duplicate/same-bug feedback tickets under one primary complaint.
ALTER TABLE feedback.tickets
    ADD COLUMN IF NOT EXISTS parent_ticket_id UUID REFERENCES feedback.tickets(id) ON DELETE SET NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_tickets_no_self_parent'
    ) THEN
        ALTER TABLE feedback.tickets
            ADD CONSTRAINT chk_tickets_no_self_parent CHECK (parent_ticket_id IS NULL OR parent_ticket_id <> id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tickets_parent
    ON feedback.tickets (parent_ticket_id)
    WHERE parent_ticket_id IS NOT NULL;
