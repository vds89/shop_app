import { adminOrNull } from "@/lib/auth";
import { audit } from "@/lib/db";
import { buildListingPack } from "@/lib/listing";

export const dynamic = "force-dynamic";

const deny = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const user = await adminOrNull();
  if (!user) return deny();
  const ids = new URL(req.url).searchParams
    .getAll("ids")
    .flatMap((s) => s.split(","))
    .map((s) => Number(s))
    .filter((n) => Number.isInteger(n));
  const pack = await buildListingPack(ids);
  if (!pack.ok) return new Response(pack.error, { status: 400, headers: { "Cache-Control": "no-store" } });
  await audit(user.id, "export.listing_pack", "product", ids.join(","));
  return new Response(new Uint8Array(pack.data), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${pack.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
