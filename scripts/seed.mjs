// Inserts the labelled DEMO products (only if the products table is empty). Usage: npm run db:seed
// Never run this against a database holding real products; it refuses when any product exists.
import pg from "pg";
import { seedProducts } from "../src/data/seed.ts";

pg.types.setTypeParser(20, (v) => Number(v));
const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING;
if (!raw) {
  console.error("Set DATABASE_URL (local) or POSTGRES_URL (Supabase).");
  process.exit(1);
}
const url = new URL(raw);
url.searchParams.delete("sslmode");
url.searchParams.delete("supa");
const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
const client = new pg.Client({
  connectionString: url.toString(),
  ssl: process.env.DATABASE_SSL === "disable" || local ? false : { rejectUnauthorized: false },
});
await client.connect();
try {
  const { rows } = await client.query("SELECT COUNT(*) AS n FROM products");
  if (rows[0].n > 0) {
    console.log("products table is not empty: nothing seeded.");
  } else {
    const now = Date.now();
    await client.query("BEGIN");
    for (const p of seedProducts) {
      const stock = p.availability === "sold_out" ? 0 : p.oneOff ? 1 : 5;
      const r = await client.query(
        `INSERT INTO products (slug, sku, category, price_minor, availability, one_off, lead_time_days, personalization,
           dimensions, weight_g, featured, tone, placeholder_count, status, ever_published, stock_on_hand, low_stock_threshold, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'published',1,$14,1,$15,$15) RETURNING id`,
        [p.slug, p.sku, p.category, p.priceMinor, p.availability, p.oneOff ? 1 : 0, p.leadTimeDays, p.personalization ? 1 : 0,
         p.dimensions, p.weightG, p.featured ? 1 : 0, p.tone, p.placeholderCount, stock, now],
      );
      for (const [locale, c] of Object.entries(p.copy)) {
        if (!c) continue;
        await client.query(
          "INSERT INTO product_copy (product_id, locale, name, short, description, materials, care, warnings) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
          [r.rows[0].id, locale, c.name, c.short, c.description, c.materials, c.care ?? "", c.warnings ?? ""],
        );
      }
    }
    await client.query("COMMIT");
    console.log(`seeded ${seedProducts.length} demo products`);
  }
} catch (e) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
