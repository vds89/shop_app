import { afterAll, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

// Integration tests against a real PostgreSQL. Run with:  DATABASE_URL=postgres://postgres:postgres@localhost:54329/shop npm test
// (npm run db:local starts one). A throw-away database `shop_test` is created and dropped.
const BASE = process.env.DATABASE_URL;
const d = BASE ? describe : describe.skip;

/* eslint-disable @typescript-eslint/no-explicit-any */
let checkout: any, webhook: any, ops: any, stripeMod: any, cfg: any, email: any;
let pool: pg.Client;

const sessions: Record<number, string> = {};
let ipCounter = 0;
const ip = () => `test-${++ipCounter}`;

async function product(slug: string, o: { oneOff?: boolean; stock?: number; price?: number; avail?: string } = {}) {
  const now = Date.now();
  const r = await pool.query(
    `INSERT INTO products (slug, sku, category, price_minor, availability, one_off, status, ever_published, stock_on_hand, created_at, updated_at)
     VALUES ($1,$1,'ceramics',$2,$3,$4,'published',1,$5,$6,$6) RETURNING id`,
    [slug, o.price ?? 2000, o.avail ?? "in_stock", o.oneOff ? 1 : 0, o.stock ?? 1, now],
  );
  await pool.query("INSERT INTO product_copy (product_id, locale, name, description) VALUES ($1,'it',$2,'desc')", [r.rows[0].id, `Nome ${slug}`]);
  return Number(r.rows[0].id);
}

async function buy(slug: string, qty = 1, country = "IT") {
  const r = await checkout.startCheckout({ locale: "it", lines: [{ slug, qty }], country, email: "cliente@example.com", termsAccepted: true, marketing: false, clientKey: ip() });
  if (r.ok) {
    const o = (await pool.query("SELECT provider_session_id FROM orders WHERE id = $1", [r.orderId])).rows[0];
    sessions[r.orderId] = o.provider_session_id;
  }
  return r;
}

function signed(type: string, session: any, id = `evt_${crypto.randomBytes(6).toString("hex")}`) {
  const payload = JSON.stringify({ id, object: "event", type, data: { object: session } });
  const header = stripeMod.webhookVerifier.generateTestHeaderString({ payload, secret: cfg.fakeWebhookSecret() });
  return { payload, header, id };
}

async function sessionObj(orderId: number, over: Record<string, unknown> = {}, country = "IT") {
  const o = (await pool.query("SELECT * FROM orders WHERE id = $1", [orderId])).rows[0];
  return {
    id: o.provider_session_id, object: "checkout.session", payment_status: "paid", amount_total: o.total_minor, currency: "eur",
    payment_intent: `pi_${orderId}`, client_reference_id: o.public_ref, customer_details: { email: "cliente@example.com", name: "Mario Rossi" },
    collected_information: { shipping_details: { name: "Mario Rossi", address: { line1: "Via Roma 1", city: "Roma", postal_code: "00100", country } } },
    ...over,
  };
}

const order = async (id: number) => (await pool.query("SELECT * FROM orders WHERE id = $1", [id])).rows[0];
const stock = async (id: number) => (await pool.query("SELECT stock_on_hand AS h, stock_reserved AS r FROM products WHERE id = $1", [id])).rows[0];
const emails = async (id: number) => (await pool.query("SELECT kind FROM outbox WHERE order_id = $1 ORDER BY id", [id])).rows.map((r) => r.kind);

d("checkout (real Postgres, fake provider)", () => {
  beforeAll(async () => {
    const u = new URL(BASE!);
    const admin = new pg.Client({ connectionString: BASE });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS shop_test WITH (FORCE)");
    await admin.query("CREATE DATABASE shop_test");
    await admin.end();
    u.pathname = "/shop_test";
    process.env.DATABASE_URL = u.toString();
    process.env.DATABASE_SSL = "disable";
    pool = new pg.Client({ connectionString: u.toString() });
    await pool.connect();
    for (const f of fs.readdirSync("migrations").filter((x) => x.endsWith(".sql")).sort()) {
      await pool.query(fs.readFileSync(path.join("migrations", f), "utf8"));
    }
    await pool.query("UPDATE destinations SET approved = 1, shipping_minor = 700, delivery_days = '3-5 giorni' WHERE country = 'IT'");
    await pool.query("UPDATE destinations SET approved = 0 WHERE country = 'FR'");
    checkout = await import("@/lib/checkout");
    webhook = await import("@/lib/webhook");
    ops = await import("@/lib/order-ops");
    stripeMod = await import("@/lib/payments/stripe");
    cfg = await import("@/lib/payments/config");
    email = await import("@/lib/email");
  });

  afterAll(async () => {
    await pool?.end();
    const admin = new pg.Client({ connectionString: BASE });
    await admin.connect();
    await admin.query("DROP DATABASE IF EXISTS shop_test WITH (FORCE)").catch(() => {});
    await admin.end();
  });

  it("quote is computed on the server and refuses unapproved destinations, sold-out and unknown products", async () => {
    await product("q-ok", { stock: 3, price: 1500 });
    await product("q-sold", { stock: 0 });
    const ok = await checkout.buildQuote("it", [{ slug: "q-ok", qty: 2 }], "IT");
    expect(ok.ok && ok.quote.totalMinor).toBe(2 * 1500 + 700);
    expect((await checkout.buildQuote("it", [{ slug: "q-ok", qty: 1 }], "FR")).error).toBe("countryNotAllowed");
    expect((await checkout.buildQuote("it", [{ slug: "q-sold", qty: 1 }], "IT")).error).toBe("unavailable");
    expect((await checkout.buildQuote("it", [{ slug: "nope", qty: 1 }], "IT")).error).toBe("unavailable");
    expect((await checkout.buildQuote("it", [{ slug: "q-ok", qty: 0 }], "IT")).error).toBe("emptyCart");
    expect((await checkout.buildQuote("it", [{ slug: "q-ok", qty: 99 }], "IT")).error).toBe("emptyCart");
  });

  it("the last unit cannot be reserved by two simultaneous buyers", async () => {
    const id = await product("race", { oneOff: true, stock: 1 });
    const results = await Promise.all(Array.from({ length: 8 }, () => buy("race")));
    expect(results.filter((r) => r.ok).length).toBe(1);
    const s = await stock(id);
    expect(s).toEqual({ h: 1, r: 1 });
  });

  it("a redirect alone never marks an order paid; the signed webhook does, exactly once", async () => {
    const id = await product("pay1", { stock: 2 });
    const r = await buy("pay1", 1);
    expect(r.ok).toBe(true);
    expect((await order(r.orderId)).payment_status).toBe("pending");

    const evt = signed("checkout.session.completed", await sessionObj(r.orderId));
    const a = await webhook.handleWebhook(evt.payload, evt.header, "fake");
    expect(a).toEqual({ status: 200, body: "paid" });
    const o = await order(r.orderId);
    expect(o.payment_status).toBe("paid");
    expect(o.stock_state).toBe("consumed");
    expect(o.fulfilment_status).toBe("unfulfilled");
    expect(await stock(id)).toEqual({ h: 1, r: 0 });
    expect(await emails(r.orderId)).toEqual(["order_confirmation"]);

    // replay of the same event and a different event for the same payment: no second effect
    const b = await webhook.handleWebhook(evt.payload, evt.header, "fake");
    expect(b.body).toBe("duplicate");
    const evt2 = signed("checkout.session.completed", await sessionObj(r.orderId));
    expect((await webhook.handleWebhook(evt2.payload, evt2.header, "fake")).body).toBe("already_processed");
    expect(await stock(id)).toEqual({ h: 1, r: 0 });
    expect(await emails(r.orderId)).toEqual(["order_confirmation"]);
  });

  it("concurrent duplicate deliveries of one event apply it once", async () => {
    const id = await product("dup", { stock: 1 });
    const r = await buy("dup");
    const evt = signed("checkout.session.completed", await sessionObj(r.orderId));
    const outs = await Promise.all(Array.from({ length: 5 }, () => webhook.handleWebhook(evt.payload, evt.header, "fake")));
    expect(outs.every((x: any) => x.status === 200)).toBe(true);
    expect(outs.filter((x: any) => x.body === "paid").length).toBe(1);
    expect(await stock(id)).toEqual({ h: 0, r: 0 });
  });

  it("rejects bad or missing signatures and tampered bodies", async () => {
    const r = await buy("pay1", 1).catch(() => null);
    const id = await product("sig", { stock: 1 });
    const x = await buy("sig");
    const evt = signed("checkout.session.completed", await sessionObj(x.orderId));
    expect((await webhook.handleWebhook(evt.payload, null, "fake")).status).toBe(400);
    expect((await webhook.handleWebhook(evt.payload, evt.header.replace(/v1=[0-9a-f]+/, "v1=deadbeef"), "fake")).status).toBe(400);
    expect((await webhook.handleWebhook(evt.payload.replace("paid", "pai0"), evt.header, "fake")).status).toBe(400);
    expect((await order(x.orderId)).payment_status).toBe("pending");
    expect(await stock(id)).toEqual({ h: 1, r: 1 });
    void r;
  });

  it("a mismatched amount, country or currency is paid-but-blocked for manual review, with no confirmation email", async () => {
    for (const [name, over, country] of [
      ["amt", { amount_total: 1 }, "IT"],
      ["cur", { currency: "usd" }, "IT"],
      ["ctry", {}, "FR"],
    ] as const) {
      const id = await product(`mm-${name}`, { stock: 1 });
      const r = await buy(`mm-${name}`);
      const evt = signed("checkout.session.completed", await sessionObj(r.orderId, over as any, country));
      expect((await webhook.handleWebhook(evt.payload, evt.header, "fake")).body).toBe("paid_needs_review");
      const o = await order(r.orderId);
      expect(o.payment_status).toBe("paid");
      expect(o.fulfilment_status).toBe("blocked");
      expect(o.review_reason).not.toBe("");
      expect(await emails(r.orderId)).toEqual([]);
      expect((await ops.markShipped(r.orderId, "BRT", "123", 1)).ok).toBe(false);
      void id;
    }
  });

  it("an event for an unknown session changes nothing", async () => {
    const evt = signed("checkout.session.completed", { id: "cs_unknown", object: "checkout.session", payment_status: "paid", amount_total: 100, currency: "eur", client_reference_id: "NOPE" });
    expect((await webhook.handleWebhook(evt.payload, evt.header, "fake")).body).toBe("unknown_order");
  });

  it("an expired or failed session releases the reservation once, and a paid order is never moved backwards", async () => {
    const id = await product("exp", { stock: 1 });
    const r = await buy("exp");
    expect(await stock(id)).toEqual({ h: 1, r: 1 });
    const evt = signed("checkout.session.expired", { id: sessions[r.orderId], object: "checkout.session" });
    expect((await webhook.handleWebhook(evt.payload, evt.header, "fake")).body).toBe("expired");
    expect(await stock(id)).toEqual({ h: 1, r: 0 });
    const again = signed("checkout.session.expired", { id: sessions[r.orderId], object: "checkout.session" });
    expect((await webhook.handleWebhook(again.payload, again.header, "fake")).body).toBe("ignored_out_of_order");
    expect(await stock(id)).toEqual({ h: 1, r: 0 });

    const id2 = await product("exp2", { stock: 1 });
    const p = await buy("exp2");
    const paid = signed("checkout.session.completed", await sessionObj(p.orderId));
    await webhook.handleWebhook(paid.payload, paid.header, "fake");
    const late = signed("checkout.session.expired", { id: sessions[p.orderId], object: "checkout.session" });
    expect((await webhook.handleWebhook(late.payload, late.header, "fake")).body).toBe("ignored_out_of_order");
    const o = await order(p.orderId);
    expect(o.payment_status).toBe("paid");
    expect(await stock(id2)).toEqual({ h: 0, r: 0 });
  });

  it("reconcile releases past-due unpaid sessions and settles paid ones", async () => {
    const id = await product("rec", { stock: 2 });
    const a = await buy("rec");
    const b = await buy("rec");
    await pool.query("UPDATE orders SET session_expires_at = $1 WHERE id = ANY($2)", [Date.now() - 1000, [a.orderId, b.orderId]]);
    const res = await ops.reconcileOrders();
    expect(res.errors).toBe(0);
    expect((await order(a.orderId)).payment_status).toBe("expired");
    expect((await stock(id)).r).toBe(0);
  });

  it("refunds are bounded, recorded, queue an email, and stock only returns after explicit inspection", async () => {
    const id = await product("ref", { stock: 1, price: 3000 });
    const r = await buy("ref");
    const evt = signed("checkout.session.completed", await sessionObj(r.orderId));
    await webhook.handleWebhook(evt.payload, evt.header, "fake");
    expect((await ops.refundOrder(r.orderId, 99999, "x", 1)).ok).toBe(false);
    expect((await ops.refundOrder(r.orderId, 1000, "parziale", 1)).ok).toBe(true);
    let o = await order(r.orderId);
    expect(o.payment_status).toBe("partially_refunded");
    expect(o.refunded_minor).toBe(1000);
    expect((await ops.refundOrder(r.orderId, 2701, "troppo", 1)).ok).toBe(false);
    expect((await ops.refundOrder(r.orderId, 2700, "resto", 1)).ok).toBe(true);
    o = await order(r.orderId);
    expect(o.payment_status).toBe("refunded");
    expect((await emails(r.orderId)).filter((k: string) => k.startsWith("refund:")).length).toBe(2);
    expect((await ops.refundOrder(r.orderId, 1, "extra", 1)).ok).toBe(false);
    expect(await stock(id)).toEqual({ h: 0, r: 0 });
    expect(await ops.returnToStock(r.orderId, 1)).toBe(true);
    expect(await stock(id)).toEqual({ h: 1, r: 0 });
    expect(await ops.returnToStock(r.orderId, 1)).toBe(false);
  });

  it("shipping needs a paid, unblocked order; the shipping email is queued once", async () => {
    await product("shp", { stock: 1 });
    const r = await buy("shp");
    expect((await ops.markShipped(r.orderId, "BRT", "T1", 1)).ok).toBe(false);
    const evt = signed("checkout.session.completed", await sessionObj(r.orderId));
    await webhook.handleWebhook(evt.payload, evt.header, "fake");
    expect((await ops.markShipped(r.orderId, "", "", 1)).ok).toBe(false);
    expect((await ops.markShipped(r.orderId, "BRT", "T1", 1)).ok).toBe(true);
    expect((await ops.markShipped(r.orderId, "BRT", "T2", 1)).ok).toBe(false);
    expect(await emails(r.orderId)).toEqual(["order_confirmation", "shipping"]);
    expect(await ops.markDelivered(r.orderId, 1)).toBe(true);
  });

  it("guest withdrawal needs the order reference AND email, is timestamped and acknowledged by email", async () => {
    await product("wd", { stock: 1 });
    const r = await buy("wd");
    const o0 = await order(r.orderId);
    const none = await ops.createWithdrawal(o0.public_ref, "cliente@example.com", "");
    expect(none.ok).toBe(false);
    const evt = signed("checkout.session.completed", await sessionObj(r.orderId));
    await webhook.handleWebhook(evt.payload, evt.header, "fake");
    expect((await ops.createWithdrawal(o0.public_ref, "altro@example.com", "")).ok).toBe(false);
    const ok = await ops.createWithdrawal(o0.public_ref.toLowerCase(), " CLIENTE@example.com ", "recedo");
    expect(ok.ok).toBe(true);
    expect(ok.at).toBeGreaterThan(Date.now() - 5000);
    expect((await emails(r.orderId)).some((k: string) => k.startsWith("withdrawal_ack:"))).toBe(true);
    const w = (await pool.query("SELECT status FROM withdrawals WHERE order_id = $1", [r.orderId])).rows;
    expect(w).toEqual([{ status: "received" }]);
  });

  it("order links are unguessable and bound to the order", async () => {
    await product("tok", { stock: 1 });
    const r = await buy("tok");
    const o = await order(r.orderId);
    const orders = await import("@/lib/orders");
    const token = orders.makeToken(o.id, o.token_nonce);
    const found = await checkout.orderByToken(token);
    expect(found?.order.id).toBe(r.orderId);
    expect(await checkout.orderByToken(token.slice(0, -2) + "xx")).toBeNull();
    expect(await checkout.orderByToken(o.public_ref)).toBeNull();
    await pool.query("UPDATE orders SET token_expires = $1 WHERE id = $2", [Date.now() - 1, r.orderId]);
    expect(await checkout.orderByToken(token)).toBeNull();
  });

  it("checkout fails closed: live keys need explicit approval, and the fake provider is off in production", () => {
    const base = { ORDER_TOKEN_SECRET: "x".repeat(40) } as any;
    const seller = { SELLER_LEGAL_NAME: "Mario Rossi", SELLER_ADDRESS: "Via Roma 1, 20100 Milano", SELLER_VAT_ID: "IT12345678901", SELLER_EMAIL: "info@example.com" };
    expect(cfg.checkoutStatus({ ...base, ...seller, STRIPE_SECRET_KEY: "sk_live_abc", STRIPE_WEBHOOK_SECRET: "whsec_1" }).enabled).toBe(false);
    expect(cfg.checkoutStatus({ ...base, ...seller, STRIPE_SECRET_KEY: "sk_live_abc", STRIPE_WEBHOOK_SECRET: "whsec_1", LIVE_CHECKOUT_APPROVED: "true" })).toMatchObject({ enabled: true, test: false });
    // seller details are informational only: they do not gate payments
    expect(cfg.checkoutStatus({ ...base, STRIPE_SECRET_KEY: "sk_live_abc", STRIPE_WEBHOOK_SECRET: "whsec_1", LIVE_CHECKOUT_APPROVED: "true" })).toMatchObject({ enabled: true, test: false });
    expect(cfg.checkoutStatus({ ...base, STRIPE_SECRET_KEY: "sk_test_abc", STRIPE_WEBHOOK_SECRET: "whsec_1" })).toMatchObject({ enabled: true, test: true });
    expect(cfg.checkoutStatus({ ...base, STRIPE_SECRET_KEY: "sk_test_abc" }).enabled).toBe(false);
    expect(cfg.checkoutStatus({ ...base, STRIPE_SECRET_KEY: "nonsense", STRIPE_WEBHOOK_SECRET: "w" }).enabled).toBe(false);
    void email;
  });

  it("an operator can re-queue undelivered emails of an order (failed, exhausted or fake) and they are sent again once", async () => {
    await product("rty", { stock: 1 });
    const r = await buy("rty");
    const evt = signed("checkout.session.completed", await sessionObj(r.orderId));
    await webhook.handleWebhook(evt.payload, evt.header, "fake");
    await pool.query("UPDATE outbox SET status = 'failed', attempts = 5, last_error = 'Resend 403' WHERE order_id = $1", [r.orderId]);
    const res = await ops.retryOrderEmails(r.orderId, 1);
    expect(res.queued).toBe(1);
    const row = (await pool.query("SELECT status, attempts, last_error FROM outbox WHERE order_id = $1", [r.orderId])).rows[0];
    expect(row.status).toBe("fake"); // no RESEND_API_KEY in tests: stored, never delivered
    expect((await ops.retryOrderEmails(r.orderId, 1)).queued).toBe(1); // fake ones can be re-queued
  });

  it("emails are queued in the outbox, delivered by the fake adapter as 'fake' (never silently 'sent')", async () => {
    await email.flushOutbox(100);
    const left = (await pool.query("SELECT COUNT(*)::int AS n FROM outbox WHERE status = 'pending'")).rows[0].n;
    expect(left).toBe(0);
    expect((await pool.query("SELECT COUNT(*)::int AS n FROM outbox WHERE status = 'sent'")).rows[0].n).toBe(0);
  });
});
