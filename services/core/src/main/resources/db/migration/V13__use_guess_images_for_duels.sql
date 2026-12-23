ALTER TABLE duels
    ADD COLUMN question_id UUID REFERENCES guess_questions(id);

UPDATE duels
SET question_id = (
    SELECT id
    FROM guess_questions
    WHERE is_active = TRUE
    ORDER BY id
    LIMIT 1
)
WHERE EXISTS (
    SELECT 1
    FROM guess_questions
    WHERE is_active = TRUE
);

ALTER TABLE duels
    DROP COLUMN prompt_title;
