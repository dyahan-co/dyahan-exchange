ALTER TABLE guess_questions
    ADD COLUMN is_duel_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX guess_questions_duel_active_idx
    ON guess_questions (id)
    WHERE is_duel_active = TRUE;
