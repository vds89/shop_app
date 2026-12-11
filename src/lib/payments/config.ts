import "server-only";
import crypto from "node:crypto";
import { normalizeSiteUrl } from "@/lib/site";

export type ProviderName = "stripe" | "fake";
export type CheckoutStatus = { enabled: true; provider: ProviderName; test: boolean } | { enabled: false; reason: string };

const isProd = () => process.env.NODE_ENV === "production";

/** Public base URL used for redirects. Never derived from request headers. */
export function siteBase(): string {
  return normalizeSiteUrl(process.env.SITE_URL);
}
export const fakeBaseUrl = siteBase;

export function tokenSecret(): string | null {
  const s = process.env.ORDER_TOKEN_SECRET;
  if (s && s.length >= 32) return s;
  return isProd() ? null : "dev-only-order-token-secret-not-for-production";
}

/** Secret for signing fake-provider events; derived so it cannot be guessed from source code. */
export function fakeWebhookSecret(): string | null {
  const s = tokenSecret();
  return s ? "whsec_fake_" + crypto.createHmac("sha256", s).update("fake-webhook").digest("hex") : null;
}

/** Fail closed: live keys and the fake provider both need explicit opt-in outside local development. */
export function checkoutStatus(env: NodeJS.ProcessEnv = process.env): CheckoutStatus {
  if (!tokenSecret()) return { enabled: false, reason: "ORDER_TOKEN_SECRET (32+ characters) is not set." };
  const key = env.STRIPE_SECRET_KEY;
  if (key) {
    if (/^(sk|rk)_live_/.test(key) && env.LIVE_CHECKOUT_APPROVED !== "true") {
      return { enabled: false, reason: "Live Stripe key present but LIVE_CHECKOUT_APPROVED is not set to true." };
    }
    if (!/^(sk|rk)_(test|live)_/.test(key)) return { enabled: false, reason: "STRIPE_SECRET_KEY is not a valid Stripe key." };
    const live = /^(sk|rk)_live_/.test(key);
    if (!env.STRIPE_WEBHOOK_SECRET) return { enabled: false, reason: "STRIPE_WEBHOOK_SECRET is not set." };
    if (isProd() && !siteBase().startsWith("https://")) return { enabled: false, reason: "SITE_URL must be https in production." };
    return { enabled: true, provider: "stripe", test: !live };
  }
  if (!isProd() || env.ALLOW_FAKE_PAYMENTS === "1") return { enabled: true, provider: "fake", test: true };
  return { enabled: false, reason: "No payment provider configured." };
}

export function webhookSecretFor(provider: ProviderName): string | null {
  return provider === "stripe" ? (process.env.STRIPE_WEBHOOK_SECRET ?? null) : fakeWebhookSecret();
}
