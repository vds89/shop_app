import type { NextRequest } from "next/server";
import { db } from "@/lib/db";

const KINDS = ["hero", "closeup", "context", "variant"] as const;

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, v + amt));
  const r = f(n >> 16);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ slug: string; n: string }> },
) {
  const { slug, n } = await ctx.params;
  const product = db()
    .prepare("SELECT tone, placeholder_count FROM products WHERE slug = ?")
    .get(slug) as { tone: string; placeholder_count: number } | undefined;
  const idx = Number(n) - 1;
  if (!product || !Number.isInteger(idx) || idx < 0 || idx >= product.placeholder_count || idx > 3) {
    return new Response("Not found", { status: 404 });
  }
  const kind = KINDS[idx];
  const tone = /^#[0-9a-f]{6}$/i.test(product.tone) ? product.tone : "#c9a98a";
  const dark = shade(tone, -50);
  const light = shade(tone, 55);
  const bg = kind === "variant" ? "#fcebe3" : kind === "context" ? "#f3e3c7" : "#fcefd5";
  let shape: string;
  switch (kind) {
    case "closeup":
      shape = `<circle cx="300" cy="380" r="260" fill="${tone}"/><circle cx="300" cy="380" r="170" fill="${light}" opacity=".7"/><circle cx="300" cy="380" r="80" fill="${dark}" opacity=".8"/>`;
      break;
    case "context":
      shape = `<rect x="0" y="560" width="600" height="180" fill="${dark}" opacity=".35"/><rect x="170" y="330" width="230" height="240" rx="34" fill="${tone}"/><rect x="420" y="440" width="100" height="130" rx="14" fill="${light}"/><circle cx="100" cy="200" r="46" fill="#fae5b9"/>`;
      break;
    case "variant":
      shape = `<rect x="160" y="250" width="280" height="300" rx="150" fill="${light}"/><rect x="205" y="300" width="190" height="200" rx="100" fill="${dark}" opacity=".6"/>`;
      break;
    default:
      shape = `<rect x="140" y="230" width="320" height="330" rx="56" fill="${tone}"/><rect x="185" y="275" width="230" height="240" rx="36" fill="${light}" opacity=".6"/><circle cx="300" cy="395" r="38" fill="${dark}" opacity=".7"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><rect width="600" height="800" fill="${bg}"/>${shape}<rect x="0" y="740" width="600" height="60" fill="#3e012f" opacity=".85"/><text x="300" y="777" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" fill="#fff" letter-spacing="2">FOTO SEGNAPOSTO / PLACEHOLDER</text></svg>`;
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=86400",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
