import type { Metadata } from "next";
import { locales, type Locale } from "@/lib/i18n";
import { normalizeSiteUrl } from "@/lib/site";

export const siteUrl = normalizeSiteUrl(process.env.SITE_URL);
export const indexingAllowed = process.env.ALLOW_INDEXING === "true";

export function languageAlternates(path: string, available: readonly Locale[] = locales) {
  const languages: Record<string, string> = {};
  for (const l of available) languages[l] = `/${l}${path}`;
  if (available.includes("it")) languages["x-default"] = `/it${path}`;
  return languages;
}

export function pageMeta(opts: {
  locale: Locale;
  path: string;
  title: string;
  description: string;
  noindex?: boolean;
  available?: readonly Locale[];
}): Metadata {
  const { locale, path, title, description, noindex, available } = opts;
  return {
    title,
    description,
    alternates: {
      canonical: `/${locale}${path}`,
      languages: languageAlternates(path, available),
    },
    openGraph: {
      title,
      description,
      url: `/${locale}${path}`,
      locale: locale === "it" ? "it_IT" : "en_IE",
      type: "website",
    },
    robots: noindex || !indexingAllowed ? { index: false, follow: true } : undefined,
  };
}

export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
