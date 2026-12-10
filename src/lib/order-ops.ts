import "server-only";
import { audit, db, tx } from "@/lib/db";
import { enqueueEmail, flushOutbox } from "@/lib/email";
import { providerByName } from "@/lib/payments";
import { DefiniteProviderError } from "@/lib/payments/types";
import type { ProviderName } from "@/lib/payments/config";
import { releaseStock, returnStock } from "@/lib/stock";
import { siteBase } from "@/lib/payments/config";
import { makeToken } from "@/lib/orders";
import { applySessionClosed, applySessionPaid } from "@/lib/webhook";
import type { Quote } from "@/lib/checkout";

/* eslint-disable @typescript-eslint/no-explicit-any */
type O = Record<string, any>;

/* ---------------- reconcile ---------------- */
/** Settles pending orders whose provider session is over, or whose creation outcome is unknown. */
export async function reconcileOrders(): Promise<{ checked: number; paid: number; released: number; stillOpen: number; errors: number }> {
  const res = { checked: 0, paid: 0, released: 0, stillOpen: 0, errors: 0 };
  const orders = await db.q<O>(
    `SELECT * FROM orders WHERE payment_status = 'pending' AND (session_expires_at < ? OR needs_reconcile = 1) ORDER BY id LIMIT 50`,
    [Date.now()],
  );
  for (const o of orders) {
    res.checked++;
    try {
      const provider = providerByName((o.provider ?? "fake") as ProviderName);
      let sessionId: string | null = o.provider_session_id;
      if (!sessionId) {
        // Creation outcome unknown. Re-issuing with the SAME idempotency key returns the original session if it exists.
        const q = JSON.parse(o.quote_json) as Quote;
        try {
          const s = await provider.createSession({
            orderId: o.id, ref: o.public_ref, email: o.email, locale: o.locale, country: o.ship_country,
            lines: q.lines.map((l) => ({ name: l.name, unitMinor: l.unitMinor, qty: l.qty })),
            shippingMinor: q.shippingMinor, shippingLabel: q.countryName,
            successUrl: `${siteBase()}/${o.locale}/order/${makeToken(o.id, o.token_nonce)}?paid=1`,
            cancelUrl: `${siteBase()}/${o.locale}/cart`, expiresAtMs: Number(o.session_expires_at), idempotencyKey: `order-${o.id}-session`,
          });
          sessionId = s.id;
          await db.exec("UPDATE orders SET provider_session_id = ? WHERE id = ? AND provider_session_id IS NULL", [sessionId, o.id]);
        } catch (e) {
          if (e instanceof DefiniteProviderError) {
            await tx(async (t) => {
              await t.exec("UPDATE orders SET payment_status = 'failed', needs_reconcile = 0 WHERE id = ? AND payment_status = 'pending'", [o.id]);
              await releaseStock(t, o.id);
            });
            res.released++;
          } else res.errors++;
          continue;
        }
      }
      const state = await provider.retrieveSession(sessionId);
      if (state.status === "complete" && state.payload.payment_status === "paid") {
        await tx((t) => applySessionPaid(t, state.payload));
        res.paid++;
      } else if (state.status === "expired") {
        await tx((t) => applySessionClosed(t, sessionId!, "expired"));
        res.released++;
      } else if (Date.now() > Number(o.session_expires_at) && (await provider.expireSession(sessionId))) {
        await tx((t) => applySessionClosed(t, sessionId!, "expired"));
        res.released++;
      } else res.stillOpen++;
    } catch {
      res.errors++;
    }
  }
  await flushOutbox().catch(() => {});
  return res;
}

/* ---------------- refunds ---------------- */
export type RefundResult = { ok: true } | { ok: false; error: string };

