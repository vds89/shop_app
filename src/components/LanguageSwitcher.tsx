"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { dictionaries, locales, type Locale } from "@/lib/i18n";

export function LanguageSwitcher({
  locale,
  slugs,
}: {
  locale: Locale;
  slugs: Record<Locale, string[]>;
}) {
  const pathname = usePathname() ?? `/${locale}`;
  const t = dictionaries[locale];
  const rest = pathname.replace(new RegExp(`^/${locale}`), "") || "";

  function target(l: Locale) {
    const m = rest.match(/^\/product\/([^/]+)/);
    if (m && !slugs[l].includes(m[1])) return `/${l}`;
    return `/${l}${rest}`;
  }

  return (
    <nav aria-label={t.nav.language}>
      <ul className="flex gap-1">
        {locales.map((l) => (
          <li key={l}>
            <Link
              href={target(l)}
              hrefLang={l}
              lang={l}
              aria-label={l === "it" ? "it, Italiano" : "en, English"}
              aria-current={l === locale ? "true" : undefined}
              className={`inline-flex min-h-12 min-w-10 items-center justify-center rounded-lg px-2 text-sm font-bold uppercase tracking-[0.14em] no-underline ${
                l === locale ? "bg-papaya text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {l}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

