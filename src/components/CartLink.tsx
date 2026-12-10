"use client";

import Link from "next/link";
import { useCart } from "@/lib/cart";
import { dictionaries, type Locale } from "@/lib/i18n";

/** The accessible name is built from real text ("Carrello 2 articoli"), so it always contains the visible label. */
export function CartLink({ locale }: { locale: Locale }) {
  const { count } = useCart();
  const t = dictionaries[locale];
  return (
    <Link
      href={`/${locale}/cart`}
      className="inline-flex min-h-12 items-center gap-2 rounded-lg px-3 text-sm font-medium uppercase tracking-[0.14em] no-underline hover:text-accent"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 8h14l-1.200 11H6.200L5 8z M9 8V6.500a3 3 0 016 0V8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <span className="sr-only lg:not-sr-only">{t.nav.cart}</span>{" "}
      <span className="min-w-6 rounded-full bg-wheat px-2 text-center text-xs font-bold leading-6">{count}</span>
      <span className="sr-only"> {t.cart.cartUnit(count)}</span>
    </Link>
  );
}
