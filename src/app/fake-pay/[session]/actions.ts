"use server";

import crypto from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { fakeOrder } from "@/lib/fake-order";
import { fakeWebhookSecret, siteBase } from "@/lib/payments/config";
import { webhookVerifier } from "@/lib/payments/stripe";
import { makeToken } from "@/lib/orders";
import { handleWebhook } from "@/lib/webhook";

/** Dev/demo only. Sends signed events through the same verification and handling code that Stripe's webhooks use. */
export async function fakePayAction(session: string, f: FormData) {
  const o = await fakeOrder(session);
  const secret = fakeWebhookSecret();
  if (!o || !secret) notFound();
  const scenario = String(f.get("scenario") ?? "pay");
  const country = scenario === "wrong_country" ? (o.ship_country === "IT" ? "FR" : "IT") : o.ship_country;
  const amount = scenario === "wrong_amount" ? o.total_minor - 100 : o.total_minor;
  const type = scenario === "fail" ? "checkout.session.async_payment_failed" : scenario === "expire" ? "checkout.session.expired" : "checkout.session.completed";
  const name = String(f.get("name") ?? "").slice(0, 80) || "Cliente Prova";
  const obj = {
    id: session, object: "checkout.session",
    payment_status: type === "checkout.session.completed" ? "paid" : "unpaid",
    amount_total: amount, currency: "eur", payment_intent: `pi_fake_${crypto.randomBytes(8).toString("hex")}`,
    client_reference_id: o.public_ref, customer_details: { email: o.email, name },
    collected_information: {
      shipping_details: {
        name,
        address: { line1: String(f.get("line1") ?? "").slice(0, 100) || "Via Prova 1", city: String(f.get("city") ?? "").slice(0, 60) || "Roma", postal_code: String(f.get("postal") ?? "").slice(0, 12) || "00100", country },
      },
    },
  };
  const payload = JSON.stringify({ id: `evt_fake_${crypto.randomBytes(10).toString("hex")}`, object: "event", type, data: { object: obj } });
  const header = webhookVerifier.generateTestHeaderString({ payload, secret });
  await handleWebhook(payload, header, "fake");
  const token = makeToken(o.id, o.token_nonce);
  redirect(scenario === "expire" || scenario === "fail" ? `/${o.locale}/cart` : `${siteBase()}/${o.locale}/order/${token}?paid=1`);
}
