import "server-only";
import { audit, tx, type Db } from "@/lib/db";
import { enqueueEmail, flushOutbox } from "@/lib/email";
import { checkoutStatus, webhookSecretFor, type ProviderName } from "@/lib/payments/config";
import { fromStripeSession, webhookVerifier } from "@/lib/payments/stripe";
import type { SessionPayload } from "@/lib/payments/types";
import { consumeStock, reclaimStock, releaseStock } from "@/lib/stock";

type Order = {
  id: number; public_ref: string; total_minor: number; ship_country: string; email: string;
  payment_status: string; stock_state: string; provider_session_id: string | null; fulfilment_status: string;
  refunded_minor: number; provider: string | null;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type StripeEventLike = { id: string; type: string; data: { object: any } };

export type Outcome =
  | "paid" | "paid_needs_review" | "already_processed" | "ignored_unpaid" | "unknown_order"
  | "expired" | "failed" | "ignored_out_of_order" | "refund_recorded" | "dispute_flagged" | "ignored" | "duplicate";

/** Marks an order paid exactly once (state-guarded), consumes stock, and queues the confirmation. */
export async function applySessionPaid(t: Db, p: SessionPayload): Promise<Outcome> {
  if (p.payment_status !== "paid") return "ignored_unpaid";
  let o = await t.one<Order>("SELECT * FROM orders WHERE provider_session_id = ? FOR UPDATE", [p.id]);
  if (!o && p.client_reference_id) {
    // The webhook can beat the write that stores the session id; accept only a matching, still-unbound reference.
    o = await t.one<Order>("SELECT * FROM orders WHERE public_ref = ? AND provider_session_id IS NULL FOR UPDATE", [p.client_reference_id]);
    if (o) await t.exec("UPDATE orders SET provider_session_id = ? WHERE id = ?", [p.id, o.id]);
  }
  if (!o) {
    await audit(null, "payment.unknown_session", "payment", p.id, "paid event for an unknown order; ignored", t);
    return "unknown_order";
  }

  const reasons: string[] = [];
  if (p.client_reference_id && p.client_reference_id !== o.public_ref) reasons.push("reference_mismatch");
  if (p.amount_total !== o.total_minor) reasons.push(`amount_mismatch(${p.amount_total} vs ${o.total_minor})`);
  if ((p.currency ?? "").toLowerCase() !== "eur") reasons.push(`currency(${p.currency})`);
  const country = (p.country ?? "").toUpperCase();
  if (!country || country !== o.ship_country) {
    reasons.push(`country_mismatch(${country || "none"} vs ${o.ship_country})`);
  } else if (!(await t.one("SELECT 1 FROM destinations WHERE country = ? AND approved = 1", [country]))) {
    reasons.push(`country_not_approved(${country})`);
  }

  const moved = await t.exec(
    `UPDATE orders SET payment_status = 'paid', paid_at = ?, provider_payment_ref = ?, fiscal_status = 'to_review',
       email = COALESCE(NULLIF(?, ''), email), customer_name = COALESCE(NULLIF(?, ''), customer_name),
       ship_address_json = ?, needs_reconcile = 0
     WHERE id = ? AND payment_status IN ('pending','expired','failed')`,
    [Date.now(), p.payment_intent, p.email ?? "", p.name ?? "", JSON.stringify(p.address ?? {}), o.id],
  );
  if (moved === 0) return "already_processed";

  if (o.stock_state === "held") await consumeStock(t, o.id);
  else if (o.stock_state === "released") {
    try {
      await t.exec("SAVEPOINT reclaim");
      await reclaimStock(t, o.id);
      await t.exec("RELEASE SAVEPOINT reclaim");
    } catch {
      await t.exec("ROLLBACK TO SAVEPOINT reclaim");
      reasons.push("paid_after_release_no_stock");
    }
  }

  if (reasons.length) {
    await t.exec("UPDATE orders SET review_reason = ?, fulfilment_status = 'blocked' WHERE id = ?", [reasons.join("; "), o.id]);
    await audit(null, "payment.needs_review", "order", o.id, reasons.join("; "), t);
    return "paid_needs_review";
  }
  await enqueueEmail(t, o.id, "order_confirmation");
  await audit(null, "payment.paid", "order", o.id, p.id, t);
  return "paid";
}

/** pending -> expired/failed and release the reservation. A paid order is never moved backwards. */
export async function applySessionClosed(t: Db, sessionId: string, to: "expired" | "failed"): Promise<Outcome> {
  const o = await t.one<Order>("SELECT * FROM orders WHERE provider_session_id = ? FOR UPDATE", [sessionId]);
  if (!o) return "unknown_order";
  const moved = await t.exec("UPDATE orders SET payment_status = ?, needs_reconcile = 0 WHERE id = ? AND payment_status = 'pending'", [to, o.id]);
  if (moved === 0) return "ignored_out_of_order";
  await releaseStock(t, o.id);
  await audit(null, `payment.${to}`, "order", o.id, sessionId, t);
  return to;
}

async function applyChargeRefunded(t: Db, charge: any): Promise<Outcome> {
  const pi = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
  const o = pi ? await t.one<Order>("SELECT * FROM orders WHERE provider_payment_ref = ? FOR UPDATE", [pi]) : undefined;
  if (!o || !["paid", "partially_refunded", "refunded"].includes(o.payment_status)) return "unknown_order";
  const refunded = Math.max(o.refunded_minor, Number(charge.amount_refunded) || 0);
  const status = refunded >= o.total_minor ? "refunded" : refunded > 0 ? "partially_refunded" : o.payment_status;
  await t.exec("UPDATE orders SET refunded_minor = ?, payment_status = ? WHERE id = ?", [refunded, status, o.id]);
  await audit(null, "payment.refund_event", "order", o.id, `refunded ${refunded}`, t);
  return "refund_recorded";
}

async function applyDispute(t: Db, dispute: any): Promise<Outcome> {
  const pi = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
  const o = pi ? await t.one<Order>("SELECT * FROM orders WHERE provider_payment_ref = ? FOR UPDATE", [pi]) : undefined;
  if (!o) return "unknown_order";
  await t.exec(
    `UPDATE orders SET review_reason = CASE WHEN review_reason = '' THEN 'dispute' ELSE review_reason || '; dispute' END,
       fulfilment_status = CASE WHEN fulfilment_status = 'unfulfilled' THEN 'blocked' ELSE fulfilment_status END WHERE id = ?`,
    [o.id],
  );
  await audit(null, "payment.dispute", "order", o.id, String(dispute.id ?? ""), t);
  return "dispute_flagged";
}

async function applyEvent(t: Db, e: StripeEventLike): Promise<Outcome> {
  switch (e.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      return applySessionPaid(t, fromStripeSession(e.data.object));
    case "checkout.session.expired":
      return applySessionClosed(t, e.data.object.id, "expired");
    case "checkout.session.async_payment_failed":
      return applySessionClosed(t, e.data.object.id, "failed");
    case "charge.refunded":
      return applyChargeRefunded(t, e.data.object);
    case "charge.dispute.created":
      return applyDispute(t, e.data.object);
    default:
      return "ignored";
  }
}

/**
 * Verifies the signature against the RAW body, then applies the event once. The dedupe row and the state change
 * share a transaction: a crash rolls both back (the provider retries), a replay hits the primary key and is a no-op.
 */
export async function handleWebhook(raw: string, signature: string | null, provider?: ProviderName): Promise<{ status: number; body: string }> {
  const status = checkoutStatus();
  const name: ProviderName | null = provider ?? (status.enabled ? status.provider : null);
  const secret = name ? webhookSecretFor(name) : null;
  if (!name || !secret || !signature) return { status: 400, body: "not configured or unsigned" };
  let event: StripeEventLike;
  try {
    event = webhookVerifier.constructEvent(raw, signature, secret) as unknown as StripeEventLike;
  } catch {
    return { status: 400, body: "bad signature" };
  }
  try {
    const outcome = await tx(async (t) => {
      const ins = await t.exec(
        "INSERT INTO payment_events (id, type, received_at, outcome) VALUES (?,?,?, 'processing') ON CONFLICT (id) DO NOTHING",
        [event.id, event.type, Date.now()],
      );
      if (ins === 0) return "duplicate" as Outcome;
      const out = await applyEvent(t, event);
      await t.exec("UPDATE payment_events SET outcome = ? WHERE id = ?", [out, event.id]);
      return out;
    });
    await flushOutbox().catch(() => {});
    return { status: 200, body: outcome };
  } catch {
    return { status: 500, body: "processing failed" };
  }
}