export async function refundOrder(orderId: number, amountMinor: number, reason: string, userId: number): Promise<RefundResult> {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) return { ok: false, error: "Importo non valido." };
  const claim = await tx(async (t) => {
    const o = await t.one<O>("SELECT * FROM orders WHERE id = ? FOR UPDATE", [orderId]);
    if (!o) return { error: "Ordine non trovato." } as const;
    if (!["paid", "partially_refunded"].includes(o.payment_status) || !o.provider_payment_ref) return { error: "L'ordine non è rimborsabile." } as const;
    const pending = await t.one<{ s: number }>("SELECT COALESCE(SUM(amount_minor),0) AS s FROM refunds WHERE order_id = ? AND status = 'pending'", [orderId]);
    if (o.refunded_minor + (pending?.s ?? 0) + amountMinor > o.total_minor) return { error: "L'importo supera il residuo rimborsabile." } as const;
    const r = await t.one<{ id: number }>(
      "INSERT INTO refunds (order_id, amount_minor, reason, created_by, created_at) VALUES (?,?,?,?,?) RETURNING id",
      [orderId, amountMinor, reason.slice(0, 200), userId, Date.now()],
    );
    return { refundId: r!.id, ref: o.provider_payment_ref as string, provider: o.provider as ProviderName };
  });
  if ("error" in claim) return { ok: false, error: claim.error as string };

  try {
    const r = await providerByName(claim.provider).refund({ paymentRef: claim.ref, amountMinor, idempotencyKey: `refund-${claim.refundId}` });
    await tx(async (t) => {
      await t.exec("UPDATE refunds SET status = 'succeeded', provider_ref = ? WHERE id = ?", [r.id, claim.refundId]);
      await t.exec(
        `UPDATE orders SET refunded_minor = refunded_minor + ?,
           payment_status = CASE WHEN refunded_minor + ? >= total_minor THEN 'refunded' ELSE 'partially_refunded' END WHERE id = ?`,
        [amountMinor, amountMinor, orderId],
      );
      await enqueueEmail(t, orderId, `refund:${claim.refundId}`, { amount: String(amountMinor) });
      await audit(userId, "order.refund", "order", orderId, `${amountMinor} (${reason})`.slice(0, 200), t);
    });
    await flushOutbox().catch(() => {});
    return { ok: true };
  } catch (e) {
    await db.exec("UPDATE refunds SET status = 'failed', error = ? WHERE id = ?", [String((e as Error).message).slice(0, 300), claim.refundId]);
    await audit(userId, "order.refund_failed", "order", orderId, String((e as Error).message).slice(0, 200));
    return { ok: false, error: "Rimborso non riuscito: " + String((e as Error).message).slice(0, 120) };
  }
}

/* ---------------- email retry ---------------- */
/** Re-queues emails of one order that were not delivered (failed, still pending, or only stored by the fake adapter) and sends them now. */
export async function retryOrderEmails(orderId: number, userId: number): Promise<{ queued: number; sent: number; failed: number }> {
  const queued = await db.exec("UPDATE outbox SET status = 'pending', attempts = 0, last_error = '' WHERE order_id = ? AND status IN ('failed','pending','fake')", [orderId]);
  await audit(userId, "order.email_retry", "order", orderId, `${queued} emails`);
  const r = await flushOutbox(50);
  return { queued, sent: r.sent, failed: r.failed };
}

/* ---------------- fulfilment ---------------- */
export async function markShipped(orderId: number, carrier: string, tracking: string, userId: number): Promise<RefundResult> {
  if (!carrier.trim() || !tracking.trim()) return { ok: false, error: "Corriere e tracking sono obbligatori." };
  const ok = await tx(async (t) => {
    const n = await t.exec(
      `UPDATE orders SET fulfilment_status = 'shipped', shipped_at = ?, carrier = ?, tracking = ?
       WHERE id = ? AND payment_status IN ('paid','partially_refunded') AND fulfilment_status = 'unfulfilled'`,
      [Date.now(), carrier.trim().slice(0, 60), tracking.trim().slice(0, 100), orderId],
    );
    if (n === 0) return false;
    await enqueueEmail(t, orderId, "shipping");
    await audit(userId, "order.shipped", "order", orderId, `${carrier} ${tracking}`.slice(0, 200), t);
    return true;
  });
  if (!ok) return { ok: false, error: "Spedizione non consentita: ordine non pagato, già spedito o in verifica manuale." };
  await flushOutbox().catch(() => {});
  return { ok: true };
}

