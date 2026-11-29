import type { Locale } from "@/lib/i18n";

export type SessionInput = {
  orderId: number;
  ref: string;
  email: string;
  locale: Locale;
  country: string;
  lines: { name: string; unitMinor: number; qty: number }[];
  shippingMinor: number;
  shippingLabel: string;
  successUrl: string;
  cancelUrl: string;
  expiresAtMs: number;
  idempotencyKey: string;
};

/** Provider-neutral view of a paid / unpaid checkout session. */
export type SessionPayload = {
  id: string;
  payment_status: string;
  amount_total: number | null;
  currency: string | null;
  payment_intent: string | null;
  client_reference_id: string | null;
  email: string | null;
  name: string | null;
  country: string | null;
  address: Record<string, unknown> | null;
};

export type SessionState = { status: "open" | "complete" | "expired"; payload: SessionPayload };

/** The provider rejected the request, so no session exists (safe to release the reservation). */
export class DefiniteProviderError extends Error {}

export interface PaymentProvider {
  name: "stripe" | "fake";
  createSession(i: SessionInput): Promise<{ id: string; url: string }>;
  retrieveSession(id: string): Promise<SessionState>;
  /** Returns true only when the provider confirms the session can no longer be paid. */
  expireSession(id: string): Promise<boolean>;
  refund(i: { paymentRef: string; amountMinor: number; idempotencyKey: string }): Promise<{ id: string }>;
}
