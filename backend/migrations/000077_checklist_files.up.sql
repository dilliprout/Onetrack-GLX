CREATE TABLE IF NOT EXISTS bid.checklist_files (
    checklist_id UUID PRIMARY KEY REFERENCES bid.bid_checklists(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    file_data BYTEA NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
