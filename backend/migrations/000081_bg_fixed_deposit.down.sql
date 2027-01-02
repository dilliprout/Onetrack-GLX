ALTER TABLE bid.tender_bg_events DROP CONSTRAINT IF EXISTS tender_bg_events_event_type_check;
ALTER TABLE bid.tender_bg_events ADD CONSTRAINT tender_bg_events_event_type_check CHECK (
    event_type IN ('ISSUED', 'UPDATED', 'EXTENDED', 'RELEASED', 'ENCASHED')
);

DROP TABLE IF EXISTS bid.tender_bg_fixed_deposits;
