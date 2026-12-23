ALTER TABLE duels
    ADD COLUMN question_id UUID REFERENCES guess_questions(id);

UPDATE duels d
SET question_id = (
    SELECT q.id
    FROM duel_images i
    JOIN guess_questions q ON q.image_object_key = i.image_object_key
    WHERE i.id = d.duel_image_id
    ORDER BY q.is_active DESC, q.created_at DESC, q.id
    LIMIT 1
)
WHERE d.duel_image_id IS NOT NULL;

ALTER TABLE duels
    DROP COLUMN duel_image_id;

DROP TABLE duel_images;
