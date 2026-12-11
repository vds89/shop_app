import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/ProductCard";
import { Marquee } from "@/components/Marquee";
import { normalize, productsFor, type Availability, type Category } from "@/data/products";
import { dictionaries, isLocale } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

type SP = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: SP;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const sp = await searchParams;
  const t = dictionaries[locale];
  return pageMeta({
    locale,
    path: "/shop",
    title: t.shop.title,
    description: t.shop.description,
    noindex: Object.keys(sp).length > 0,
  });
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Shop({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: SP;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const sp = await searchParams;
  const t = dictionaries[locale];
  const q = first(sp.q).trim().slice(0, 80);
  const category = first(sp.category) as Category | "";
  const availability = first(sp.availability) as Availability | "";
  const sort = first(sp.sort) === "recent" ? "recent" : "az";
  const nq = normalize(q);

  const list = (await productsFor(locale)).filter((p) => {
    const c = p.copy[locale]!;
    if (category && p.category !== category) return false;
    if (availability && p.availability !== availability) return false;
    if (!nq) return true;
    const hay = normalize(
      [c.name, c.short, c.description, c.materials, t.categories[p.category], p.sku].join(" "),
    );
    return nq.split(/\s+/).every((w) => hay.includes(w));
  });
  const filtered = !!(q || category || availability);
  const catalogueEmpty = filtered ? false : list.length === 0;
  const sorted =
    sort === "recent"
      ? [...list].reverse()
      : [...list].sort((a, b) => a.copy[locale]!.name.localeCompare(b.copy[locale]!.name, locale));
  const sortHref = (s: string) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (category) u.set("category", category);
    if (availability) u.set("availability", availability);
    u.set("sort", s);
    return `/${locale}/shop?${u.toString()}`;
  };

  const sortLink = (s: "az" | "recent", label: string) => (
    <Link
      href={sortHref(s)}
      aria-current={sort === s ? "true" : undefined}
      className={`btn btn-ghost btn-sm ${sort === s ? "!bg-papaya" : ""}`}
    >
      {label}
    </Link>
  );

  return (
    <div>
      <Marquee words={[...t.shop.heroWord, t.shop.title]} outlineIndexes={[2]} />
      <div className="wrap page pt-10">
        <h1 className="sr-only">{t.shop.title}</h1>
        <details className="group" open={filtered}>
          <summary className="flex flex-wrap items-center justify-between gap-4 list-none [&::-webkit-details-marker]:hidden">
            <span className="btn btn-wheat cursor-pointer">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M1 2h14l-5.500 6.500V14l-3-1.500V8.500L1 2z" fill="currentColor" />
              </svg>
              {t.shop.filterButton}
            </span>
            <span className="flex flex-wrap items-center gap-3">
              <span role="status" aria-live="polite" className="text-sm">
                <strong>{list.length}</strong> <span className="text-muted">{t.shop.itemsLabel}</span>
              </span>
              <span className="sr-only">{t.shop.sortLabel}</span>
            </span>
          </summary>
          <form
            method="get"
            role="search"
            aria-label={t.shop.filters}
            className="mt-5 grid gap-4 rounded-xl bg-papaya p-5 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-end"
          >
            <input type="hidden" name="sort" value={sort} />
            <div>
              <label htmlFor="q" className="mb-1 block text-sm font-medium">{t.shop.searchLabel}</label>
              <input id="q" name="q" type="search" defaultValue={q} placeholder={t.shop.searchPlaceholder} maxLength={80} className="field" />
            </div>
            <div>
              <label htmlFor="category" className="mb-1 block text-sm font-medium">{t.shop.category}</label>
              <select id="category" name="category" defaultValue={category} className="field">
                <option value="">{t.shop.allCategories}</option>
                {(Object.keys(t.categories) as Category[]).map((c) => (
                  <option key={c} value={c}>{t.categories[c]}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="availability" className="mb-1 block text-sm font-medium">{t.shop.availability}</label>
              <select id="availability" name="availability" defaultValue={availability} className="field">
                <option value="">{t.shop.allAvailability}</option>
                {(Object.keys(t.availability) as Availability[]).map((a) => (
                  <option key={a} value={a}>{t.availability[a]}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="btn">{t.shop.apply}</button>
              {filtered ? (
                <Link href={`/${locale}/shop`} className="btn btn-ghost">{t.shop.reset}</Link>
              ) : null}
            </div>
          </form>
        </details>

        <div className="mt-5 flex justify-end gap-2" role="group" aria-label={t.shop.sortLabel}>
          {sortLink("az", t.shop.sortAz)}
          {sortLink("recent", t.shop.sortRecent)}
        </div>

        {sorted.length === 0 ? (
          <div className="mt-8 rounded-xl bg-papaya p-10 text-center">
            <h2 className="display text-3xl">{catalogueEmpty ? t.shop.comingSoonTitle : t.shop.emptyTitle}</h2>
            <p className="mt-2 text-muted">{catalogueEmpty ? t.shop.comingSoonText : t.shop.emptyText}</p>
            {catalogueEmpty ? null : <Link href={`/${locale}/shop`} className="btn mt-6">{t.shop.reset}</Link>}
          </div>
        ) : (
          <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12">
            {sorted.map((p) => (
              <li key={p.slug}>
                <ProductCard product={p} copy={p.copy[locale]!} locale={locale} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}