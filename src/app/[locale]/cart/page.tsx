import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CartView } from "@/components/CartView";
import { productsFor } from "@/data/products";
import { dictionaries, isLocale } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { checkoutStatus } from "@/lib/payments/config";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale].cart;
  return pageMeta({ locale, path: "/cart", title: t.title, description: t.description, noindex: true });
}

export default async function Cart({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionaries[locale];
  const catalogue = (await productsFor(locale)).map((p) => ({
    slug: p.slug,
    name: p.copy[locale]!.name,
    alt: p.copy[locale]!.alts[0],
    image: p.images[0],
    priceMinor: p.priceMinor,
    availability: p.availability,
    oneOff: p.oneOff,
  }));
  return (
    <div className="wrap page">
      <h1 className="display text-4xl sm:text-6xl">{t.cart.title}</h1>
      <p className="mb-6 mt-2 text-muted">{t.demoBanner}</p>
      <CartView locale={locale} catalogue={catalogue} checkoutEnabled={checkoutStatus().enabled} />
    </div>
  );
}
