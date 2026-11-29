import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orderByToken } from "@/lib/checkout";
import { dictionaries, formatPrice, isLocale } from "@/lib/i18n";
import { OrderLive } from "./OrderLive";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function OrderPage({
  params, searchParams,
}: { params: Promise<{ locale: string; token: string }>; searchParams: Promise<{ paid?: string }> }) {
  const { locale, token } = await params;
  if (!isLocale(locale)) notFound();
  const found = await orderByToken(token);
  if (!found) notFound();
  const sp = await searchParams;
  const { order: o, items } = found;
  const t = dictionaries[locale].order;
  const pending = o.payment_status === "pending";
  const review = o.fulfilment_status === "blocked";

  return (
    <div className="wrap page max-w-3xl">
      <OrderLive pending={pending} clearCart={sp.paid === "1"} />
      <h1 className="display text-4xl sm:text-5xl">{t.title}</h1>
      <p className="mt-2 text-muted">{t.ref}: <strong className="text-ink">{o.public_ref}</strong></p>

      <div role="status" aria-live="polite" className="mt-6 rounded-xl bg-papaya p-4 font-medium">
        {pending ? t.pendingNote : o.payment_status === "paid" || o.payment_status.includes("refunded") ? (review ? t.reviewNote : t.paidNote) : t.failedNote}
      </div>

      <dl className="mt-6 grid gap-3 rounded-xl border border-line bg-surface p-5 sm:grid-cols-2">
        <div><dt className="eyebrow">{t.payment}</dt><dd className="font-medium">{t.pay[o.payment_status] ?? o.payment_status}</dd></div>
        <div><dt className="eyebrow">{t.fulfilment}</dt><dd className="font-medium">{t.ful[o.fulfilment_status] ?? o.fulfilment_status}</dd></div>
        {o.tracking ? (
          <>
            <div><dt className="eyebrow">{t.carrier}</dt><dd>{o.carrier}</dd></div>
            <div><dt className="eyebrow">{t.tracking}</dt><dd>{o.tracking}</dd></div>
          </>
        ) : null}
      </dl>

      <h2 className="mt-8 font-serif text-2xl">{t.items}</h2>
      <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
        {items.map((i, k) => (
          <li key={k} className="flex justify-between gap-3 p-3"><span>{i.qty} × {i.name}</span><span>{formatPrice(i.unit_minor * i.qty, locale)}</span></li>
        ))}
        <li className="flex justify-between p-3"><span>{dictionaries[locale].checkout.shipping}</span><span>{formatPrice(o.shipping_minor, locale)}</span></li>
        <li className="flex justify-between p-3 text-lg font-semibold"><span>{dictionaries[locale].checkout.total}</span><span>{formatPrice(o.total_minor, locale)}</span></li>
        {o.refunded_minor > 0 ? <li className="flex justify-between p-3"><span>{t.refunded}</span><span>{formatPrice(o.refunded_minor, locale)}</span></li> : null}
      </ul>

      <p className="mt-6 text-sm text-muted">{t.keepLink}</p>
      {o.payment_status !== "pending" ? (
        <Link href={`/${locale}/withdrawal?ref=${o.public_ref}`} className="btn btn-ghost mt-4">{t.withdrawal}</Link>
      ) : null}
    </div>
  );
}
