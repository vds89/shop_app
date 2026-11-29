import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dictionaries, isLocale } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { WithdrawalForm } from "./WithdrawalForm";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale].withdrawal;
  return pageMeta({ locale, path: "/withdrawal", title: t.title, description: t.description });
}

export default async function Withdrawal({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ ref?: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const sp = await searchParams;
  const t = dictionaries[locale].withdrawal;
  return (
    <div className="wrap page max-w-xl">
      <h1 className="display text-4xl sm:text-5xl">{t.title}</h1>
      <p className="mb-6 mt-3 text-muted">{t.intro}</p>
      <WithdrawalForm locale={locale} ref0={(sp.ref ?? "").slice(0, 20)} />
    </div>
  );
}
