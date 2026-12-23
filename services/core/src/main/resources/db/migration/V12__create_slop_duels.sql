CREATE TABLE duel_queue_lock (
    id INTEGER PRIMARY KEY,
    CONSTRAINT duel_queue_lock_singleton CHECK (id = 1)
);

INSERT INTO duel_queue_lock (id) VALUES (1);

CREATE TABLE duels (
    id UUID PRIMARY KEY,
    player_a_id UUID NOT NULL REFERENCES users(id),
    player_b_id UUID REFERENCES users(id),
    hold_a_id UUID NOT NULL UNIQUE REFERENCES holds(id),
    hold_b_id UUID UNIQUE REFERENCES holds(id),
    prompt_title VARCHAR(160) NOT NULL,
    image_url VARCHAR(240) NOT NULL,
    answer_a VARCHAR(280),
    answer_b VARCHAR(280),
    status VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    answer_deadline TIMESTAMPTZ,
    voting_deadline TIMESTAMPTZ,
    votes_a INTEGER NOT NULL DEFAULT 0,
    votes_b INTEGER NOT NULL DEFAULT 0,
    winner_side VARCHAR(10),
    settled_at TIMESTAMPTZ,
    settlement_transaction_id UUID UNIQUE REFERENCES journal_transactions(id),

    CONSTRAINT duels_status_check
        CHECK (status IN ('WAITING', 'ANSWERING', 'VOTING', 'SETTLED', 'CANCELLED')),
    CONSTRAINT duels_players_differ
        CHECK (player_b_id IS NULL OR player_a_id <> player_b_id),
    CONSTRAINT duels_pair_shape_check
        CHECK (
            (status IN ('WAITING', 'CANCELLED')
                AND player_b_id IS NULL AND hold_b_id IS NULL)
            OR (status IN ('ANSWERING', 'VOTING', 'SETTLED')
                AND player_b_id IS NOT NULL AND hold_b_id IS NOT NULL)
        ),
    CONSTRAINT duels_answer_deadline_check
        CHECK (status NOT IN ('WAITING', 'ANSWERING', 'VOTING')
            OR answer_deadline IS NOT NULL),
    CONSTRAINT duels_voting_deadline_check
        CHECK (status <> 'VOTING' OR voting_deadline IS NOT NULL),
    CONSTRAINT duels_votes_non_negative
        CHECK (votes_a >= 0 AND votes_b >= 0),
    CONSTRAINT duels_winner_check
        CHECK (winner_side IS NULL OR winner_side IN ('A', 'B', 'DRAW')),
    CONSTRAINT duels_settlement_shape_check
        CHECK (
            (status IN ('WAITING', 'ANSWERING', 'VOTING')
                AND winner_side IS NULL AND settled_at IS NULL)
            OR (status = 'CANCELLED' AND settled_at IS NOT NULL)
            OR (status = 'SETTLED' AND winner_side IS NOT NULL AND settled_at IS NOT NULL)
        )
);

CREATE UNIQUE INDEX duels_one_active_player_a
    ON duels (player_a_id)
    WHERE status IN ('WAITING', 'ANSWERING', 'VOTING');

CREATE UNIQUE INDEX duels_one_active_player_b
    ON duels (player_b_id)
    WHERE player_b_id IS NOT NULL
      AND status IN ('WAITING', 'ANSWERING', 'VOTING');

CREATE INDEX duels_waiting_queue_idx
    ON duels (created_at, id)
    WHERE status = 'WAITING';

CREATE INDEX duels_deadline_idx
    ON duels (answer_deadline, voting_deadline, id)
    WHERE status IN ('WAITING', 'ANSWERING', 'VOTING');

CREATE TABLE duel_votes (
    id UUID PRIMARY KEY,
    duel_id UUID NOT NULL REFERENCES duels(id),
    user_id UUID NOT NULL REFERENCES users(id),
    hold_id UUID NOT NULL UNIQUE REFERENCES holds(id),
    side VARCHAR(1) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT duel_votes_side_check CHECK (side IN ('A', 'B')),
    CONSTRAINT duel_votes_one_per_user UNIQUE (duel_id, user_id)
);

CREATE INDEX duel_votes_duel_side_idx
    ON duel_votes (duel_id, side);
