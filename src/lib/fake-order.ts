import "server-only";
import { db } from "@/lib/db";
import { checkoutStatus } from "@/lib/payments/config";

export type FakeOrder = { id: number; public_ref: string; total_minor: number; email: string; ship_country: string; locale: string; token_nonce: string; payment_status: string };

/** Only resolves while the fake provider is the active one. */
export async function fakeOrder(session: string): Promise<FakeOrder | undefined> {
  const s = checkoutStatus();
  if (!s.enabled || s.provider !== "fake") return undefined;
  return db.one<FakeOrder>("SELECT * FROM orders WHERE provider_session_id = ? AND provider = 'fake'", [session]);
}
