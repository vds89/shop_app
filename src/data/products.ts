import "server-only";
import { db } from "@/lib/db";
import type { Locale } from "@/lib/i18n";

export type Category = "ceramics" | "textiles" | "jewellery" | "woodwork";
export type Availability = "in_stock" | "made_to_order" | "sold_out";
export type Status = "draft" | "published" | "archived";

export const categories: Category[] = ["ceramics", "textiles", "jewellery", "woodwork"];

export type ProductCopy = {
  name: string;
  short: string;
  description: string;
  materials: string;
  care?: string;
  warnings?: string;
  alts: string[];
};

export type Product = {
  id: number;
  slug: string;
  sku: string;
  category: Category;
  priceMinor: number;
  availability: Availability;
  oneOff: boolean;
  leadTimeDays: number;
  personalization: boolean;
  dimensions: string;
  weightG: number;
  featured: boolean;
  tone: string;
  status: Status;
  stockOnHand: number;
  stockReserved: number;
  lowStockThreshold: number;
  channel: string;
  mediaIds: string[];
  images: string[];
  copy: Partial<Record<Locale, ProductCopy>>;
};

type Row = Record<string, string | number | null>;

function imageUrls(row: Row, mediaIds: string[]): string[] {
  if (mediaIds.length > 0) return mediaIds.map((id) => `/media/${id}`);
  return Array.from({ length: Number(row.placeholder_count) || 1 }, (_, i) => `/placeholder/${row.slug}/${i + 1}`);
}

function altFor(locale: Locale, name: string, i: number, total: number, real: boolean) {
  const n = total > 1 ? ` (${i + 1}/${total})` : "";
  if (real) return `${name}${n}`;
  return locale === "it" ? `Foto segnaposto: ${name}${n}` : `Placeholder photo: ${name}${n}`;
}

async function map(rows: Row[]): Promise<Product[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => Number(r.id));
  const [media, copies] = await Promise.all([
    db.q<{ id: string; product_id: number }>("SELECT id, product_id FROM media WHERE product_id = ANY(?::bigint[]) ORDER BY position", [ids]),
    db.q<Row>("SELECT * FROM product_copy WHERE product_id = ANY(?::bigint[])", [ids]),
  ]);
  return rows.map((r) => {
    const id = Number(r.id);
    const mediaIds = media.filter((m) => m.product_id === id).map((m) => m.id);
    const images = imageUrls(r, mediaIds);
    const copy: Product["copy"] = {};
    for (const c of copies.filter((x) => Number(x.product_id) === id)) {
      const locale = c.locale as Locale;
      const name = String(c.name);
      if (!name.trim()) continue;
      copy[locale] = {
        name,
        short: String(c.short),
        description: String(c.description),
        materials: String(c.materials),
        care: String(c.care) || undefined,
        warnings: String(c.warnings) || undefined,
        alts: images.map((_, i) => altFor(locale, name, i, images.length, mediaIds.length > 0)),
      };
    }
    const onHand = Number(r.stock_on_hand);
    const reserved = Number(r.stock_reserved);
    let availability = r.availability as Availability;
    if (availability === "in_stock" && onHand - reserved <= 0) availability = "sold_out";
    return {
      id,
      slug: String(r.slug),
      sku: String(r.sku),
      category: r.category as Category,
      priceMinor: Number(r.price_minor),
      availability,
      oneOff: !!r.one_off,
      leadTimeDays: Number(r.lead_time_days),
      personalization: !!r.personalization,
      dimensions: String(r.dimensions),
      weightG: Number(r.weight_g),
      featured: !!r.featured,
      tone: String(r.tone),
      status: r.status as Status,
      stockOnHand: onHand,
      stockReserved: reserved,
      lowStockThreshold: Number(r.low_stock_threshold),
      channel: String(r.channel),
      mediaIds,
      images,
      copy,
    };
  });
}

/** Only published products ever reach the public storefront. */
export async function publishedProducts(): Promise<Product[]> {
  return map(await db.q<Row>("SELECT * FROM products WHERE status = 'published' ORDER BY id"));
}

export async function productsFor(locale: Locale): Promise<Product[]> {
  return (await publishedProducts()).filter((p) => p.copy[locale]);
}

export async function getProduct(slug: string, locale: Locale) {
  const row = await db.one<Row>("SELECT * FROM products WHERE slug = ? AND status = 'published'", [slug]);
  if (!row) return null;
  const [p] = await map([row]);
  const c = p.copy[locale];
  return c ? { product: p, copy: c } : null;
}

export async function slugsByLocale(): Promise<Record<Locale, string[]>> {
  const all = await publishedProducts();
  return {
    it: all.filter((p) => p.copy.it).map((p) => p.slug),
    en: all.filter((p) => p.copy.en).map((p) => p.slug),
  };
}
export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/* Admin-only readers (callers must have passed requireAdmin). */
export async function adminProducts(): Promise<Product[]> {
  return map(await db.q<Row>("SELECT * FROM products ORDER BY updated_at DESC"));
}

export async function adminProduct(id: number): Promise<Product | null> {
  const row = await db.one<Row>("SELECT * FROM products WHERE id = ?", [id]);
  return row ? (await map([row]))[0] : null;
}