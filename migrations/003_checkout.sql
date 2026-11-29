-- 003_checkout: orders, payments, outbox, refunds, withdrawals, shipping prices.
-- payment / fulfilment / fiscal / stock states are kept in separate columns on purpose.

ALTER TABLE orders DROP COLUMN status;
ALTER TABLE orders
  ADD COLUMN public_ref TEXT UNIQUE,
  ADD COLUMN token_nonce TEXT,
  ADD COLUMN token_hash TEXT UNIQUE,
  ADD COLUMN token_expires BIGINT,
  ADD COLUMN locale TEXT NOT NULL DEFAULT 'it',
  ADD COLUMN email TEXT NOT NULL DEFAULT '',
  ADD COLUMN customer_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN ship_country TEXT NOT NULL DEFAULT '',
  ADD COLUMN ship_address_json TEXT NOT NULL DEFAULT '',
  ADD COLUMN items_minor INTEGER NOT NULL DEFAULT 0 CHECK (items_minor >= 0),
  ADD COLUMN shipping_minor INTEGER NOT NULL DEFAULT 0 CHECK (shipping_minor >= 0),
  ADD COLUMN total_minor INTEGER NOT NULL DEFAULT 0 CHECK (total_minor >= 0),
  ADD COLUMN currency TEXT NOT NULL DEFAULT 'EUR',
  ADD COLUMN delivery_estimate TEXT NOT NULL DEFAULT '',
  ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending','paid','failed','expired','partially_refunded','refunded')),
  ADD COLUMN fulfilment_status TEXT NOT NULL DEFAULT 'unfulfilled'
    CHECK (fulfilment_status IN ('unfulfilled','blocked','shipped','delivered','cancelled')),
  ADD COLUMN fiscal_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (fiscal_status IN ('not_started','to_review','document_issued','not_required')),
  ADD COLUMN stock_state TEXT NOT NULL DEFAULT 'held'
    CHECK (stock_state IN ('none','held','consumed','released','returned')),
  ADD COLUMN provider TEXT,
  ADD COLUMN provider_session_id TEXT UNIQUE,
  ADD COLUMN provider_payment_ref TEXT,
  ADD COLUMN session_expires_at BIGINT,
  ADD COLUMN needs_reconcile SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN review_reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN marketing_consent SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN terms_version TEXT NOT NULL DEFAULT '',
  ADD COLUMN quote_json TEXT NOT NULL DEFAULT '',
  ADD COLUMN paid_at BIGINT,
  ADD COLUMN shipped_at BIGINT,
  ADD COLUMN delivered_at BIGINT,
  ADD COLUMN carrier TEXT NOT NULL DEFAULT '',
  ADD COLUMN tracking TEXT NOT NULL DEFAULT '',
  ADD COLUMN refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  ADD COLUMN fiscal_ref TEXT NOT NULL DEFAULT '',
  ADD COLUMN fiscal_note TEXT NOT NULL DEFAULT '';

CREATE INDEX idx_orders_payment ON orders(payment_status, session_expires_at);

-- snapshot_json (already present) keeps the product copy exactly as purchased; these columns are the money facts.
ALTER TABLE order_items
  ADD COLUMN sku TEXT NOT NULL DEFAULT '',
  ADD COLUMN name TEXT NOT NULL DEFAULT '',
  ADD COLUMN qty INTEGER NOT NULL DEFAULT 1 CHECK (qty > 0),
  ADD COLUMN unit_minor INTEGER NOT NULL DEFAULT 0 CHECK (unit_minor >= 0),
  ADD COLUMN reserves SMALLINT NOT NULL DEFAULT 1;
CREATE INDEX idx_order_items_order ON order_items(order_id);

-- One row per processed provider event: the primary key makes replays and concurrent duplicates harmless.
CREATE TABLE payment_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at BIGINT NOT NULL,
  outcome TEXT NOT NULL DEFAULT ''
);

-- Durable outbox: emails are queued in the same transaction as the state change and sent afterwards.
CREATE TABLE outbox (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','fake')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  sent_at BIGINT,
  UNIQUE (order_id, kind)
);

CREATE TABLE refunds (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed')),
  provider_ref TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  created_by BIGINT,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_refunds_order ON refunds(order_id);

CREATE TABLE withdrawals (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  created_at BIGINT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','accepted','rejected','completed')),
  staff_note TEXT NOT NULL DEFAULT '',
  handled_by BIGINT,
  handled_at BIGINT
);
CREATE INDEX idx_withdrawals_order ON withdrawals(order_id);

-- A destination can only be approved with a shipping price set (PENDING_OWNER until the owner enters carrier rates).
ALTER TABLE destinations
  ADD COLUMN shipping_minor INTEGER CHECK (shipping_minor >= 0),
  ADD COLUMN delivery_days TEXT NOT NULL DEFAULT '';
ALTER TABLE destinations ADD CONSTRAINT destinations_approved_needs_price
  CHECK (approved = 0 OR shipping_minor IS NOT NULL);

ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE withdrawals ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
  END IF;
END $$;
