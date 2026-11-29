import { adminOrNull } from "@/lib/auth";
import { audit, db } from "@/lib/db";
import { csvCell } from "@/lib/listing";

export const dynamic = "force-dynamic";

const COLS = [
  "order_ref", "paid_at_utc", "currency", "items_minor", "shipping_minor", "total_minor", "refunded_minor", "net_minor",
  "ship_country", "customer_name", "payment_provider", "payment_ref", "payment_status", "fiscal_status", "fiscal_ref", "fiscal_note",
] as const;

/** Minimum fields for the accountant. No card data, no street address, no email. Contains personal data (name): handle accordingly. */
export async function GET() {
  const user = await adminOrNull();
  if (!user) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const rows = await db.q<Record<string, string | number | null>>(
    "SELECT * FROM orders WHERE payment_status IN ('paid','partially_refunded','refunded') ORDER BY id",
  );
  const lines = [COLS.map(csvCell).join(",")];
  for (const o of rows) {
    lines.push(
      [
        o.public_ref, o.paid_at ? new Date(Number(o.paid_at)).toISOString() : "", o.currency, o.items_minor, o.shipping_minor, o.total_minor,
        o.refunded_minor, Number(o.total_minor) - Number(o.refunded_minor), o.ship_country, o.customer_name, o.provider, o.provider_payment_ref ?? "",
        o.payment_status, o.fiscal_status, o.fiscal_ref, o.fiscal_note,
      ].map((v) => csvCell(v ?? "")).join(","),
    );
  }
  await audit(user.id, "export.fiscal", "orders", "all", `${rows.length} rows`);
  return new Response("\uFEFF" + lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fiscal-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
