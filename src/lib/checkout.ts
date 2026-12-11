import "server-only";
import crypto from "node:crypto";
import { audit, db, tx } from "@/lib/db";
import { getProduct } from "@/data/products";
import { dictionaries, type Locale } from "@/lib/i18n";
import { checkoutStatus, siteBase } from "@/lib/payments/config";
import { providerByName } from "@/lib/payments";
import { DefiniteProviderError } from "@/lib/payments/types";
import { makeToken, newPublicRef, sha256, TOKEN_DAYS } from "@/lib/orders";
import { releaseStock, reserveOne } from "@/lib/stock";
import { recordFailure, tooManyFailures } from "@/lib/auth";

/** Matches the "last updated" date of the terms and withdrawal texts in src/lib/legal.ts; bump both together. */
export const TERMS_VERSION = "2026-12-10";
export const SESSION_MINUTES = 32;
export const MAX_LINES = 20;
export const MAX_QTY = 10;

export type RawLine = { slug: string; qty: number };
export type QuoteLine = {
  productId: number; slug: string; sku: string; name: string; qty: number; unitMinor: number;
  reserves: boolean; snapshot: Record<string, unknown>;
};
export type Quote = {
  lines: QuoteLine[]; itemsMinor: number; shippingMinor: number; totalMinor: number;
  country: string; countryName: string; deliveryDays: string; createdAt: number;
};

export type CheckoutError =
  | "disabled" | "emailInvalid" | "countryRequired" | "termsRequired" | "emptyCart" | "tooMany"
  | "unavailable" | "countryNotAllowed" | "providerRejected" | "providerDown" | "generic";

export type Destination = { country: string; name: string; shipping_minor: number; delivery_days: string };

export async function approvedDestinations(): Promise<Destination[]> {
  return db.q<Destination>(
    "SELECT country, name, shipping_minor, delivery_days FROM destinations WHERE approved = 1 AND shipping_minor IS NOT NULL ORDER BY name",
  );
}

/** Everything is recomputed on the server from the database; client-sent prices and shipping are never read. */
export async function buildQuote(
  locale: Locale, raw: RawLine[], country: string,
): Promise<{ ok: true; quote: Quote } | { ok: false; error: CheckoutError; detail?: string }> {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_LINES) return { ok: false, error: "emptyCart" };
  const dest = await db.one<Destination>(
    "SELECT country, name, shipping_minor, delivery_days FROM destinations WHERE country = ? AND approved = 1 AND shipping_minor IS NOT NULL",
    [String(country).toUpperCase()],
  );
  if (!dest) return { ok: false, error: "countryNotAllowed" };

  const merged = new Map<string, number>();
  for (const l of raw) {
    const qty = Number(l?.qty);
    if (typeof l?.slug !== "string" || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { ok: false, error: "emptyCart" };
    merged.set(l.slug, (merged.get(l.slug) ?? 0) + qty);
  }
  const lines: QuoteLine[] = [];
  for (const [slug, qty] of merged) {
    const found = await getProduct(slug, locale);
    if (!found) return { ok: false, error: "unavailable", detail: slug };
    const { product: p, copy } = found;
    if (p.availability === "sold_out") return { ok: false, error: "unavailable", detail: slug };
    if (p.oneOff && qty > 1) return { ok: false, error: "unavailable", detail: slug };
    if (p.availability === "in_stock" && p.stockOnHand - p.stockReserved < qty) return { ok: false, error: "unavailable", detail: slug };
    lines.push({
      productId: p.id, slug: p.slug, sku: p.sku, name: copy.name, qty, unitMinor: p.priceMinor,
      reserves: p.availability === "in_stock",
      snapshot: {
        locale, name: copy.name, short: copy.short, description: copy.description, materials: copy.materials,
        care: copy.care ?? "", warnings: copy.warnings ?? "", dimensions: p.dimensions, weightG: p.weightG,
        availability: p.availability, leadTimeDays: p.leadTimeDays, personalization: p.personalization,
        priceMinor: p.priceMinor, currency: "EUR", sku: p.sku,
      },
    });
  }
  const itemsMinor = lines.reduce((s, l) => s + l.unitMinor * l.qty, 0);
  const shippingMinor = dest.shipping_minor;
  return {
    ok: true,
    quote: {
      lines, itemsMinor, shippingMinor, totalMinor: itemsMinor + shippingMinor, country: dest.country,
      countryName: dest.name, deliveryDays: dest.delivery_days, createdAt: Date.now(),
    },
  };
}

export type StartResult = { ok: true; url: string; orderId: number } | { ok: false; error: CheckoutError; detail?: string };

