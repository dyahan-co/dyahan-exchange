CREATE TABLE p2p_orders (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id),
    owner_nickname VARCHAR(24) NOT NULL,
    side VARCHAR(16) NOT NULL,
    quantity_kum BIGINT NOT NULL,
    price_drub_minor BIGINT NOT NULL,
    hold_id UUID NOT NULL UNIQUE REFERENCES holds(id),
    status VARCHAR(16) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    closed_at TIMESTAMPTZ,

    CONSTRAINT p2p_orders_side_check
        CHECK (side IN ('BUY_KUM', 'SELL_KUM')),
    CONSTRAINT p2p_orders_quantity_check
        CHECK (quantity_kum > 0),
    CONSTRAINT p2p_orders_price_check
        CHECK (price_drub_minor > 0),
    CONSTRAINT p2p_orders_status_check
        CHECK (status IN ('OPEN', 'FILLED', 'CANCELLED', 'EXPIRED')),
    CONSTRAINT p2p_orders_expiry_check
        CHECK (expires_at > created_at),
    CONSTRAINT p2p_orders_closed_state_check
        CHECK (
            (status = 'OPEN' AND closed_at IS NULL)
            OR (status <> 'OPEN' AND closed_at IS NOT NULL)
        )
);

CREATE INDEX p2p_orders_book_idx
    ON p2p_orders (status, side, price_drub_minor, created_at);

CREATE INDEX p2p_orders_owner_history_idx
    ON p2p_orders (owner_id, created_at DESC);

CREATE INDEX p2p_orders_expiry_idx
    ON p2p_orders (expires_at, id)
    WHERE status = 'OPEN';

CREATE UNIQUE INDEX holds_p2p_order_unique
    ON holds (reason, entity_id)
    WHERE reason = 'P2P_ORDER';

CREATE TABLE p2p_trades (
    id UUID PRIMARY KEY,
    order_id UUID NOT NULL UNIQUE REFERENCES p2p_orders(id),
    seller_id UUID NOT NULL REFERENCES users(id),
    buyer_id UUID NOT NULL REFERENCES users(id),
    quantity_kum BIGINT NOT NULL,
    price_drub_minor BIGINT NOT NULL,
    total_drub_minor BIGINT NOT NULL,
    settlement_transaction_id UUID NOT NULL UNIQUE REFERENCES journal_transactions(id),
    settled_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT p2p_trades_participants_check
        CHECK (seller_id <> buyer_id),
    CONSTRAINT p2p_trades_amounts_check
        CHECK (
            quantity_kum > 0
            AND price_drub_minor > 0
            AND total_drub_minor = quantity_kum * price_drub_minor
        )
);

CREATE INDEX p2p_trades_seller_history_idx
    ON p2p_trades (seller_id, settled_at DESC);

CREATE INDEX p2p_trades_buyer_history_idx
    ON p2p_trades (buyer_id, settled_at DESC);

INSERT INTO accounts (
    id,
    account_type,
    system_code,
    currency
)
VALUES (
    gen_random_uuid(),
    'SYSTEM',
    'DRUB_ISSUANCE',
    'DRUB'
);

WITH eligible AS (
    SELECT account.id AS account_id, account.owner_id
    FROM accounts account
    WHERE account.account_type = 'USER'
      AND account.currency = 'DRUB'
      AND NOT EXISTS (
          SELECT 1
          FROM journal_transactions existing_tx
          WHERE existing_tx.actor_id = account.owner_id
            AND existing_tx.operation_type = 'P2P_DRUB_GRANT'
      )
),
grants AS (
    INSERT INTO journal_transactions (
        id,
        actor_id,
        operation_type,
        entity_id,
        idempotency_key,
        request_hash
    )
    SELECT
        gen_random_uuid(),
        eligible.owner_id,
        'P2P_DRUB_GRANT',
        eligible.owner_id,
        'p2p-demo-fund:' || eligible.owner_id,
        repeat('0', 64)
    FROM eligible
    RETURNING id, actor_id
),
funded_users AS (
    UPDATE accounts account
    SET balance_minor = account.balance_minor + 1000000
    FROM grants
    WHERE account.owner_id = grants.actor_id
      AND account.account_type = 'USER'
      AND account.currency = 'DRUB'
    RETURNING account.id AS account_id, grants.id AS transaction_id
),
debited_issuance AS (
    UPDATE accounts account
    SET balance_minor = account.balance_minor - (1000000 * (SELECT count(*) FROM grants))
    WHERE account.account_type = 'SYSTEM'
      AND account.system_code = 'DRUB_ISSUANCE'
      AND account.currency = 'DRUB'
      AND EXISTS (SELECT 1 FROM grants)
    RETURNING account.id AS account_id
),
credit_postings AS (
    INSERT INTO postings (id, transaction_id, account_id, currency, delta_minor)
    SELECT gen_random_uuid(), funded_users.transaction_id, funded_users.account_id, 'DRUB', 1000000
    FROM funded_users
    RETURNING id
)
INSERT INTO postings (id, transaction_id, account_id, currency, delta_minor)
SELECT gen_random_uuid(), grants.id, debited_issuance.account_id, 'DRUB', -1000000
FROM grants
CROSS JOIN debited_issuance;
