import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { seedProducts } from "@/data/seed";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  pass_hash TEXT,
  totp_secret TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  totp_last_step INTEGER NOT NULL DEFAULT 0,
  invite_hash TEXT,
  invite_expires INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mfa_ok INTEGER NOT NULL DEFAULT 0,
  expires INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS login_attempts (
  key TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_attempts ON login_attempts(key, at);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  sku TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'EUR',
  availability TEXT NOT NULL,
  one_off INTEGER NOT NULL DEFAULT 0,
  lead_time_days INTEGER NOT NULL DEFAULT 0,
  personalization INTEGER NOT NULL DEFAULT 0,
  dimensions TEXT NOT NULL DEFAULT '',
  weight_g INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0,
  tone TEXT NOT NULL DEFAULT '#c9a98a',
  placeholder_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft',
  ever_published INTEGER NOT NULL DEFAULT 0,
  stock_on_hand INTEGER NOT NULL DEFAULT 0,
  stock_reserved INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 1,
  channel TEXT NOT NULL DEFAULT 'shop',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS product_copy (
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  locale TEXT NOT NULL,
  name TEXT NOT NULL,
  short TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  materials TEXT NOT NULL DEFAULT '',
  care TEXT NOT NULL DEFAULT '',
  warnings TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (product_id, locale)
);
CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS stock_audit (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  user_id INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  new_on_hand INTEGER NOT NULL,
  reason TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  user_id INTEGER,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS destinations (
  country TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT 'PENDING_ADVISER',
  updated_at INTEGER NOT NULL
);
-- Order tables exist so that referenced products can never be deleted (checkout stage fills them).
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  snapshot_json TEXT NOT NULL
);
`;

type G = typeof globalThis & { __shopDb?: DatabaseSync };

export const dataDir = path.resolve(process.env.DATA_DIR ?? "data");
export const mediaDir = path.join(dataDir, "media");

function open(): DatabaseSync {
  fs.mkdirSync(mediaDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "shop.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  seed(db);
  return db;
}

function seed(db: DatabaseSync) {
  const now = Date.now();
  const hasProducts = db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number };
  if (hasProducts.n === 0) {
    db.exec("BEGIN");
    try {
      const insP = db.prepare(
        `INSERT INTO products (slug, sku, category, price_minor, availability, one_off, lead_time_days,
          personalization, dimensions, weight_g, featured, tone, placeholder_count, status, ever_published,
          stock_on_hand, low_stock_threshold, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'published', 1, ?, 1, ?, ?)`,
      );
      const insC = db.prepare(
        `INSERT INTO product_copy (product_id, locale, name, short, description, materials, care, warnings)
         VALUES (?,?,?,?,?,?,?,?)`,
      );
      for (const p of seedProducts) {
        const stock = p.availability === "sold_out" ? 0 : p.oneOff ? 1 : 5;
        const r = insP.run(
          p.slug, p.sku, p.category, p.priceMinor, p.availability, p.oneOff ? 1 : 0, p.leadTimeDays,
          p.personalization ? 1 : 0, p.dimensions, p.weightG, p.featured ? 1 : 0, p.tone,
          p.placeholderCount, stock, now, now,
        );
        for (const [locale, c] of Object.entries(p.copy)) {
          if (!c) continue;
          insC.run(Number(r.lastInsertRowid), locale, c.name, c.short, c.description, c.materials, c.care ?? "", c.warnings ?? "");
        }
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  const dest = db.prepare("SELECT COUNT(*) AS n FROM destinations").get() as { n: number };
  if (dest.n === 0) {
    const ins = db.prepare("INSERT INTO destinations (country, name, approved, updated_at) VALUES (?,?,0,?)");
    for (const [c, n] of [["IT", "Italia"], ["FR", "Francia"], ["DE", "Germania"], ["ES", "Spagna"], ["AT", "Austria"]]) {
      ins.run(c, n, now);
    }
  }
}

export function db(): DatabaseSync {
  const g = globalThis as G;
  g.__shopDb ??= open();
  return g.__shopDb;
}

export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    d.exec("COMMIT");
    return r;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

export function audit(userId: number | null, action: string, entity: string, entityId: string | number, detail = "") {
  db()
    .prepare("INSERT INTO audit_log (user_id, action, entity, entity_id, detail, at) VALUES (?,?,?,?,?,?)")
    .run(userId, action, entity, String(entityId), detail.slice(0, 500), Date.now());
}
