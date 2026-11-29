import "server-only";
import { zipSync, strToU8 } from "fflate";
import { adminProduct, type Product } from "@/data/products";
import { derivativeKey } from "@/lib/media";
import { getObject } from "@/lib/storage";
import { siteUrl } from "@/lib/seo";
import { locales, type Locale } from "@/lib/i18n";

export const MAX_PACK_PRODUCTS = 20;
export const MAX_PACK_BYTES = 40 * 1024 * 1024;
export const CSV_COLUMNS = [
  "sku", "locale", "title", "description", "price_minor", "currency", "condition", "category",
  "materials", "dimensions", "quantity", "lead_time_days", "primary_image", "product_url",
] as const;

/** Always quoted; formula-looking cells are neutralised against spreadsheet injection. */
export function csvCell(value: string | number): string {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function safeDir(sku: string): string {
  return sku.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60) || "item";
}

export function listingText(p: Product, locale: Locale): string | null {
  const c = p.copy[locale];
  if (!c) return null;
  const it = locale === "it";
  const lines = [
    c.name,
    "",
    c.description,
    "",
    `${it ? "Materiali" : "Materials"}: ${c.materials}`,
    `${it ? "Dimensioni" : "Dimensions"}: ${p.dimensions}`,
    p.availability === "made_to_order"
      ? it
        ? `Realizzato su ordinazione: circa ${p.leadTimeDays} giorni lavorativi prima della spedizione.`
        : `Made to order: about ${p.leadTimeDays} working days before dispatch.`
      : it
        ? `Preparazione: circa ${p.leadTimeDays} giorni lavorativi.`
        : `Lead time: about ${p.leadTimeDays} working days.`,
  ];
  if (c.care) lines.push(`${it ? "Cura" : "Care"}: ${c.care}`);
  if (c.warnings) lines.push(`${it ? "Avvertenze" : "Warnings"}: ${c.warnings}`);
  return lines.join("\n") + "\n";
}

const CHECKLIST = `CHANNEL CHECKLIST (generic) — manual copy/paste only; nothing is published automatically.
- Verify seller/category/country eligibility of the channel for your account before listing.
- Allocate this SKU to ONE active selling channel until verified stock sync exists.
- Check product-specific obligations (safety, labelling, materials claims) with your adviser: PENDING_ADVISER.
- Confirm price, shipping and returns text on the channel match the shop.
- products.csv is a generic spreadsheet, NOT a universal import format for any marketplace.
`;

export type PackResult = { ok: true; data: Uint8Array; filename: string } | { ok: false; error: string };

export async function buildListingPack(ids: number[]): Promise<PackResult> {
  const unique = [...new Set(ids)].filter((n) => Number.isInteger(n) && n > 0);
  if (unique.length === 0) return { ok: false, error: "Nessun prodotto selezionato." };
  if (unique.length > MAX_PACK_PRODUCTS) return { ok: false, error: `Massimo ${MAX_PACK_PRODUCTS} prodotti per pacchetto.` };
  const products = (await Promise.all(unique.map((id) => adminProduct(id)))).filter((p): p is Product => !!p);
  if (products.length === 0) return { ok: false, error: "Prodotti non trovati." };

  const multi = products.length > 1;
  const files: Record<string, Uint8Array> = {};
  const csv: string[] = [CSV_COLUMNS.map(csvCell).join(",")];
  const manifestItems: unknown[] = [];
  let total = 0;
  const dirs = new Set<string>();

  for (const p of products) {
    let dir = safeDir(p.sku);
    while (dirs.has(dir)) dir += "_";
    dirs.add(dir);
    const prefix = multi ? `${dir}/` : "";
    const fileMap: string[] = [];

    for (const [i, mid] of p.mediaIds.entries()) {
      const buf = await getObject(derivativeKey(mid));
      if (!buf) continue;
      total += buf.length;
      if (total > MAX_PACK_BYTES) return { ok: false, error: "Il pacchetto supera 40 MB: seleziona meno prodotti." };
      const name = `photos/${String(i + 1).padStart(2, "0")}${i === 0 ? "-main" : ""}.jpg`;
      files[`${prefix}${name}`] = new Uint8Array(buf);
      fileMap.push(`${prefix}${name}`);
    }

    for (const locale of locales) {
      const text = listingText(p, locale);
      const c = p.copy[locale];
      if (!text || !c) continue;
      files[`${prefix}description-${locale}.txt`] = strToU8(text);
      fileMap.push(`${prefix}description-${locale}.txt`);
      csv.push(
        [
          p.sku, locale, c.name, c.description, p.priceMinor, "EUR", "new", p.category, c.materials,
          p.dimensions, Math.max(0, p.stockOnHand - p.stockReserved), p.leadTimeDays,
          fileMap.find((f) => f.includes("-main.jpg")) ?? "", `${siteUrl}/${locale}/product/${p.slug}`,
        ].map(csvCell).join(","),
      );
    }
    manifestItems.push({ sku: p.sku, status: p.status, directory: multi ? dir : ".", files: fileMap });
  }

  if (total > MAX_PACK_BYTES) return { ok: false, error: "Il pacchetto supera 40 MB: seleziona meno prodotti." };

  files["products.csv"] = strToU8("\uFEFF" + csv.join("\r\n") + "\r\n");
  files["channel-checklist.txt"] = strToU8(CHECKLIST);
  files["manifest.json"] = strToU8(
    JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), languages: locales, items: manifestItems }, null, 2),
  );

  const data = zipSync(files, { level: 6 });
  const stamp = new Date().toISOString().slice(0, 10);
  return { ok: true, data, filename: multi ? `listing-pack-${stamp}.zip` : `listing-${safeDir(products[0].sku)}-${stamp}.zip` };
}
