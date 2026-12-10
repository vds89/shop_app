import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

// Admin integration tests on a real PostgreSQL (see tests/checkout.test.ts for how to run them).
const BASE = process.env.DATABASE_URL;
const d = BASE ? describe : describe.skip;

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: (k: string, v: string) => void jar.set(k, v), delete: (k: string) => void jar.delete(k) }),
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT:${u}`); }, notFound: () => { throw new Error("NOTFOUND"); } }));

/* eslint-disable @typescript-eslint/no-explicit-any */
let auth: any, actions: any, listing: any, db: any;
let pool: pg.Client;

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
async function redirected(p: Promise<unknown>) { try { await p; return null; } catch (e) { const m = (e as Error).message; if (m.startsWith("REDIRECT:")) return decodeURIComponent(m.slice(9)); throw e; } }

async function mkProduct(slug: string, o: { status?: string; ever?: number; photos?: number; price?: number; nameIt?: string; descIt?: string; stock?: number; reserved?: number } = {}) {
  const now = Date.now();
  const r = await pool.query(
    `INSERT INTO products (slug, sku, category, price_minor, availability, status, ever_published, stock_on_hand, stock_reserved, created_at, updated_at)
     VALUES ($1,$1,'ceramics',$2,'in_stock',$3,$4,$5,$6,$7,$7) RETURNING id`,
    [slug, o.price ?? 1000, o.status ?? "draft", o.ever ?? 0, o.stock ?? 5, o.reserved ?? 0, now],
  );
  const id = Number(r.rows[0].id);
  await pool.query("INSERT INTO product_copy (product_id, locale, name, description) VALUES ($1,'it',$2,$3)", [id, o.nameIt ?? `Nome ${slug}`, o.descIt ?? "descrizione"]);
  for (let i = 0; i < (o.photos ?? 0); i++) {
    await pool.query("INSERT INTO media (id, product_id, position, bytes, width, height, created_at) VALUES ($1,$2,$3,1,1,1,$4)", [crypto.randomBytes(16).toString("hex"), id, i + 1, now]);
  }
  return id;
}
const row = async (id: number) => (await pool.query("SELECT * FROM products WHERE id = $1", [id])).rows[0];

async function loginAs(mfa: boolean, expires?: number) {
  const u = await pool.query("INSERT INTO users (email, pass_hash, totp_enabled, created_at) VALUES ($1,'x',1,$2) ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id", ["admin@example.com", Date.now()]);
  await auth.startSession(Number(u.rows[0].id), mfa);
  if (expires !== undefined) await pool.query("UPDATE sessions SET expires = $1", [expires]);
}

d("admin (real Postgres)", () => {
  beforeAll(async () => {
    const u = new URL(BASE!);
    const admin = new pg.Client({ connectionString: BASE });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS shop_test_admin WITH (FORCE)");
    await admin.query("CREATE DATABASE shop_test_admin");
    await admin.end();
    u.pathname = "/shop_test_admin";
    process.env.DATABASE_URL = u.toString();
    process.env.DATABASE_SSL = "disable";
    process.env.DATA_DIR = path.join(process.env.TEMP ?? ".", "shop-test-data");
    pool = new pg.Client({ connectionString: u.toString() });
    await pool.connect();
    for (const f of fs.readdirSync("migrations").filter((x) => x.endsWith(".sql")).sort()) await pool.query(fs.readFileSync(path.join("migrations", f), "utf8"));
    auth = await import("@/lib/auth");
    actions = await import("@/app/admin/actions");
    listing = await import("@/lib/listing");
    db = (await import("@/lib/db")).db;
  });
  afterAll(async () => {
    await pool?.end();
    const admin = new pg.Client({ connectionString: BASE });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS shop_test_admin WITH (FORCE)").catch(() => {});
    await admin.end();
    fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
  });

  it("every admin gate refuses anonymous, password-only and expired sessions", async () => {
    jar.clear();
    expect(await auth.adminOrNull()).toBeNull();
    expect(await redirected(auth.requireAdmin())).toBe("/admin/login");
    await loginAs(false);
    expect(await auth.adminOrNull()).toBeNull();
    expect(await redirected(auth.requireAdmin())).toBe("/admin/login");
    expect((await auth.pendingMfaUser())?.email).toBe("admin@example.com");
    jar.clear();
    await loginAs(true);
    expect((await auth.adminOrNull())?.email).toBe("admin@example.com");
    await pool.query("UPDATE sessions SET expires = $1", [Date.now() - 1000]);
    expect(await auth.adminOrNull()).toBeNull();
    jar.clear();
    jar.set("admin_session", "forged-token-value");
    expect(await auth.adminOrNull()).toBeNull();
    await pool.query("DELETE FROM sessions");
  });

  it("every state-changing action refuses a non-admin caller and changes nothing", async () => {
    jar.clear();
    const id = await mkProduct("guarded", { status: "published", ever: 1, photos: 1 });
    const probes: [string, Promise<unknown>][] = [
      ["setStatus", actions.setStatusAction(form({ id: String(id), to: "archive" }))],
      ["delete", actions.deleteDraftAction(form({ id: String(id), confirm: "guarded" }))],
      ["stock", actions.adjustStockAction(form({ id: String(id), delta: "5", reason: "x" }))],
      ["duplicate", actions.duplicateAction(form({ id: String(id) }))],
      ["destination", actions.toggleDestinationAction(form({ country: "IT", approve: "1", confirm: "APPROVO" }))],
      ["save", actions.saveProductAction({}, form({ id: String(id), sku: "guarded", price: "1", category: "ceramics", availability: "in_stock", channel: "shop", it_name: "X" }))],
    ];
    for (const [name, p] of probes) expect(await redirected(p), name).toBe("/admin/login");
    const r = await row(id);
    expect(r.status).toBe("published");
    expect(r.stock_on_hand).toBe(5);
    expect((await pool.query("SELECT COUNT(*)::int AS n FROM products WHERE slug LIKE 'guarded%'")).rows[0].n).toBe(1);
    expect((await pool.query("SELECT approved FROM destinations WHERE country = 'IT'")).rows[0].approved).toBe(0);
  });

  it("publish rules: needs name, description, price and a photo; the photo rule is waived once ever published", async () => {
    jar.clear(); await loginAs(true);
    const noPhoto = await mkProduct("p-nophoto", { photos: 0 });
    expect(await redirected(actions.setStatusAction(form({ id: String(noPhoto), to: "publish" })))).toMatch(/mancano: almeno una foto/);
    expect((await row(noPhoto)).status).toBe("draft");
    const noDesc = await mkProduct("p-nodesc", { photos: 1, descIt: "" });
    expect(await redirected(actions.setStatusAction(form({ id: String(noDesc), to: "publish" })))).toMatch(/descrizione italiana/);
    const free = await mkProduct("p-free", { photos: 1, price: 0 });
    expect(await redirected(actions.setStatusAction(form({ id: String(free), to: "publish" })))).toMatch(/prezzo/);
    const ok = await mkProduct("p-ok", { photos: 1 });
    expect(await redirected(actions.setStatusAction(form({ id: String(ok), to: "publish" })))).toMatch(/saved=1/);
    let r = await row(ok); expect(r.status).toBe("published"); expect(r.ever_published).toBe(1);
    await actions.setStatusAction(form({ id: String(ok), to: "unpublish" })).catch(() => {});
    await pool.query("DELETE FROM media WHERE product_id = $1", [ok]);
    expect(await redirected(actions.setStatusAction(form({ id: String(ok), to: "publish" })))).toMatch(/saved=1/);
    r = await row(ok); expect(r.status).toBe("published");
  });

  it("only never-published, unreferenced drafts with the typed SKU can be deleted", async () => {
    jar.clear(); await loginAs(true);
    const published = await mkProduct("d-pub", { status: "published", ever: 1 });
    expect(await redirected(actions.deleteDraftAction(form({ id: String(published), confirm: "d-pub" })))).toMatch(/non consentita/);
    const wasPub = await mkProduct("d-was", { status: "draft", ever: 1 });
    expect(await redirected(actions.deleteDraftAction(form({ id: String(wasPub), confirm: "d-was" })))).toMatch(/non consentita/);
    const draft = await mkProduct("d-draft");
    expect(await redirected(actions.deleteDraftAction(form({ id: String(draft), confirm: "wrong" })))).toMatch(/non consentita/);
    const ordered = await mkProduct("d-ordered");
    const o = await pool.query("INSERT INTO orders (created_at) VALUES ($1) RETURNING id", [Date.now()]);
    await pool.query("INSERT INTO order_items (order_id, product_id, snapshot_json) VALUES ($1,$2,'{}')", [o.rows[0].id, ordered]);
    expect(await redirected(actions.deleteDraftAction(form({ id: String(ordered), confirm: "d-ordered" })))).toMatch(/non consentita/);
    for (const id of [published, wasPub, draft, ordered]) expect(await row(id)).toBeTruthy();
    expect(await redirected(actions.deleteDraftAction(form({ id: String(draft), confirm: "d-draft" })))).toBe("/admin?deleted=1");
    expect(await row(draft)).toBeUndefined();
    await expect(pool.query("DELETE FROM products WHERE id = $1", [ordered])).rejects.toThrow(/foreign key/);
  });

  it("stock adjustments need a reason, are audited, and cannot drop below reserved stock", async () => {
    jar.clear(); await loginAs(true);
    const id = await mkProduct("s-1", { stock: 5, reserved: 2 });
    expect(await redirected(actions.adjustStockAction(form({ id: String(id), delta: "-4", reason: "rotti" })))).toMatch(/sotto la quantità riservata/);
    expect(await redirected(actions.adjustStockAction(form({ id: String(id), delta: "-3", reason: "" })))).toMatch(/motivo/);
    expect(await redirected(actions.adjustStockAction(form({ id: String(id), delta: "0", reason: "x" })))).toMatch(/non valida/);
    expect(await redirected(actions.adjustStockAction(form({ id: String(id), delta: "-3", reason: "rotti" })))).toMatch(/saved=1/);
    expect((await row(id)).stock_on_hand).toBe(2);
    expect((await pool.query("SELECT delta, new_on_hand, reason FROM stock_audit WHERE product_id = $1", [id])).rows).toEqual([{ delta: -3, new_on_hand: 2, reason: "rotti" }]);
    await expect(pool.query("UPDATE products SET stock_reserved = 99 WHERE id = $1", [id])).rejects.toThrow(/check/i);
  });

  it("a destination needs a shipping price before it can be approved, and approval needs the typed word", async () => {
    jar.clear(); await loginAs(true);
    expect(await redirected(actions.toggleDestinationAction(form({ country: "FR", approve: "1", confirm: "no" })))).toMatch(/APPROVO/);
    expect(await redirected(actions.toggleDestinationAction(form({ country: "FR", approve: "1", confirm: "APPROVO" })))).toMatch(/prezzo di spedizione/);
    await pool.query("UPDATE destinations SET shipping_minor = 900 WHERE country = 'FR'");
    expect(await redirected(actions.toggleDestinationAction(form({ country: "FR", approve: "1", confirm: "APPROVO" })))).toMatch(/saved=1/);
    expect((await pool.query("SELECT approved FROM destinations WHERE country = 'FR'")).rows[0].approved).toBe(1);
    await expect(pool.query("UPDATE destinations SET approved = 1 WHERE country = 'DE'")).rejects.toThrow(/destinations_approved_needs_price/);
  });

  it("login throttling locks an identity after repeated failures and clears on success", async () => {
    const key = "login:victim@example.com:1.2.3.4";
    for (let i = 0; i < 4; i++) { await auth.recordFailure(key); expect(await auth.tooManyFailures(key)).toBe(false); }
    await auth.recordFailure(key);
    expect(await auth.tooManyFailures(key)).toBe(true);
    expect(await auth.tooManyFailures("login:other@example.com:1.2.3.4")).toBe(false);
    await auth.clearFailures(key);
    expect(await auth.tooManyFailures(key)).toBe(false);
  });

  it("the listing pack (several products) has the documented structure, quoted CSV, safe folder names and no personal data", async () => {
    jar.clear(); await loginAs(true);
    const a = await mkProduct("lp-a", { nameIt: "=cmd|calc", price: 2800 });
    const b = await mkProduct("lp-b", { nameIt: "Piatto, \"bello\"", price: 1250 });
    const { unzipSync, strFromU8 } = await import("fflate");
    const none = await listing.buildListingPack([]);
    expect(none.ok).toBe(false);
    expect((await listing.buildListingPack(Array.from({ length: 21 }, (_, i) => i + 1))).ok).toBe(false);
    const r = await listing.buildListingPack([a, b, a, 99999]);
    expect(r.ok).toBe(true);
    const files = unzipSync(r.data);
    const names = Object.keys(files).sort();
    expect(names).toContain("manifest.json");
    expect(names).toContain("products.csv");
    expect(names).toContain("channel-checklist.txt");
    expect(names).toContain("lp-a/description-it.txt");
    expect(names).toContain("lp-b/description-it.txt");
    expect(names.every((n) => !n.includes(".."))).toBe(true);
    const csv = strFromU8(files["products.csv"]);
    expect([...files["products.csv"].slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM so spreadsheets read accents correctly
    expect(csv).toContain(`"'=cmd|calc"`);
    expect(csv).toContain('"Piatto, ""bello"""');
    expect(csv.split("\r\n")[0]).toBe('"' + ["sku", "locale", "title", "description", "price_minor", "currency", "condition", "category", "materials", "dimensions", "quantity", "lead_time_days", "primary_image", "product_url"].join('","') + '"');
    const manifest = JSON.parse(strFromU8(files["manifest.json"]));
    expect(manifest.items.length).toBe(2);
    const all = names.map((n) => strFromU8(files[n])).join("\n");
    expect(all).not.toMatch(/@example\.com|order_ref|public_ref|customer/i);
    void db;
  });
});
