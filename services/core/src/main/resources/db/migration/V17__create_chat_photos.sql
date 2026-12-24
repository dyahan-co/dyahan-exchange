CREATE TABLE chat_photos (
                           message_id BIGINT PRIMARY KEY REFERENCES chat_messages(id) ON DELETE CASCADE,
                           content_type VARCHAR(32) NOT NULL
                             CHECK (content_type IN ('image/jpeg', 'image/png')),
                           image_bytes BYTEA NOT NULL
                             CHECK (octet_length(image_bytes) BETWEEN 1 AND 5242880),
                           source_hash VARCHAR(64) NOT NULL
);
