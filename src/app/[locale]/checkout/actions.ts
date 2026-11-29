"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { startCheckout, type RawLine } from "@/lib/checkout";
import { dictionaries, isLocale, type Locale } from "@/lib/i18n";
import { createWithdrawal } from "@/lib/order-ops";
import { recordFailure, tooManyFailures } from "@/lib/auth";

export type CheckoutState = { error?: string };

async function ip() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "local").split(",")[0].trim();
}

export async function startCheckoutAction(locale: Locale, _: CheckoutState, f: FormData): Promise<CheckoutState> {
  if (!isLocale(locale)) return { error: "?" };
  const t = dictionaries[locale].checkout.errors;
  let lines: RawLine[] = [];
  try {
    const parsed = JSON.parse(String(f.get("lines") ?? "[]"));
    if (Array.isArray(parsed)) lines = parsed.map((l) => ({ slug: String(l?.slug), qty: Number(l?.qty) }));
  } catch {
    return { error: t.emptyCart };
  }
  const r = await startCheckout({
    locale, lines, country: String(f.get("country") ?? "").toUpperCase(), email: String(f.get("email") ?? ""),
    termsAccepted: f.get("terms") === "on", marketing: f.get("marketing") === "on", clientKey: await ip(),
  });
  if (!r.ok) return { error: t[r.error] ?? t.generic };
  redirect(r.url);
}

export type WithdrawalState = { error?: string; ok?: string };

export async function withdrawalAction(locale: Locale, _: WithdrawalState, f: FormData): Promise<WithdrawalState> {
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale].withdrawal;
  const key = `withdrawal:${await ip()}`;
  if (await tooManyFailures(key)) return { error: t.tooMany };
  const r = await createWithdrawal(String(f.get("ref") ?? ""), String(f.get("email") ?? ""), String(f.get("message") ?? ""));
  if (!r.ok) {
    await recordFailure(key);
    return { error: r.error === "tooMany" ? t.tooMany : t.notFound };
  }
  const when = new Date(r.at).toLocaleString(locale === "it" ? "it-IT" : "en-IE", { timeZone: "Europe/Rome", dateStyle: "long", timeStyle: "medium" });
  return { ok: t.okAt(`${when} (Europe/Rome)`) };
}
