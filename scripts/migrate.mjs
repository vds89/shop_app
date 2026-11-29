// Applies SQL files from ./migrations in order, once each. Usage: npm run db:migrate
// Uses the direct (non-pooled) connection when available, since DDL should not go through a transaction pooler.
import pg from "pg";
import fs from "node:fs";
import path from "node:path";

pg.types.setTypeParser(20, (v) => Number(v));

// Candidates in order of preference. The direct connection can be IPv6-only (unreachable from some build
// environments), so fall back to the pooled URL, which also accepts DDL.
const candidates = [process.env.DATABASE_URL, process.env.POSTGRES_URL_NON_POOLING, process.env.POSTGRES_URL].filter(Boolean);
if (candidates.length === 0) {
  console.error("Set DATABASE_URL (local) or POSTGRES_URL / POSTGRES_URL_NON_POOLING (Supabase).");
  process.exit(1);
}

async function connect() {
  let lastError;
  for (const raw of candidates) {
    const url = new URL(raw);
    url.searchParams.delete("sslmode");
    url.searchParams.delete("supa");
    const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    const ssl = process.env.DATABASE_SSL === "disable" || local ? false : { rejectUnauthorized: false };
    const c = new pg.Client({ connectionString: url.toString(), ssl, connectionTimeoutMillis: 15000 });
    try {
      await c.connect();
      console.log(`connected to ${url.hostname}:${url.port || 5432}`);
      return c;
    } catch (e) {
      lastError = e;
      console.warn(`could not connect to ${url.hostname}: ${e.message}`);
    }
  }
  throw lastError;
}

const client = await connect();try {
  await client.query("SELECT pg_advisory_lock(7263548)");
  await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL)");
  await client.query("ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY");
  const done = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const dir = path.resolve("migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  let applied = 0;
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name, applied_at) VALUES ($1, $2)", [f, Date.now()]);
      await client.query("COMMIT");
      console.log(`applied ${f}`);
      applied++;
    } catch (e) {
      await client.query("ROLLBACK");
      console.error(`FAILED ${f}: ${e.message}`);
      process.exitCode = 1;
      break;
    }
  }
  if (!applied && !process.exitCode) console.log("database is up to date");
} finally {
  await client.query("SELECT pg_advisory_unlock(7263548)").catch(() => {});
  await client.end();
}
