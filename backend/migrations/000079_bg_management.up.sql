-- Migration 000079: BG (Bank Guarantee) Analytics & Lifecycle Management
-- Strictly one BG record per tender, event history with previous/new values,
-- and database-backed notification configuration (default 30 days).

CREATE TABLE IF NOT EXISTS bid.tender_bg_details (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bid_id                  UUID NOT NULL REFERENCES bid.bid_workspaces(id) ON DELETE CASCADE,
    bg_number               TEXT NOT NULL,
    issuing_bank            TEXT NOT NULL,
    account_number          TEXT,
    po_number               TEXT,
    bg_amount               NUMERIC(15, 2) NOT NULL CHECK (bg_amount > 0),
    issue_date              TIMESTAMPTZ NOT NULL,
    bg_duration_months      INT NOT NULL CHECK (bg_duration_months > 0),
    expiry_date             TIMESTAMPTZ NOT NULL,
    claim_period_days       INT NOT NULL DEFAULT 0 CHECK (claim_period_days >= 0),
    claim_end_date          TIMESTAMPTZ NOT NULL,
    expected_recovery_date  TIMESTAMPTZ NOT NULL,
    status                  VARCHAR(20) NOT NULL DEFAULT 'Issued'
                            CHECK (status IN ('Issued', 'Extended', 'Released', 'Encashed')),
    released_date           TIMESTAMPTZ,
    encashed_date           TIMESTAMPTZ,
    encashed_amount         NUMERIC(15, 2) CHECK (encashed_amount IS NULL OR encashed_amount > 0),
    remarks                 TEXT,
    created_by              UUID REFERENCES auth.users(id),
    updated_by              UUID REFERENCES auth.users(id),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_tender_bg_details_bid UNIQUE (bid_id)
);

CREATE INDEX IF NOT EXISTS idx_tender_bg_details_status ON bid.tender_bg_details(status);
CREATE INDEX IF NOT EXISTS idx_tender_bg_details_claim_end ON bid.tender_bg_details(claim_end_date);
CREATE INDEX IF NOT EXISTS idx_tender_bg_details_recovery ON bid.tender_bg_details(expected_recovery_date);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tender_bg_number
    ON bid.tender_bg_details (UPPER(TRIM(bg_number)))
    WHERE bg_number IS NOT NULL AND TRIM(bg_number) <> '';

-- Immutable event history for all BG lifecycle changes
CREATE TABLE IF NOT EXISTS bid.tender_bg_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bid_id          UUID NOT NULL REFERENCES bid.bid_workspaces(id) ON DELETE CASCADE,
    bg_id           UUID NOT NULL REFERENCES bid.tender_bg_details(id) ON DELETE CASCADE,
    event_type      VARCHAR(30) NOT NULL
                    CHECK (event_type IN ('ISSUED', 'UPDATED', 'EXTENDED', 'RELEASED', 'ENCASHED')),
    event_date      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actor_id        UUID REFERENCES auth.users(id),
    actor_name      TEXT,
    actor_role      VARCHAR(50),
    remarks         TEXT,
    previous_values JSONB NOT NULL DEFAULT '{}'::jsonb,
    new_values      JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tender_bg_events_bid ON bid.tender_bg_events(bid_id, created_at DESC);

-- Singleton BG notification configuration (default reminder: 30 days)
CREATE TABLE IF NOT EXISTS bid.bg_notification_config (
    id            SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    reminder_days INT NOT NULL DEFAULT 30 CHECK (reminder_days >= 1 AND reminder_days <= 365),
    notify_fm     BOOLEAN NOT NULL DEFAULT true,
    notify_md     BOOLEAN NOT NULL DEFAULT true,
    notify_rm     BOOLEAN NOT NULL DEFAULT true,
    updated_by    UUID REFERENCES auth.users(id),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO bid.bg_notification_config (id, reminder_days, notify_fm, notify_md, notify_rm)
VALUES (1, 30, true, true, true)
ON CONFLICT (id) DO NOTHING;
