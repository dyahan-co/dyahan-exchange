CREATE TABLE chat_threads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_a UUID NOT NULL REFERENCES users(id),
    user_b UUID NOT NULL REFERENCES users(id),
    trade_id UUID REFERENCES p2p_trades(id),
    CHECK (user_a < user_b)
);

CREATE INDEX chat_threads_user_b_idx ON chat_threads (user_b);
CREATE UNIQUE INDEX chat_threads_pair_idx ON chat_threads (user_a, user_b) WHERE trade_id IS NULL;
CREATE UNIQUE INDEX chat_threads_trade_idx ON chat_threads (trade_id) WHERE trade_id IS NOT NULL;

CREATE TABLE chat_messages (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    thread_id UUID NOT NULL REFERENCES chat_threads(id),
    sender_id UUID NOT NULL REFERENCES users(id),
    client_id UUID NOT NULL,
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (thread_id, sender_id, client_id)
);

CREATE INDEX chat_messages_history_idx ON chat_messages (thread_id, id DESC);