export async function markDelivered(orderId: number, userId: number) {
  const n = await db.exec("UPDATE orders SET fulfilment_status = 'delivered', delivered_at = ? WHERE id = ? AND fulfilment_status = 'shipped'", [Date.now(), orderId]);
  if (n) await audit(userId, "order.delivered", "order", orderId);
  return n > 0;
}

export async function resolveReview(orderId: number, note: string, userId: number) {
  const n = await db.exec(
    "UPDATE orders SET fulfilment_status = 'unfulfilled', review_reason = '' WHERE id = ? AND fulfilment_status = 'blocked' AND payment_status IN ('paid','partially_refunded')",
    [orderId],
  );
  if (n) {
    await tx(async (t) => {
      await enqueueEmail(t, orderId, "order_confirmation");
      await audit(userId, "order.review_resolved", "order", orderId, note.slice(0, 200), t);
    });
    await flushOutbox().catch(() => {});
  }
  return n > 0;
}

export async function returnToStock(orderId: number, userId: number) {
  return tx(async (t) => {
    const ok = await returnStock(t, orderId);
    if (ok) await audit(userId, "order.stock_returned", "order", orderId, "", t);
    return ok;
  });
}

export async function setFiscal(orderId: number, status: string, ref: string, note: string, userId: number) {
  if (!["to_review", "document_issued", "not_required"].includes(status)) return false;
  const n = await db.exec(
    "UPDATE orders SET fiscal_status = ?, fiscal_ref = ?, fiscal_note = ? WHERE id = ? AND payment_status <> 'pending'",
    [status, ref.slice(0, 80), note.slice(0, 300), orderId],
  );
  if (n) await audit(userId, "order.fiscal", "order", orderId, `${status} ${ref}`.slice(0, 200));
  return n > 0;
}

/* ---------------- withdrawal (guest, no account) ---------------- */
export type WithdrawalResult = { ok: true; at: number; ref: string } | { ok: false; error: "notFound" | "tooMany" };

export async function createWithdrawal(refRaw: string, emailRaw: string, message: string): Promise<WithdrawalResult> {
  const ref = refRaw.trim().toUpperCase();
  const email = emailRaw.trim().toLowerCase();
  const o = await db.one<O>("SELECT * FROM orders WHERE public_ref = ? AND lower(email) = ? AND payment_status <> 'pending'", [ref, email]);
  if (!o) return { ok: false, error: "notFound" };
  const at = Date.now();
  await tx(async (t) => {
    const w = await t.one<{ id: number }>("INSERT INTO withdrawals (order_id, created_at, message) VALUES (?,?,?) RETURNING id", [o.id, at, message.slice(0, 1000)]);
    // Timestamped acknowledgement on a durable medium (email), queued with the request itself.
    await enqueueEmail(t, o.id, `withdrawal_ack:${w!.id}`, { at: new Date(at).toLocaleString(o.locale === "it" ? "it-IT" : "en-IE", { timeZone: "Europe/Rome" }) + " (Europe/Rome)" });
    await audit(null, "withdrawal.received", "order", o.id, `withdrawal ${w!.id}`, t);
  });
  await flushOutbox().catch(() => {});
  return { ok: true, at, ref };
}

export async function updateWithdrawal(id: number, status: string, note: string, userId: number) {
  if (!["received", "accepted", "rejected", "completed"].includes(status)) return false;
  const n = await db.exec("UPDATE withdrawals SET status = ?, staff_note = ?, handled_by = ?, handled_at = ? WHERE id = ?", [status, note.slice(0, 500), userId, Date.now(), id]);
  if (n) await audit(userId, "withdrawal.update", "withdrawal", id, status);
  return n > 0;
}
