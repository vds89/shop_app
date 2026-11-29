import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { db, mediaDir } from "@/lib/db";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_PHOTOS = 10;
const ALLOWED = new Set(["jpeg", "png", "webp"]);

export type UploadResult = { ok: true; id: string } | { ok: false; error: string };

/** Verifies the bytes really decode as an image (client MIME is ignored), strips metadata, re-encodes to JPEG. */
export async function storeUpload(productId: number, file: File): Promise<UploadResult> {
  if (file.size === 0) return { ok: false, error: "File vuoto." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: `${file.name}: supera 8 MB.` };
  const count = db().prepare("SELECT COUNT(*) AS n FROM media WHERE product_id = ?").get(productId) as { n: number };
  if (count.n >= MAX_PHOTOS) return { ok: false, error: `Massimo ${MAX_PHOTOS} foto per prodotto.` };

  const input = Buffer.from(await file.arrayBuffer());
  try {
    const meta = await sharp(input, { limitInputPixels: 40_000_000, failOn: "error" }).metadata();
    if (!meta.format || !ALLOWED.has(meta.format)) {
      return { ok: false, error: `${file.name}: formato non supportato (usa JPEG, PNG o WebP).` };
    }
    const out = await sharp(input, { limitInputPixels: 40_000_000, failOn: "error" })
      .rotate()
      .resize({ width: 1600, height: 2000, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    const id = crypto.randomBytes(16).toString("hex");
    fs.writeFileSync(path.join(mediaDir, `${id}.jpg`), out.data);
    const pos = db().prepare("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM media WHERE product_id = ?").get(productId) as { p: number };
    db()
      .prepare("INSERT INTO media (id, product_id, position, bytes, width, height, created_at) VALUES (?,?,?,?,?,?,?)")
      .run(id, productId, pos.p, out.data.length, out.info.width, out.info.height, Date.now());
    return { ok: true, id };
  } catch {
    return { ok: false, error: `${file.name}: immagine non valida o danneggiata.` };
  }
}

export function mediaPath(id: string): string | null {
  return /^[a-f0-9]{32}$/.test(id) ? path.join(mediaDir, `${id}.jpg`) : null;
}

export function removeMediaFile(id: string) {
  const p = mediaPath(id);
  if (p) fs.rmSync(p, { force: true });
}
