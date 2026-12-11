import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { audit, db } from "@/lib/db";

const COOKIE = "admin_session";
const SESSION_MS = 8 * 60 * 60 * 1000;
const PARTIAL_MS = 10 * 60 * 1000;
const INVITE_MS = 48 * 60 * 60 * 1000;
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;

export type AdminUser = { id: number; email: string; name: string };

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/* ---------- passwords ---------- */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

const DUMMY_HASH = hashPassword("dummy-password-for-timing");

export function verifyPassword(password: string, stored: string | null): boolean {
  const [, saltHex, hashHex] = (stored ?? DUMMY_HASH).split("$");
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected) && stored !== null;
}

export function passwordProblem(password: string): string | null {
  if (password.length < 12) return "La password deve avere almeno 12 caratteri.";
  if (password.length > 200) return "Password troppo lunga.";
  return null;
}

/* ---------- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ---------- */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function newTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  let out = "";
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return out;
}

function b32decode(s: string): Buffer {
  let bits = "";
  for (const ch of s) bits += B32.indexOf(ch).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export function totpAt(secret: string, step: number): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", b32decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  const code = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 1_000_000).padStart(6, "0");
}

/** Returns the matched time step, or null. Steps at or below `lastStep` are rejected (replay). */
export function matchTotp(secret: string, code: string, lastStep: number, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 30000);
  for (const step of [current - 1, current, current + 1]) {
    if (step > lastStep && crypto.timingSafeEqual(Buffer.from(totpAt(secret, step)), Buffer.from(code))) {
      return step;
    }
  }
  return null;
}

export function otpauthUri(email: string, secret: string): string {
  const issuer = "Casa Bottega";
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/* ---------- rate limiting ---------- */
export async function tooManyFailures(key: string): Promise<boolean> {
  const since = Date.now() - FAIL_WINDOW_MS;
  const r = await db.one<{ n: number }>("SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at > ?", [key, since]);
  return (r?.n ?? 0) >= MAX_FAILS;
}

export async function recordFailure(key: string) {
  await db.exec("INSERT INTO login_attempts (key, at) VALUES (?, ?)", [key, Date.now()]);
  await db.exec("DELETE FROM login_attempts WHERE at < ?", [Date.now() - 24 * 3600 * 1000]);
}

export async function clearFailures(key: string) {
  await db.exec("DELETE FROM login_attempts WHERE key = ?", [key]);
}
/* ---------- invites ---------- */
export async function createInvite(email: string): Promise<string> {
  const token = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();
  const existing = await db.one<{ id: number; pass_hash: string | null }>("SELECT id, pass_hash FROM users WHERE email = ?", [email]);
  if (existing?.pass_hash) throw new Error("Questo utente ha già completato l'invito.");
  if (existing) {
    await db.exec("UPDATE users SET invite_hash = ?, invite_expires = ? WHERE id = ?", [sha256(token), now + INVITE_MS, existing.id]);
  } else {
    await db.exec("INSERT INTO users (email, invite_hash, invite_expires, created_at) VALUES (?,?,?,?)", [email, sha256(token), now + INVITE_MS, now]);
  }
  await audit(null, "invite.create", "user", email);
  return token;
}

export async function userByInvite(token: string) {
  return db.one<{ id: number; email: string; totp_secret: string | null; totp_last_step: number }>(
    "SELECT * FROM users WHERE invite_hash = ? AND invite_expires > ? AND pass_hash IS NULL",
    [sha256(token), Date.now()],
  );
}
/* ---------- sessions ---------- */
export async function startSession(userId: number, mfaOk: boolean) {
  const id = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();
  await db.exec("INSERT INTO sessions (id_hash, user_id, mfa_ok, expires, created_at) VALUES (?,?,?,?,?)", [
    sha256(id), userId, mfaOk ? 1 : 0, now + (mfaOk ? SESSION_MS : PARTIAL_MS), now,
  ]);
  await db.exec("DELETE FROM sessions WHERE expires < ?", [now]);  const jar = await cookies();
  jar.set(COOKIE, id, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor((mfaOk ? SESSION_MS : PARTIAL_MS) / 1000),
  });
}

export async function endSession() {
  const jar = await cookies();
  const id = jar.get(COOKIE)?.value;
  if (id) await db.exec("DELETE FROM sessions WHERE id_hash = ?", [sha256(id)]);
  jar.delete(COOKIE);
}

type SessionRow = { user_id: number; mfa_ok: number; email: string; name: string };

async function currentSession(): Promise<SessionRow | null> {
  const id = (await cookies()).get(COOKIE)?.value;
  if (!id) return null;
  const row = await db.one<SessionRow>(
    `SELECT s.user_id, s.mfa_ok, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id_hash = ? AND s.expires > ?`,
    [sha256(id), Date.now()],
  );  return row ?? null;
}

/** Password-verified but MFA still pending. */
export async function pendingMfaUser(): Promise<AdminUser | null> {
  const s = await currentSession();
  return s && !s.mfa_ok ? { id: s.user_id, email: s.email, name: s.name } : null;
}

export async function upgradeSessionToMfa(userId: number) {
  const jar = await cookies();
  const id = jar.get(COOKIE)?.value;
  if (id) await db.exec("DELETE FROM sessions WHERE id_hash = ?", [sha256(id)]);
  await startSession(userId, true);
}

/** Server-side gate for every admin page and action. */
export async function requireAdmin(): Promise<AdminUser> {
  const s = await currentSession();
  if (!s || !s.mfa_ok) redirect("/admin/login");
  return { id: s.user_id, email: s.email, name: s.name };
}

/** For route handlers: returns null instead of redirecting. */
export async function adminOrNull(): Promise<AdminUser | null> {
  const s = await currentSession();
  return s && s.mfa_ok ? { id: s.user_id, email: s.email, name: s.name } : null;
}
