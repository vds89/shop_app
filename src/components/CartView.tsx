"use client";

import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/lib/cart";
import { dictionaries, formatPrice, type Locale } from "@/lib/i18n";
import type { Availability } from "@/data/products";

export type CartProduct = {
  slug: string;
  name: string;
  alt: string;
  image: string;
  priceMinor: number;
  availability: Availability;
  oneOff: boolean;
};

export function CartView({ locale, catalogue, checkoutEnabled }: { locale: Locale; catalogue: CartProduct[]; checkoutEnabled: boolean }) {
  const t = dictionaries[locale];
  const { lines, setQty, clear } = useCart();
  const bySlug = new Map(catalogue.map((p) => [p.slug, p]));
  const rows = lines.map((l) => ({ line: l, product: bySlug.get(l.slug) }));
  const valid = rows.filter(
    (r): r is { line: typeof r.line; product: CartProduct } =>
      !!r.product && r.product.availability !== "sold_out",
  );
  const invalid = rows.filter((r) => !r.product || r.product.availability === "sold_out");
  const subtotal = valid.reduce((s, r) => s + r.product.priceMinor * r.line.qty, 0);

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-surface p-8 text-center">
        <h2 className="font-serif text-2xl">{t.cart.empty}</h2>
        <p className="mt-2 text-muted">{t.cart.emptyText}</p>
        <Link href={`/${locale}/shop`} className="btn mt-6">
          {t.cart.toShop}
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {valid.map(({ line, product }) => (
          <li key={line.slug} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
            <Image
              src={product.image}
              alt={product.alt}
              width={600}
              height={800}
              unoptimized
              sizes="120px"
              className="aspect-[3/4] w-24 rounded-xl object-cover"
            />
            <div className="flex-1">
              <Link href={`/${locale}/product/${product.slug}`} className="font-serif text-lg">
                {product.name}
              </Link>
              <p>{formatPrice(product.priceMinor, locale)}</p>
            </div>
            <div className="flex items-center gap-2" role="group" aria-label={`${t.cart.qty}: ${product.name}`}>
              <button
                type="button"
                className="btn btn-ghost btn-sm px-3"
                aria-label={t.cart.decrease}
                onClick={() => setQty(line.slug, line.qty - 1, product.oneOff ? 1 : 99)}
              >
                −
              </button>
              <span className="min-w-8 text-center" aria-live="polite">
                {line.qty}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm px-3"
                aria-label={t.cart.increase}
                disabled={product.oneOff && line.qty >= 1}
                onClick={() => setQty(line.slug, line.qty + 1, product.oneOff ? 1 : 99)}
              >
                +
              </button>
            </div>
            <p className="font-semibold sm:w-24 sm:text-right">
              {formatPrice(product.priceMinor * line.qty, locale)}
            </p>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label={t.cart.removeNamed(product.name)}
              onClick={() => setQty(line.slug, 0)}
            >
              {t.cart.remove}
            </button>
          </li>
        ))}
        {invalid.map(({ line, product }) => (
          <li key={line.slug} className="flex items-center justify-between gap-4 p-4">
            <p>
              <span className="font-medium">{product?.name ?? line.slug}</span> —{" "}
              <span className="text-highlight">{t.cart.unavailable}</span>
            </p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQty(line.slug, 0)}>
              {t.cart.remove}
            </button>
          </li>
        ))}
      </ul>

      <aside className="h-fit rounded-xl border border-line bg-surface p-5" aria-labelledby="summary">
        <h2 id="summary" className="font-serif text-xl">
          {t.cart.subtotal}
        </h2>
        <p className="mt-2 text-2xl font-semibold">{formatPrice(subtotal, locale)}</p>
        <p className="mt-2 text-sm text-muted">{t.cart.shippingTaxes}</p>
        {checkoutEnabled && valid.length > 0 ? (
          <Link href={`/${locale}/checkout`} className="btn mt-4 w-full">{t.cart.checkout}</Link>
        ) : (
          <>
            <button type="button" className="btn mt-4 w-full" disabled aria-describedby="checkout-note">
              {t.cart.checkout}
            </button>
            <p id="checkout-note" className="mt-2 text-sm text-muted">
              {t.cart.checkoutDisabled}
            </p>
          </>
        )}
        <button type="button" className="btn btn-ghost btn-sm mt-4 w-full" onClick={clear}>
          {t.cart.clear}
        </button>
        <p className="mt-3 text-xs text-muted">{t.cart.storage}</p>
      </aside>
    </div>
  );
}
