import "server-only";
import { checkoutStatus, type ProviderName } from "./config";
import { fakeProvider } from "./fake";
import { stripeProvider } from "./stripe";
import type { PaymentProvider } from "./types";

export function providerByName(name: ProviderName): PaymentProvider {
  return name === "stripe" ? stripeProvider : fakeProvider;
}

export function activeProvider(): PaymentProvider | null {
  const s = checkoutStatus();
  return s.enabled ? providerByName(s.provider) : null;
}
