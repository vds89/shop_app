import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dictionaries, isLocale } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale].story;
  return pageMeta({ locale, path: "/story", title: t.title, description: t.description });
}

export default async function Story({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionaries[locale].story;
  return (
    <div className="wrap page"><div className="max-w-prose">
      <h1 className="display text-4xl sm:text-6xl">{t.heading}</h1>
      <p className="mt-4 rounded-xl border border-line bg-surface p-4 font-medium">{t.placeholder}</p>
      {t.paragraphs.map((x) => (
        <p key={x} className="mt-4 text-lg">{x}</p>
      ))}
    </div></div>
  );
}
