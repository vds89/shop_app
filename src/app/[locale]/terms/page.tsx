import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalPage } from "@/components/LegalPage";
import { dictionaries, isLocale } from "@/lib/i18n";
import { termsDoc } from "@/lib/legal";
import { sellerInfo } from "@/lib/seller";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale].terms;
  return pageMeta({ locale, path: "/terms", title: t.title, description: t.description });
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionaries[locale];
  const doc = termsDoc(locale, sellerInfo(), t.shopName);
  return <LegalPage locale={locale} title={t.terms.title} doc={doc} />;
}