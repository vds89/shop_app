import crypto from "node:crypto";
import { reconcileOrders } from "@/lib/order-ops";

export const dynamic = "force-dynamic";

/** Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`. Without a configured secret it refuses everything. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret ?? ""}`;
  const ok = !!secret && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
  if (!ok) return new Response("Not found", { status: 404 });
  return Response.json(await reconcileOrders(), { headers: { "Cache-Control": "no-store" } });
}
