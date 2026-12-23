CREATE TABLE p2p_offers (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES users(id),
  request_key UUID NOT NULL,
  side VARCHAR(4) NOT NULL CHECK (side IN ('BUY','SELL')),
  quantity BIGINT NOT NULL CHECK (quantity > 0),
  price BIGINT NOT NULL CHECK (price > 0),
  terms VARCHAR(500) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL CHECK (status IN ('OPEN','TRADING','COMPLETED','CANCELLED','EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE(owner_id, request_key)
);
CREATE TABLE p2p_trades (
  id UUID PRIMARY KEY,
  offer_id UUID NOT NULL UNIQUE REFERENCES p2p_offers(id),
  taker_id UUID NOT NULL REFERENCES users(id),
  status VARCHAR(16) NOT NULL CHECK (status IN ('ACTIVE','COMPLETED','CANCELLED','EXPIRED')),
  maker_confirmed BOOLEAN NOT NULL DEFAULT false,
  taker_confirmed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX p2p_offers_book_idx ON p2p_offers(status, side, price);
CREATE INDEX p2p_trades_expiry_idx ON p2p_trades(status, expires_at);
