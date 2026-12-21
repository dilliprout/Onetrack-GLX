ALTER TABLE feedback.ticket_subtasks
    DROP COLUMN IF EXISTS image_path,
    DROP COLUMN IF EXISTS custom_category,
    DROP COLUMN IF EXISTS category;
