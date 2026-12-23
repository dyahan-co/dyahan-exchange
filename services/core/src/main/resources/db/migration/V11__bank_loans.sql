CREATE TABLE bank_loans (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  request_key UUID NOT NULL,
  amount BIGINT NOT NULL CHECK (amount = 10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_at TIMESTAMPTZ NOT NULL,
  repaid_at TIMESTAMPTZ,
  reset_at TIMESTAMPTZ,
  CHECK (repaid_at IS NULL OR reset_at IS NULL),
  UNIQUE (user_id, request_key)
);
CREATE UNIQUE INDEX bank_one_open_loan ON bank_loans(user_id) WHERE repaid_at IS NULL AND reset_at IS NULL;
CREATE INDEX bank_overdue_idx ON bank_loans(due_at) WHERE repaid_at IS NULL AND reset_at IS NULL;
