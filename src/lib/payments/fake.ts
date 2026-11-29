import "server-only";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { fakeBaseUrl } from "./config";
import type { PaymentProvider, SessionPayload } from "./types";

/**
 * Local fake provider. It never touches a network or a real payment method; the "payment page" is
 * /fake-pay/<session>, which feeds signed events through the same webhook code as Stripe.
 */
export const fakeProvider: PaymentProvider = {
  name: "fake",
  async createSession() {
    const id = `cs_fake_${crypto.randomBytes(12).toString("hex")}`;
    return { id, url: `${fakeBaseUrl()}/fake-pay/${id}` };
  },
  async retrieveSession(id) {
    const o = await db.one<{ payment_status: string; session_expires_at: number | null; total_minor: number; public_ref: string; email: string }>(
      "SELECT payment_status, session_expires_at, total_minor, public_ref, email FROM orders WHERE provider_session_id = ?",
      [id],
    );
    const paid = o?.payment_status === "paid";
    const expired = !paid && !!o?.session_expires_at && Date.now() > o.session_expires_at;
    const payload: SessionPayload = {
      id, payment_status: paid ? "paid" : "unpaid", amount_total: o?.total_minor ?? null, currency: "eur",
      payment_intent: null, client_reference_id: o?.public_ref ?? null, email: o?.email ?? null, name: null, country: null, address: null,
    };
    return { status: paid ? "complete" : expired ? "expired" : "open", payload };
  },
  async expireSession() {
    return true;
  },
  async refund() {
    return { id: `re_fake_${crypto.randomBytes(8).toString("hex")}` };
  },
};
