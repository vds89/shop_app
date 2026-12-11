import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dictionaries, isLocale } from "@/lib/i18n";
import { sellerInfo } from "@/lib/seller";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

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
  const s = sellerInfo();
  const rows: [string, string, string?][] = [];
  if (s.email) rows.push([t.email, s.email, `mailto:${s.email}`]);
  if (s.phone) rows.push([t.phone, s.phone, `tel:${s.phone.replace(/[^+\d]/g, "")}`]);
  if (s.address) rows.push([t.address, s.address]);
  if (s.vatId) rows.push([t.vat, s.vatId]);
  return (
    <div className="wrap page">
      <div className="max-w-prose">
        <h1 className="display text-4xl sm:text-6xl">{t.heading}</h1>
        {rows.length > 0 ? (
          <>
            <p className="mt-4 text-lg">{t.intro}</p>
            <dl className="mt-6 divide-y divide-line rounded-xl border border-line bg-surface">
              {rows.map(([k, v, href]) => (
                <div key={k} className="grid gap-1 p-4 sm:grid-cols-[12rem_1fr]">
                  <dt className="font-semibold">{k}</dt>
                  <dd>{href ? <a href={href} className="underline">{v}</a> : v}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p className="mt-4 text-lg">{t.none}</p>
        )}
      </div>
    </div>
  );
}
