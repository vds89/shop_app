import Link from "next/link";
import { dictionaries, type Locale } from "@/lib/i18n";
import { sellerInfo } from "@/lib/seller";

export function Footer({ locale }: { locale: Locale }) {
  const t = dictionaries[locale];
  const s = sellerInfo();
  const links = [
    ["shop", t.nav.shop],
    ["story", t.nav.story],
    ["faq", t.nav.faq],
    ["contact", t.nav.contact],
    ["cart", t.nav.cart],
  ] as const;
  const legal = [
    ["terms", t.terms.title],
    ["returns", t.returns.title],
    ["withdrawal", t.withdrawal.title],
    ["privacy", t.privacy.title],
  ] as const;
  const sellerLine = [s.name, s.address, s.vatId ? (locale === "it" ? `P.IVA/C.F. ${s.vatId}` : `VAT/Tax ${s.vatId}`) : ""].filter(Boolean).join(" · ");
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[1320px] gap-10 px-4 py-16 sm:px-8 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <p className="font-serif text-3xl font-medium tracking-tight">{t.shopName}</p>
          <p className="mt-3 max-w-md text-muted">{t.footer.tagline}</p>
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
        <nav aria-label={t.footer.legal}>
          <p className="eyebrow">{t.footer.legal}</p>
          <ul className="mt-3">
            {legal.map(([href, label]) => (
              <li key={href}>
                <Link href={`/${locale}/${href}`} className="inline-flex min-h-11 items-center font-medium">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <p className="border-t border-line px-4 py-5 text-center text-sm text-muted">
        © {new Date().getFullYear()} {t.shopName}
        {sellerLine ? ` · ${sellerLine}` : ""}
      </p>
    </footer>
  );
}
