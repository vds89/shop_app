import { adminOrNull } from "@/lib/auth";
import { db } from "@/lib/db";
import { mediaPath } from "@/lib/media";
import fs from "node:fs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const p = mediaPath(id);
  if (!p) return new Response("Not found", { status: 404 });
  const row = db()
    .prepare("SELECT p.status FROM media m JOIN products p ON p.id = m.product_id WHERE m.id = ?")
    .get(id) as { status: string } | undefined;
  if (!row || !fs.existsSync(p)) return new Response("Not found", { status: 404 });
  const isPublic = row.status === "published";
  if (!isPublic && !(await adminOrNull())) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(fs.readFileSync(p)), {
    headers: {
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": isPublic ? "public, max-age=3600" : "private, no-store",
    },
  });
}
