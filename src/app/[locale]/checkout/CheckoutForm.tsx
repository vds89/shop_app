"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { useCart } from "@/lib/cart";
import { dictionaries, formatPrice, type Locale } from "@/lib/i18n";
import { startCheckoutAction, type CheckoutState } from "./actions";

export type CheckoutProduct = { slug: string; name: string; priceMinor: number; sellable: boolean; oneOff: boolean };
export type CheckoutDest = { country: string; name: string; shipping_minor: number; delivery_days: string };

export function CheckoutForm({
  locale, catalogue, destinations, testMode,
}: { locale: Locale; catalogue: CheckoutProduct[]; destinations: CheckoutDest[]; testMode: boolean }) {
  const t = dictionaries[locale];
  const c = t.checkout;
  const { lines } = useCart();
  const [country, setCountry] = useState("");
  const [state, action, pending] = useActionState(startCheckoutAction.bind(null, locale), {} as CheckoutState);

  const rows = useMemo(
    () =>
      lines
        .map((l) => ({ line: l, p: catalogue.find((x) => x.slug === l.slug) }))
        .filter((r): r is { line: typeof r.line; p: CheckoutProduct } => !!r.p && r.p.sellable)
        .map((r) => ({ ...r, qty: r.p.oneOff ? 1 : r.line.qty })),
    [lines, catalogue],
  );
  const subtotal = rows.reduce((s, r) => s + r.p.priceMinor * r.qty, 0);

  if (rows.length === 0) {
    return (
      <div className="rounded-xl bg-papaya p-8 text-center">
        <h2 className="display text-3xl">{c.emptyTitle}</h2>
        <Link href={`/${locale}/shop`} className="btn mt-6">{t.cart.toShop}</Link>
      </div>
    );
  }
  if (destinations.length === 0) {
    return (
      <div className="rounded-xl bg-papaya p-8" role="status">
        <p className="font-medium">{c.noDestinations}</p>
        <Link href={`/${locale}/cart`} className="btn btn-ghost mt-4">{c.back}</Link>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <input type="hidden" name="lines" value={JSON.stringify(rows.map((r) => ({ slug: r.line.slug, qty: r.qty })))} />
      <div className="flex flex-col gap-5">
        {testMode ? <p className="rounded-xl bg-wheat p-3 text-sm font-medium">{c.sandbox}</p> : null}
        {state.error ? (
          <p role="alert" className="rounded-xl bg-[#fadde2] p-3 font-medium text-[#8f1f37]">{state.error}</p>
        ) : null}
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium">{c.email}</label>
          <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className="field" />
        </div>
        <div>
          <label htmlFor="country" className="mb-1 block text-sm font-medium">{c.country}</label>
          <select id="country" name="country" required value={country} onChange={(e) => setCountry(e.target.value)} className="field" aria-describedby="country-h">
            <option value="" disabled>{c.chooseCountry}</option>
            {destinations.map((d) => (
              <option key={d.country} value={d.country}>{d.name}</option>
            ))}
          </select>
          <p id="country-h" className="mt-1 text-xs text-muted">{c.countryHint}</p>
        </div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="terms" required className="mt-1 h-5 w-5" />
          <span>
            {c.terms} <Link href={`/${locale}/terms`} className="underline" target="_blank">{c.termsLink}</Link>
          </span>
        </label>
        <p className="text-sm text-muted">
          {c.privacyPre}
          <Link href={`/${locale}/privacy`} className="underline" target="_blank">{c.privacyLink}</Link>.
        </p>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="marketing" className="mt-1 h-5 w-5" />
          <span>{c.marketing}</span>
        </label>
        <div className="flex flex-wrap gap-3">
          <button className="btn" disabled={pending}>{pending ? c.submitting : c.submit}</button>
          <Link href={`/${locale}/cart`} className="btn btn-ghost">{c.back}</Link>
        </div>
      </div>

      <aside className="h-fit rounded-xl border border-line bg-surface p-5" aria-labelledby="sum">
        <h2 id="sum" className="font-serif text-xl">{c.summary}</h2>
        <ul className="mt-3 divide-y divide-line">
          {rows.map((r) => (
            <li key={r.line.slug} className="flex justify-between gap-3 py-2">
              <span>{r.qty} × {r.p.name}</span>
              <span>{formatPrice(r.p.priceMinor * r.qty, locale)}</span>
            </li>
          ))}
        </ul>
        <ShippingLine locale={locale} destinations={destinations} subtotal={subtotal} country={country} />
        <p className="mt-3 text-xs text-muted">{c.tax}</p>
      </aside>
    </form>
  );
}

/** Display only. The server recomputes the shipping price and total from its own data. */
function ShippingLine({ locale, destinations, subtotal, country }: { locale: Locale; destinations: CheckoutDest[]; subtotal: number; country: string }) {
  const c = dictionaries[locale].checkout;
  const d = destinations.find((x) => x.country === country);
  return (
    <div className="mt-3" aria-live="polite">
      <p className="flex justify-between"><span>{c.shipping}</span><span>{d ? formatPrice(d.shipping_minor, locale) : "—"}</span></p>
      {d?.delivery_days ? <p className="text-sm text-muted">{c.delivery}: {d.delivery_days}</p> : null}
      <p className="mt-2 flex justify-between text-lg font-semibold"><span>{c.total}</span><span>{formatPrice(subtotal + (d?.shipping_minor ?? 0), locale)}</span></p>
    </div>
  );
}
