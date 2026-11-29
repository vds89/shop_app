import Link from "next/link";
import { dictionaries, type Locale } from "@/lib/i18n";

export function Footer({ locale }: { locale: Locale }) {
  const t = dictionaries[locale];
  const links = [
    ["shop", t.nav.shop],
    ["story", t.nav.story],
    ["faq", t.nav.faq],
    ["contact", t.nav.contact],
    ["cart", t.nav.cart],
    ["withdrawal", t.withdrawal.title],
    ["terms", t.terms.title],
  ] as const;
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[1320px] gap-10 px-4 py-16 sm:px-8 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <p className="font-serif text-3xl font-medium tracking-tight">{t.shopName}</p>
          <p className="mt-1 text-sm text-muted">{t.shopNameNote}</p>
          <p className="mt-4 max-w-md text-muted">{t.footer.note}</p>
        </div>
        <nav aria-label={t.nav.main}>
          <p className="eyebrow">{t.nav.shop}</p>
          <ul className="mt-3">
            {links.map(([href, label]) => (
              <li key={href}>
                <Link href={`/${locale}/${href}`} className="inline-flex min-h-11 items-center font-medium">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="eyebrow">{t.nav.shopBy}</p>
          <ul className="mt-3">
            {Object.entries(t.categories).map(([k, label]) => (
              <li key={k}>
                <Link href={`/${locale}/shop?category=${k}`} className="inline-flex min-h-11 items-center font-medium">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="border-t border-line px-4 py-5 text-center text-sm text-muted">
        © {t.shopName} · {t.footer.rights}
      </p>
    </footer>
  );
}
