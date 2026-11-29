"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { CartLink } from "./CartLink";
import { dictionaries, type Locale } from "@/lib/i18n";

const linkCls =
  "inline-flex min-h-12 items-center rounded-lg px-3 text-sm font-medium uppercase tracking-[0.14em] text-ink hover:text-accent";

export function NavMenu({
  locale,
  slugs,
}: {
  locale: Locale;
  slugs: Record<Locale, string[]>;
}) {
  const pathname = usePathname();
  const t = dictionaries[locale];
  const cats = Object.entries(t.categories);
  const links = [
    [`/${locale}/story`, t.nav.story],
    [`/${locale}/faq`, t.nav.faq],
    [`/${locale}/contact`, t.nav.contact],
  ] as const;

  const shopBy = (
    <ul className="flex flex-col">
      {cats.map(([key, label]) => (
        <li key={key}>
          <Link
            href={`/${locale}/shop?category=${key}`}
            className="flex min-h-12 items-center rounded-lg px-4 hover:bg-papaya"
          >
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {/* key={pathname} remounts the disclosure so it closes after navigation */}
      <nav aria-label={t.nav.main} className="hidden items-center gap-1 md:flex">
        <details key={`d-${pathname}`} className="group relative">
          <summary className={`${linkCls} cursor-pointer list-none gap-2 [&::-webkit-details-marker]:hidden`}>
            {t.nav.shopBy}
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="transition-transform group-open:rotate-180">
              <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <div className="absolute left-0 top-full z-50 mt-1 min-w-56 rounded-xl border border-line bg-surface p-2 shadow-lg">
            {shopBy}
          </div>
        </details>
        {links.map(([href, label]) => (
          <Link key={href} href={href} className={linkCls}>
            {label}
          </Link>
        ))}
        <Link href={`/${locale}/shop`} className="btn btn-wheat btn-sm ml-2">
          {t.nav.shopAll}
        </Link>
        <div className="ml-2 flex items-center gap-1">
          <LanguageSwitcher locale={locale} slugs={slugs} />
          <CartLink locale={locale} />
        </div>
      </nav>

      <div className="flex items-center gap-1 md:hidden">
        <CartLink locale={locale} />
        <details key={`m-${pathname}`} className="group">
          <summary
            className="btn btn-wheat btn-sm cursor-pointer list-none px-4 [&::-webkit-details-marker]:hidden"
            aria-label={t.nav.menu}
          >
            <span className="group-open:hidden">{t.nav.menu}</span>
            <span className="hidden group-open:inline">{t.nav.closeMenu}</span>
          </summary>
          <nav
            aria-label={t.nav.main}
            className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-8rem)] overflow-y-auto border-b border-line bg-surface px-4 pb-6 pt-2 shadow-lg"
          >
            <ul className="flex flex-col">
              <li>
                <Link href={`/${locale}/shop`} className={`${linkCls} w-full`}>
                  {t.nav.shopAll}
                </Link>
              </li>
              {links.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className={`${linkCls} w-full`}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="eyebrow mt-4 px-3">{t.nav.shopBy}</p>
            {shopBy}
            <div className="mt-4 px-3">
              <LanguageSwitcher locale={locale} slugs={slugs} />
            </div>
          </nav>
        </details>
      </div>
    </>
  );
}
