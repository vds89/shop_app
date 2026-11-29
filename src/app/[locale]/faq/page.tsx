import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dictionaries, isLocale } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale].faq;
  return pageMeta({ locale, path: "/faq", title: t.title, description: t.description });
}

export default async function Faq({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionaries[locale].faq;
  return (
    <div className="wrap page"><div className="max-w-prose">
      <h1 className="display text-4xl sm:text-6xl">{t.heading}</h1>
      <div className="mt-6 divide-y divide-line rounded-xl border border-line bg-surface">
        {t.items.map(([q, a]) => (
          <details key={q} className="group p-4">
            <summary className="cursor-pointer font-semibold">{q}</summary>
            <p className="mt-2 text-muted">{a}</p>
          </details>
        ))}
      </div>
    </div></div>
  );
}
