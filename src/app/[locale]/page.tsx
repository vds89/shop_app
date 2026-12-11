import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/ProductCard";
import { ProductPhoto } from "@/components/ProductPhoto";
import { Marquee } from "@/components/Marquee";
import { productsFor } from "@/data/products";
import { dictionaries, isLocale } from "@/lib/i18n";
import { jsonLd, pageMeta, siteUrl } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = dictionaries[locale];
  const m = pageMeta({ locale, path: "", title: t.home.title, description: t.home.description });
  return { ...m, title: { absolute: `${t.shopName} — ${t.home.title}` } };
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = dictionaries[locale];
  const list = await productsFor(locale);
  const featured = list.filter((p) => p.featured).slice(0, 4);
  const hero = featured[0] ?? list[0];
  const cats = (Object.keys(t.categories) as (keyof typeof t.categories)[]).filter((c) =>
    list.some((p) => p.category === c),
  );
  const org = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: t.shopName,
    url: `${siteUrl}/${locale}`,
  };

  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(org) }} />
      <Marquee words={t.home.marquee} />

      <section className="wrap grid items-center gap-10 py-14 md:grid-cols-2 md:py-20" aria-labelledby="hero">
        <div>
          <p className="eyebrow">{t.home.heroKicker}</p>
          <h1 id="hero" className="display mt-3 text-5xl sm:text-6xl lg:text-7xl">
            {t.home.heroTitle}
          </h1>
          <p className="mt-5 max-w-prose text-lg text-muted">{t.home.heroText}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={`/${locale}/shop`} className="btn">{t.home.cta}</Link>
            <Link href={`/${locale}/story`} className="btn btn-ghost">{t.home.ctaStory}</Link>
          </div>
        </div>
        {hero?.copy[locale] ? (
          <div className="mx-auto w-full max-w-md md:max-w-none md:px-12">
            <ProductPhoto
              src={hero.images[0]}
              alt={hero.copy[locale]!.alts[0]}
              sizes="(min-width: 768px) 40vw, 90vw"
              priority
            />
          </div>
        ) : null}
      </section>

      {cats.length > 0 ? (
      <section className="wrap" aria-labelledby="cats">
        <h2 id="cats" className="eyebrow">{t.home.categories}</h2>
        <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
          {cats.map((c, i) => (
            <li key={c}>
              <Link
                href={`/${locale}/shop?category=${c}`}
                className={`flex min-h-32 items-end rounded-xl p-5 font-serif text-2xl font-medium no-underline transition-transform hover:-translate-y-1 sm:min-h-44 ${
                  ["bg-wheat", "bg-seashell", "bg-papaya", "bg-[#dff0ec]"][i % 4]
                }`}
              >
                {t.categories[c]}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      ) : null}

      {list.length === 0 ? (
        <section className="wrap mt-20" aria-labelledby="soon">
          <div className="rounded-xl bg-papaya p-10 text-center">
            <h2 id="soon" className="display text-3xl sm:text-4xl">{t.shop.comingSoonTitle}</h2>
            <p className="mt-2 text-muted">{t.shop.comingSoonText}</p>
          </div>
        </section>
      ) : (
      <section className="wrap mt-20" aria-labelledby="featured">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="featured" className="display text-3xl sm:text-5xl">{t.home.featured}</h2>
          <Link href={`/${locale}/shop`} className="btn btn-ghost btn-sm">{t.home.seeAll}</Link>
        </div>
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12">
          {(featured.length > 0 ? featured : list.slice(0, 4)).map((p) => (
            <li key={p.slug}>
              <ProductCard product={p} copy={p.copy[locale]!} locale={locale} />
            </li>
          ))}
        </ul>
      </section>
      )}

      <section className="wrap mt-24" aria-labelledby="values">
        <h2 id="values" className="eyebrow">{t.home.valuesTitle}</h2>
        <ul className="mt-5 grid gap-5 md:grid-cols-3">
          {t.home.values.map(([title, text], i) => (
            <li key={title} className={`rounded-xl p-7 ${["bg-papaya", "bg-seashell", "bg-wheat"][i % 3]}`}>
              <h3 className="font-serif text-2xl font-medium">{title}</h3>
              <p className="mt-2 text-muted">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="wrap mt-24">
        <div className="hero-gradient rounded-xl border border-line px-6 py-16 text-center sm:py-24">
          <h2 className="display mx-auto max-w-3xl text-4xl sm:text-6xl">{t.home.closingTitle}</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted">{t.home.closingText}</p>
          <Link href={`/${locale}/shop`} className="btn mt-8">{t.home.cta}</Link>
        </div>
      </section>
    </div>
  );
}
