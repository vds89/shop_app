import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { approvedDestinations } from "@/lib/checkout";
import { checkoutStatus } from "@/lib/payments/config";
import { productsFor } from "@/data/products";
import { dictionaries, isLocale } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { CheckoutForm } from "./CheckoutForm";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta({ locale, path: "/checkout", title: dictionaries[locale].checkout.title, description: dictionaries[locale].checkout.title, noindex: true });
}

export default async function Checkout({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionaries[locale].checkout;
  const status = checkoutStatus();
  if (!status.enabled) {
    return (
      <div className="wrap page">
        <h1 className="display text-4xl sm:text-6xl">{t.disabledTitle}</h1>
        <p className="mt-4 max-w-prose text-lg text-muted">{t.disabledText}</p>
      </div>
    );
  }
  const [products, destinations] = await Promise.all([productsFor(locale), approvedDestinations()]);
  const catalogue = products.map((p) => ({
    slug: p.slug, name: p.copy[locale]!.name, priceMinor: p.priceMinor, oneOff: p.oneOff, sellable: p.availability !== "sold_out",
  }));
  return (
    <div className="wrap page">
      <h1 className="display mb-8 text-4xl sm:text-6xl">{t.title}</h1>
      <CheckoutForm locale={locale} catalogue={catalogue} destinations={destinations} testMode={status.test} />
    </div>
  );
}
