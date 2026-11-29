import { adminOrNull } from "@/lib/auth";
import { db } from "@/lib/db";
import { derivativeKey, isMediaId } from "@/lib/media";
import { getObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Serves only the cleaned derivative. Originals stay private in the bucket. Unpublished photos need an admin session. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isMediaId(id)) return new Response("Not found", { status: 404 });
  const row = await db.one<{ status: string }>(
    "SELECT p.status FROM media m JOIN products p ON p.id = m.product_id WHERE m.id = ?",
    [id],
  );
  if (!row) return new Response("Not found", { status: 404 });
  const isPublic = row.status === "published";
  if (!isPublic && !(await adminOrNull())) return new Response("Not found", { status: 404 });
  const buf = await getObject(derivativeKey(id));
  if (!buf) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": isPublic ? "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" : "private, no-store",
    },
  });
}
