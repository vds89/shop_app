import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dictionaries, isLocale } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale].terms;
  return pageMeta({ locale, path: "/terms", title: t.title, description: t.description });
}

export default async function Terms({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionaries[locale].terms;
  return (
    <div className="wrap page max-w-prose">
      <h1 className="display text-4xl sm:text-5xl">{t.title}</h1>
      <p className="mt-4 rounded-xl border border-line bg-surface p-4 text-lg">{t.body}</p>
    </div>
  );
}
