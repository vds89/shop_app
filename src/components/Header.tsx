import Link from "next/link";
import { NavMenu } from "./NavMenu";
import { slugsByLocale } from "@/data/products";
import { dictionaries, type Locale } from "@/lib/i18n";

export async function Header({ locale }: { locale: Locale }) {
  const t = dictionaries[locale];
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface">
      <p className="bg-ink px-4 py-2 text-center text-xs font-medium tracking-wide text-wheat sm:text-sm">
        {t.demoBanner}
      </p>
      <div className="relative mx-auto flex min-h-[72px] max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-8">
        <Link
          href={`/${locale}`}
          className="flex items-center gap-3 rounded-lg py-2 no-underline"
          aria-label={t.shopName}
        >
          <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true" className="text-ink">
            <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="3.5" />
            <path d="M24 13c-1.8-2.4-5-3-7.6-1.6C13 13.200 12 17 13.600 20c1.600 3 5.500 4 8.600 2.400" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
          <span className="font-serif text-xl font-semibold tracking-tight">{t.shopName}</span>
        </Link>
        <NavMenu locale={locale} slugs={await slugsByLocale()} />
      </div>
    </header>
  );
}
