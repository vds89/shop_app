// Creates a one-time, 48h admin invite and prints the link. No email is sent.
// Works against whichever database the environment points to. Usage: npm run admin:invite -- you@example.com
import pg from "pg";
import crypto from "node:crypto";

pg.types.setTypeParser(20, (v) => Number(v));
const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Usage: npm run admin:invite -- you@example.com");
  process.exit(1);
}
const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING;
if (!raw) {
  console.error("Set DATABASE_URL (local) or POSTGRES_URL (Supabase).");
  process.exit(1);
}
const url = new URL(raw);
url.searchParams.delete("sslmode");
url.searchParams.delete("supa");
const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
const client = new pg.Client({
  connectionString: url.toString(),
  ssl: process.env.DATABASE_SSL === "disable" || local ? false : { rejectUnauthorized: false },
});
await client.connect();
try {
  const token = crypto.randomBytes(32).toString("base64url");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const expires = Date.now() + 48 * 3600 * 1000;
  const { rows } = await client.query("SELECT id, pass_hash FROM users WHERE email = $1", [email]);
  if (rows[0]?.pass_hash) {
    console.error("This user has already activated their account.");
    process.exit(1);
  }
  if (rows[0]) await client.query("UPDATE users SET invite_hash = $1, invite_expires = $2 WHERE id = $3", [hash, expires, rows[0].id]);
  else await client.query("INSERT INTO users (email, invite_hash, invite_expires, created_at) VALUES ($1,$2,$3,$4)", [email, hash, expires, Date.now()]);
  await client.query("INSERT INTO audit_log (user_id, action, entity, entity_id, detail, at) VALUES (NULL,'invite.create','user',$1,'cli',$2)", [email, Date.now()]);
  let base = "http://localhost:3000";
try { base = new URL(process.env.SITE_URL || base).origin; } catch { /* keep default */ }
  console.log(`\nInvite for ${email} (valid 48h, single use):\n${base}/admin/invite/${token}\n`);
} finally {
  await client.end();
}
