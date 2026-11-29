import type { MetadataRoute } from "next";
import { publishedProducts } from "@/data/products";
import { locales } from "@/lib/i18n";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/shop", "/story", "/faq", "/contact"];
  const entries: MetadataRoute.Sitemap = [];
  const add = (path: string, available: readonly string[]) => {
    for (const l of available) {
      entries.push({
        url: `${siteUrl}/${l}${path}`,
        alternates: {
          languages: Object.fromEntries(available.map((x) => [x, `${siteUrl}/${x}${path}`])),
        },
      });
    }
  };
  for (const p of pages) add(p, locales);
  for (const p of publishedProducts()) {
    add(`/product/${p.slug}`, locales.filter((l) => p.copy[l]));
  }
  return entries;
}
