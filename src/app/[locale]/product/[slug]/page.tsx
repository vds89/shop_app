import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AddToCartButton } from "@/components/AddToCartButton";
import { AvailabilityBadge } from "@/components/AvailabilityBadge";
import { ProductCard } from "@/components/ProductCard";
import { ProductPhoto } from "@/components/ProductPhoto";
import { getProduct, productsFor } from "@/data/products";
import { dictionaries, formatPrice, isLocale, locales } from "@/lib/i18n";
import { jsonLd, pageMeta, siteUrl } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const found = await getProduct(slug, locale);
  if (!found) return {};
  const { product, copy } = found;
  return pageMeta({
    locale,
    path: `/product/${slug}`,
    title: copy.name,
    description: copy.short,
    available: locales.filter((l) => product.copy[l]),
  });
}

const schemaAvailability = {
  in_stock: "https://schema.org/InStock",
  made_to_order: "https://schema.org/InStock",
  sold_out: "https://schema.org/OutOfStock",
} as const;

export default async function ProductPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const found = await getProduct(slug, locale);
  if (!found) notFound();
  const { product, copy } = found;
  const t = dictionaries[locale];
  const p = t.product;
  const soldOut = product.availability === "sold_out";
  const mto = product.availability === "made_to_order";
  const dispatch = soldOut
    ? p.dispatchSold
    : mto
      ? p.dispatchMto(product.leadTimeDays)
      : p.dispatchStock(product.leadTimeDays);
  const related = (await productsFor(locale))
    .filter((x) => x.slug !== slug && x.category === product.category)
    .slice(0, 4);

  const ld = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: copy.name,
    description: copy.description,
    sku: product.sku,
    image: product.images.map((src) => `${siteUrl}${src}`),
    offers: {
      "@type": "Offer",
      url: `${siteUrl}/${locale}/product/${slug}`,
      priceCurrency: "EUR",
      price: (product.priceMinor / 100).toFixed(2),
      availability: schemaAvailability[product.availability],
      itemCondition: "https://schema.org/NewCondition",
    },
  };

  const rows: [string, React.ReactNode][] = [
    [p.materials, copy.materials],
    [p.dimensions, product.dimensions],
    [p.weight, `${product.weightG} g`],
    [p.availability, <AvailabilityBadge key="a" availability={product.availability} locale={locale} />],
    [p.dispatch, dispatch],
    [p.personalization, product.personalization ? p.personalizationYes : p.personalizationNo],
  ];

  return (
    <article className="wrap page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <nav aria-label="breadcrumb" className="mb-6 text-sm">
        <Link href={`/${locale}/shop`} className="eyebrow no-underline hover:text-accent">← {p.back}</Link>
      </nav>
      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-label={p.photoGallery} className="flex flex-col gap-3">
          <ProductPhoto
            src={product.images[0]}
            alt={copy.alts[0]}
            sizes="(min-width: 1024px) 50vw, 100vw"
            priority
          />
          {product.images.length > 1 ? (
            <ul className="grid grid-cols-3 gap-3">
              {product.images.slice(1).map((src, i) => (
                <li key={src}>
                  <ProductPhoto
                    src={src}
                    alt={`${copy.alts[i + 1]} — ${p.photoOf(i + 2, product.images.length)}`}
                    sizes="(min-width: 1024px) 17vw, 33vw"
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <div className="flex flex-col gap-6">
          <header>
            <h1 className="display text-4xl sm:text-5xl">{copy.name}</h1>
            <p className="mt-2 text-muted">{copy.short}</p>
            <p className="mt-4 text-3xl font-medium">
              <span className="sr-only">{p.price}: </span>
              {formatPrice(product.priceMinor, locale)}
            </p>
            <p className="text-sm text-muted">{p.vatNote}</p>
          </header>

          {soldOut ? (
            <p role="note" className="rounded-xl bg-[#fadde2] p-4 font-bold text-[#8f1f37]">
              {p.soldOutBox}
            </p>
          ) : mto ? (
            <p role="note" className="rounded-xl bg-wheat p-4 font-bold text-[#6b4300]">
              {p.mtoBox}
            </p>
          ) : null}
          {product.oneOff && !soldOut ? <p className="text-sm font-medium">{p.oneOff}</p> : null}

          <AddToCartButton slug={slug} availability={product.availability} oneOff={product.oneOff} locale={locale} />

          <p>{copy.description}</p>

          <dl className="divide-y divide-line rounded-xl border border-line bg-surface">
            {rows.map(([k, v]) => (
              <div key={k} className="grid gap-1 p-3 sm:grid-cols-[10rem_1fr]">
                <dt className="font-semibold">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
            {copy.care ? (
              <div className="grid gap-1 p-3 sm:grid-cols-[10rem_1fr]">
                <dt className="font-semibold">{p.care}</dt>
                <dd>{copy.care}</dd>
              </div>
            ) : null}
            {copy.warnings ? (
              <div className="grid gap-1 p-3 sm:grid-cols-[10rem_1fr]">
                <dt className="font-semibold">{p.warnings}</dt>
                <dd>{copy.warnings}</dd>
              </div>
            ) : null}
            <div className="grid gap-1 p-3 sm:grid-cols-[10rem_1fr]">
              <dt className="font-semibold">{p.shipping}</dt>
              <dd>
                {p.shippingText}{" "}
                <Link href={`/${locale}/returns`} className="underline">{p.returnsLink}</Link>
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted">SKU: {product.sku}</p>
        </div>
      </div>

      {related.length > 0 ? (
        <section aria-labelledby="related" className="mt-16">
          <h2 id="related" className="display text-3xl sm:text-4xl">{p.related}</h2>
          <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-4 lg:gap-x-6">
            {related.map((r) => (
              <li key={r.slug}>
                <ProductCard product={r} copy={r.copy[locale]!} locale={locale} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
