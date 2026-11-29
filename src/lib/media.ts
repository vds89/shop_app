import "server-only";
import crypto from "node:crypto";
import sharp from "sharp";
import { db, type Db } from "@/lib/db";
import { getObject, putObject, removeObjects } from "@/lib/storage";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTOS = 10;
const ALLOWED = new Set(["jpeg", "png", "webp"]);
const PIXELS = 40_000_000;

export type UploadResult = { ok: true; id: string } | { ok: false; error: string };

export const originalKey = (id: string) => `originals/${id}`;
export const derivativeKey = (id: string) => `derivatives/${id}.jpg`;
export const isMediaId = (id: string) => /^[a-f0-9]{32}$/.test(id);
export const newMediaId = () => crypto.randomBytes(16).toString("hex");

export async function photoSlotsLeft(productId: number, d: Db = db): Promise<number> {
  const r = await d.one<{ n: number }>("SELECT COUNT(*) AS n FROM media WHERE product_id = ?", [productId]);
  return Math.max(0, MAX_PHOTOS - (r?.n ?? 0));
}

/**
 * Verifies the bytes really decode as an image (client MIME is ignored), keeps the untouched original in the
 * private bucket, and publishes only a metadata-free, resized JPEG derivative.
 */
export async function processUpload(
  productId: number,
  id: string,
  original: Buffer,
  label: string,
  alreadyStored: boolean,
): Promise<UploadResult> {
  const cleanup = () => (alreadyStored ? removeObjects([originalKey(id)]) : Promise.resolve());
  if (original.length === 0) {
    await cleanup();
    return { ok: false, error: `${label}: file vuoto.` };
  }
  if (original.length > MAX_UPLOAD_BYTES) {
    await cleanup();
    return { ok: false, error: `${label}: supera 10 MB.` };
  }
  if ((await photoSlotsLeft(productId)) === 0) {
    await cleanup();
    return { ok: false, error: `Massimo ${MAX_PHOTOS} foto per prodotto.` };
  }
  try {
    const meta = await sharp(original, { limitInputPixels: PIXELS, failOn: "error" }).metadata();
    if (!meta.format || !ALLOWED.has(meta.format)) {
      await cleanup();
      return { ok: false, error: `${label}: formato non supportato (usa JPEG, PNG o WebP).` };
    }
    const out = await sharp(original, { limitInputPixels: PIXELS, failOn: "error" })
      .rotate()
      .resize({ width: 1600, height: 2000, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    if (!alreadyStored) await putObject(originalKey(id), original, `image/${meta.format}`);
    await putObject(derivativeKey(id), out.data, "image/jpeg");
    const pos = await db.one<{ p: number }>("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM media WHERE product_id = ?", [productId]);
    await db.exec(
      "INSERT INTO media (id, product_id, position, bytes, width, height, has_original, created_at) VALUES (?,?,?,?,?,?,1,?)",
      [id, productId, pos?.p ?? 1, out.data.length, out.info.width, out.info.height, Date.now()],
    );
    return { ok: true, id };
  } catch {
    await cleanup();
    return { ok: false, error: `${label}: immagine non valida o danneggiata.` };
  }
}

/** Server-side upload (used when direct-to-storage upload is not available, e.g. local development). */
export async function storeUpload(productId: number, file: File): Promise<UploadResult> {
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: `${file.name}: supera 10 MB.` };
  return processUpload(productId, newMediaId(), Buffer.from(await file.arrayBuffer()), file.name, false);
}

/** Finishes a direct upload: the browser already put the file at originals/<id>. */
export async function finalizeDirectUpload(productId: number, id: string): Promise<UploadResult> {
  if (!isMediaId(id)) return { ok: false, error: "Identificativo foto non valido." };
  const exists = await db.one("SELECT 1 FROM media WHERE id = ?", [id]);
  if (exists) return { ok: false, error: "Foto già registrata." };
  const buf = await getObject(originalKey(id));
  if (!buf) return { ok: false, error: "Caricamento non trovato: riprova." };
  return processUpload(productId, id, buf, "Foto", true);
}

export async function removeMedia(id: string) {
  if (!isMediaId(id)) return;
  await removeObjects([originalKey(id), derivativeKey(id)]);
}
