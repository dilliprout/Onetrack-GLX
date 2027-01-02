-- Migration 000081: Separate Fixed Deposit (FD) table linked 1:1 to a Bank Guarantee.
-- Maximum cases have no FD row; when an active BG has an FD, all FD fields are optional
-- and strictly one FD is allowed per BG (UNIQUE bg_id and UNIQUE bid_id).

CREATE TABLE IF NOT EXISTS bid.tender_bg_fixed_deposits (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bg_id              UUID NOT NULL REFERENCES bid.tender_bg_details(id) ON DELETE CASCADE,
    bid_id             UUID NOT NULL REFERENCES bid.bid_workspaces(id) ON DELETE CASCADE,
    bg_number          TEXT NOT NULL,
    fd_account_number  TEXT,
    fd_bank_name       TEXT,
    fd_amount          NUMERIC(15, 2) CHECK (fd_amount IS NULL OR fd_amount >= 0),
    fd_start_date      TIMESTAMPTZ,
    fd_maturity_date   TIMESTAMPTZ,
    fd_interest_rate   NUMERIC(6, 3) CHECK (fd_interest_rate IS NULL OR fd_interest_rate >= 0),
    fd_maturity_amount NUMERIC(15, 2) CHECK (fd_maturity_amount IS NULL OR fd_maturity_amount >= 0),
    fd_auto_renew      BOOLEAN NOT NULL DEFAULT false,
    fd_status          VARCHAR(30),
    fd_closed_date     TIMESTAMPTZ,
    fd_remarks         TEXT,
    created_by         UUID REFERENCES auth.users(id),
    updated_by         UUID REFERENCES auth.users(id),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_bg_fd_bg UNIQUE (bg_id),
    CONSTRAINT uq_bg_fd_bid UNIQUE (bid_id)
);

CREATE INDEX IF NOT EXISTS idx_bg_fd_account_number ON bid.tender_bg_fixed_deposits (fd_account_number);
CREATE INDEX IF NOT EXISTS idx_bg_fd_maturity_date ON bid.tender_bg_fixed_deposits (fd_maturity_date);

-- Allow FD_UPDATED and FD_REMOVED in BG event history
ALTER TABLE bid.tender_bg_events DROP CONSTRAINT IF EXISTS tender_bg_events_event_type_check;
ALTER TABLE bid.tender_bg_events ADD CONSTRAINT tender_bg_events_event_type_check CHECK (
    event_type IN ('ISSUED', 'UPDATED', 'EXTENDED', 'RELEASED', 'ENCASHED', 'FD_UPDATED', 'FD_REMOVED')
);
