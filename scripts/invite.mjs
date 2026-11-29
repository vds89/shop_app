// Creates a one-time, 48h admin invite and prints the link. No email is sent.
// Usage: npm run admin:invite -- owner@example.com
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Usage: npm run admin:invite -- you@example.com");
  process.exit(1);
}
const dataDir = path.resolve(process.env.DATA_DIR ?? "data");
const dbFile = path.join(dataDir, "shop.db");
if (!fs.existsSync(dbFile)) {
  console.error("Database not found. Start the app once (npm run dev) so it is created, then retry.");
  process.exit(1);
}
const db = new DatabaseSync(dbFile);
db.exec("PRAGMA busy_timeout = 5000");
const token = crypto.randomBytes(32).toString("base64url");
const hash = crypto.createHash("sha256").update(token).digest("hex");
const expires = Date.now() + 48 * 3600 * 1000;
const existing = db.prepare("SELECT id, pass_hash FROM users WHERE email = ?").get(email);
if (existing?.pass_hash) {
  console.error("This user has already activated their account.");
  process.exit(1);
}
if (existing) db.prepare("UPDATE users SET invite_hash = ?, invite_expires = ? WHERE id = ?").run(hash, expires, existing.id);
else db.prepare("INSERT INTO users (email, invite_hash, invite_expires, created_at) VALUES (?,?,?,?)").run(email, hash, expires, Date.now());
db.prepare("INSERT INTO audit_log (user_id, action, entity, entity_id, detail, at) VALUES (NULL,'invite.create','user',?, 'cli', ?)").run(email, Date.now());
const base = process.env.SITE_URL ?? "http://localhost:3000";
console.log(`\nInvite for ${email} (valid 48h, single use):\n${base}/admin/invite/${token}\n`);
