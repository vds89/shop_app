import "server-only";
import Stripe from "stripe";
import { DefiniteProviderError, type PaymentProvider, type SessionPayload } from "./types";

let client: Stripe | null = null;
const stripe = () => (client ??= new Stripe(process.env.STRIPE_SECRET_KEY!));

/** Webhook verification needs no API key. */
export const webhookVerifier = new Stripe("sk_test_unused_for_signature_checks").webhooks;

/* eslint-disable @typescript-eslint/no-explicit-any */
export function fromStripeSession(s: any): SessionPayload {
  const ship = s.collected_information?.shipping_details ?? s.shipping_details ?? null;
  return {
    id: s.id,
    payment_status: s.payment_status ?? "",
    amount_total: typeof s.amount_total === "number" ? s.amount_total : null,
    currency: s.currency ?? null,
    payment_intent: typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? null),
    client_reference_id: s.client_reference_id ?? null,
    email: s.customer_details?.email ?? s.customer_email ?? null,
    name: ship?.name ?? s.customer_details?.name ?? null,
    country: ship?.address?.country ?? null,
    address: ship?.address ?? null,
  };
}

function classify(e: unknown): never {
  const code = (e as { statusCode?: number })?.statusCode;
  // 4xx (except conflict / rate limit) means Stripe refused the request: no session was created.
  if (code && code >= 400 && code < 500 && code !== 409 && code !== 429) {
    throw new DefiniteProviderError((e as Error).message);
  }
  throw e;
}

export const stripeProvider: PaymentProvider = {
  name: "stripe",
  async createSession(i) {
    try {
      const s = await stripe().checkout.sessions.create(
        {
          mode: "payment",
          // Payment methods come from the Dashboard. Until delayed methods are tested, restrict them there to cards
          // (optionally via STRIPE_PAYMENT_METHOD_CONFIG). Delayed methods are still handled safely: only payment_status
          // "paid" ever marks an order paid.
          ...(process.env.STRIPE_PAYMENT_METHOD_CONFIG ? { payment_method_configuration: process.env.STRIPE_PAYMENT_METHOD_CONFIG } : {}),
          client_reference_id: i.ref,
          customer_email: i.email,
          locale: i.locale,
          metadata: { order_id: String(i.orderId), ref: i.ref },
          line_items: i.lines.map((l) => ({
            quantity: l.qty,
            price_data: { currency: "eur", unit_amount: l.unitMinor, product_data: { name: l.name } },
          })),
          shipping_address_collection: { allowed_countries: [i.country as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry] },
          shipping_options: [
            {
              shipping_rate_data: {
                type: "fixed_amount",
                display_name: i.shippingLabel,
                fixed_amount: { amount: i.shippingMinor, currency: "eur" },
              },
            },
          ],
          expires_at: Math.floor(i.expiresAtMs / 1000),
          success_url: i.successUrl,
          cancel_url: i.cancelUrl,
        },
        { idempotencyKey: i.idempotencyKey },
      );
      if (!s.url) throw new Error("Stripe returned no checkout URL");
      return { id: s.id, url: s.url };
    } catch (e) {
      return classify(e);
    }
  },
  async retrieveSession(id) {
    const s = await stripe().checkout.sessions.retrieve(id);
    return { status: s.status === "complete" ? "complete" : s.status === "expired" ? "expired" : "open", payload: fromStripeSession(s) };
  },
  async expireSession(id) {
    try {
      const s = await stripe().checkout.sessions.expire(id);
      return s.status === "expired";
    } catch {
      return false;
    }
  },
  async refund(i) {
    const r = await stripe().refunds.create(
      { payment_intent: i.paymentRef, amount: i.amountMinor },
      { idempotencyKey: i.idempotencyKey },
    );
    return { id: r.id };
  },
};
