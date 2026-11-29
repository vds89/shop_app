import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dictionaries, isLocale } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale].contact;
  return pageMeta({ locale, path: "/contact", title: t.title, description: t.description });
}

export default async function Contact({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionaries[locale].contact;
  return (
    <div className="wrap page"><div className="max-w-prose">
      <h1 className="display text-4xl sm:text-6xl">{t.heading}</h1>
      <p className="mt-4 text-lg">{t.text}</p>
      <ul className="mt-6 space-y-2 rounded-xl border border-line bg-surface p-4">
        <li>{t.email}</li>
        <li>{t.place}</li>
        <li>{t.hours}</li>
      </ul>
    </div></div>
  );
}
