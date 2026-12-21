-- Migration 000077: Add subtickets / subtasks inside tickets so all roles can add and track subtasks inside a ticket.
CREATE TABLE IF NOT EXISTS feedback.ticket_subtasks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id       UUID NOT NULL REFERENCES feedback.tickets(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    target_role     VARCHAR(64),
    is_completed    BOOLEAN NOT NULL DEFAULT FALSE,
    created_by      UUID NOT NULL REFERENCES auth.users(id),
    created_by_role VARCHAR(64),
    completed_by    UUID REFERENCES auth.users(id),
    completed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_subtasks_ticket
    ON feedback.ticket_subtasks (ticket_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ticket_subtasks_target_role
    ON feedback.ticket_subtasks (target_role)
    WHERE target_role IS NOT NULL;
