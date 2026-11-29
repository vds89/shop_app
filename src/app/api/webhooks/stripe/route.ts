import { handleWebhook } from "@/lib/webhook";

export const dynamic = "force-dynamic";

// The signature is computed over the exact bytes sent, so the body is read as raw text and never re-serialised.
export async function POST(req: Request) {
  const raw = await req.text();
  const r = await handleWebhook(raw, req.headers.get("stripe-signature"));
  return new Response(r.body, { status: r.status });
}