export async function startCheckout(input: {
  locale: Locale; lines: RawLine[]; country: string; email: string; termsAccepted: boolean;
  marketing: boolean; clientKey: string;
}): Promise<StartResult> {
  const status = checkoutStatus();
  if (!status.enabled) return { ok: false, error: "disabled" };
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/.test(email) || email.length > 254) return { ok: false, error: "emailInvalid" };
  if (!input.country) return { ok: false, error: "countryRequired" };
  if (!input.termsAccepted) return { ok: false, error: "termsRequired" };

  const rlKey = `checkout:${input.clientKey}`;
  if (await tooManyFailures(rlKey)) return { ok: false, error: "tooMany" };
  await recordFailure(rlKey);

  const q = await buildQuote(input.locale, input.lines, input.country);
  if (!q.ok) return q;
  const quote = q.quote;

  // 1) Reserve stock and create the order in ONE transaction: concurrent buyers of the last unit cannot both succeed.
  const nonce = crypto.randomBytes(16).toString("hex");
  const sessionExpiresAt = Date.now() + SESSION_MINUTES * 60_000;
  let orderId: number;
  let ref: string;
  try {
    ({ orderId, ref } = await tx(async (t) => {
      for (const l of quote.lines) {
        if (l.reserves && !(await reserveOne(t, l.productId, l.qty))) throw new Error("sold-out");
      }
      const now = Date.now();
      const ref = newPublicRef();
      const row = await t.one<{ id: number }>(
        `INSERT INTO orders (created_at, public_ref, token_nonce, token_expires, locale, email, ship_country, items_minor,
           shipping_minor, total_minor, delivery_estimate, marketing_consent, terms_version, quote_json, provider,
           session_expires_at, stock_state)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'held') RETURNING id`,
        [now, ref, nonce, now + TOKEN_DAYS * 86_400_000, input.locale, email, quote.country, quote.itemsMinor, quote.shippingMinor,
         quote.totalMinor, quote.deliveryDays, input.marketing ? 1 : 0, TERMS_VERSION, JSON.stringify(quote), status.provider, sessionExpiresAt],
      );
      const id = row!.id;
      await t.exec("UPDATE orders SET token_hash = ? WHERE id = ?", [sha256(makeToken(id, nonce)), id]);
      for (const l of quote.lines) {
        await t.exec(
          "INSERT INTO order_items (order_id, product_id, snapshot_json, sku, name, qty, unit_minor, reserves) VALUES (?,?,?,?,?,?,?,?)",
          [id, l.productId, JSON.stringify(l.snapshot), l.sku, l.name, l.qty, l.unitMinor, l.reserves ? 1 : 0],
        );
      }
      return { orderId: id, ref };
    }));
  } catch (e) {
    return { ok: false, error: (e as Error).message === "sold-out" ? "unavailable" : "generic" };
  }

  // 2) Ask the provider for a payment session (idempotency key = order id).
  const provider = providerByName(status.provider);
  const token = makeToken(orderId, nonce);
  try {
    const session = await provider.createSession({
      orderId, ref, email, locale: input.locale, country: quote.country,
      lines: quote.lines.map((l) => ({ name: l.name, unitMinor: l.unitMinor, qty: l.qty })),
      shippingMinor: quote.shippingMinor,
      shippingLabel: dictionaries[input.locale].checkout.shippingLabel(quote.countryName),
      successUrl: `${siteBase()}/${input.locale}/order/${token}?paid=1`,
      cancelUrl: `${siteBase()}/${input.locale}/cart`,
      expiresAtMs: sessionExpiresAt, idempotencyKey: `order-${orderId}-session`,
    });
    await db.exec("UPDATE orders SET provider_session_id = ? WHERE id = ?", [session.id, orderId]);
    return { ok: true, url: session.url, orderId };
  } catch (e) {
    if (e instanceof DefiniteProviderError) {
      // The provider refused: no session exists, so releasing is safe.
      await tx(async (t) => {
        await t.exec("UPDATE orders SET payment_status = 'failed' WHERE id = ? AND payment_status = 'pending'", [orderId]);
        await releaseStock(t, orderId);
        await audit(null, "order.session_rejected", "order", orderId, (e as Error).message, t);
      });
      return { ok: false, error: "providerRejected" };
    }
    // Ambiguous (timeout, 5xx): a session may exist. Keep the reservation and let reconcile decide.
    await db.exec("UPDATE orders SET needs_reconcile = 1 WHERE id = ?", [orderId]);
    await audit(null, "order.session_unknown", "order", orderId, String((e as Error).message).slice(0, 200));
    return { ok: false, error: "providerDown" };
  }
}

export type OrderView = Awaited<ReturnType<typeof orderByToken>>;

export async function orderByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
  const o = await db.one<Record<string, any>>( // eslint-disable-line @typescript-eslint/no-explicit-any
    "SELECT * FROM orders WHERE token_hash = ? AND token_expires > ?",
    [sha256(token), Date.now()],
  );
  if (!o) return null;
  const items = await db.q<{ name: string; qty: number; unit_minor: number; sku: string }>(
    "SELECT name, qty, unit_minor, sku FROM order_items WHERE order_id = ? ORDER BY id",
    [o.id],
  );
  return { order: o, items };
}
