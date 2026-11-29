-- 001_init: schema for the handmade shop (Postgres / Supabase).
-- Timestamps are epoch milliseconds (BIGINT). Booleans are SMALLINT 0/1 to keep the app code unchanged.

CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  pass_hash TEXT,
  totp_secret TEXT,
  totp_enabled SMALLINT NOT NULL DEFAULT 0,
  totp_last_step BIGINT NOT NULL DEFAULT 0,
  invite_hash TEXT,
  invite_expires BIGINT,
  created_at BIGINT NOT NULL
);

CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mfa_ok SMALLINT NOT NULL DEFAULT 0,
  expires BIGINT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE login_attempts (
  key TEXT NOT NULL,
  at BIGINT NOT NULL
);
CREATE INDEX idx_login_attempts ON login_attempts(key, at);

CREATE TABLE products (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  sku TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'EUR',
  availability TEXT NOT NULL,
  one_off SMALLINT NOT NULL DEFAULT 0,
  lead_time_days INTEGER NOT NULL DEFAULT 0,
  personalization SMALLINT NOT NULL DEFAULT 0,
  dimensions TEXT NOT NULL DEFAULT '',
  weight_g INTEGER NOT NULL DEFAULT 0,
  featured SMALLINT NOT NULL DEFAULT 0,
  tone TEXT NOT NULL DEFAULT '#c9a98a',
  placeholder_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  ever_published SMALLINT NOT NULL DEFAULT 0,
  stock_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (stock_on_hand >= 0),
  stock_reserved INTEGER NOT NULL DEFAULT 0 CHECK (stock_reserved >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 1,
  channel TEXT NOT NULL DEFAULT 'shop',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  CHECK (stock_reserved <= stock_on_hand)
);

CREATE TABLE product_copy (
  product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  locale TEXT NOT NULL,
  name TEXT NOT NULL,
  short TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  materials TEXT NOT NULL DEFAULT '',
  care TEXT NOT NULL DEFAULT '',
  warnings TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (product_id, locale)
);

-- Photos: the private original lives at originals/<id>, the cleaned JPEG at derivatives/<id>.jpg.
CREATE TABLE media (
  id TEXT PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  has_original SMALLINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_media_product ON media(product_id, position);

CREATE TABLE stock_audit (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES products(id),
  user_id BIGINT NOT NULL,
  delta INTEGER NOT NULL,
  new_on_hand INTEGER NOT NULL,
  reason TEXT NOT NULL,
  at BIGINT NOT NULL
);

CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  at BIGINT NOT NULL
);

CREATE TABLE destinations (
  country TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  approved SMALLINT NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT 'PENDING_ADVISER',
  updated_at BIGINT NOT NULL
);

-- Order tables exist now so referenced products can never be deleted; the checkout stage fills them.
CREATE TABLE orders (
  id BIGSERIAL PRIMARY KEY,
  created_at BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE order_items (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  product_id BIGINT NOT NULL REFERENCES products(id),
  snapshot_json TEXT NOT NULL
);

-- SECURITY: Supabase exposes the public schema through its REST API with the public anon key.
-- Row Level Security with no policies denies all of that access. The app connects directly as the
-- database owner role (which bypasses RLS), so nothing changes for it.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_copy ENABLE ROW LEVEL SECURITY;
ALTER TABLE media ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE destinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;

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
