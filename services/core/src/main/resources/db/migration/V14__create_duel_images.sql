CREATE TABLE duel_images (
    id UUID PRIMARY KEY,
    image_object_key VARCHAR(512) NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO duel_images (id, image_object_key, is_active)
SELECT gen_random_uuid(), image_object_key, bool_or(is_active)
FROM guess_questions
GROUP BY image_object_key
ON CONFLICT (image_object_key) DO NOTHING;

CREATE INDEX duel_images_active_idx
    ON duel_images (id)
    WHERE is_active = TRUE;

ALTER TABLE duels
    ADD COLUMN duel_image_id UUID REFERENCES duel_images(id);

UPDATE duels d
SET duel_image_id = i.id
FROM guess_questions q
JOIN duel_images i ON i.image_object_key = q.image_object_key
WHERE d.question_id = q.id;

ALTER TABLE duels
    DROP COLUMN question_id;
