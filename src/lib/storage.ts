import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const BUCKET = process.env.SUPABASE_STORAGE_BUCKET ?? "product-media";

const supabaseUrl = () => process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;

export function storageMode(): "supabase" | "local" {
  return supabaseUrl() && serviceKey() ? "supabase" : "local";
}

type G = typeof globalThis & { __supa?: SupabaseClient };

function client(): SupabaseClient {
  const g = globalThis as G;
  g.__supa ??= createClient(supabaseUrl()!, serviceKey()!, { auth: { persistSession: false, autoRefreshToken: false } });
  return g.__supa;
}

const localRoot = () => path.resolve(process.env.DATA_DIR ?? "data", "storage");

function localPath(p: string) {
  if (!/^(originals|derivatives)\/[a-f0-9]{32}(\.jpg)?$/.test(p)) throw new Error("bad storage path");
  return path.join(localRoot(), p);
}

function assertLocalAllowed() {
  if (process.env.VERCEL || (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_STORAGE !== "1")) {
    throw new Error("Supabase Storage is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  }
}

export async function putObject(p: string, data: Buffer, contentType: string) {
  if (storageMode() === "supabase") {
    const { error } = await client().storage.from(BUCKET).upload(p, data, { contentType, upsert: true });
    if (error) throw new Error(`storage upload failed: ${error.message}`);
    return;
  }
  assertLocalAllowed();
  const f = localPath(p);
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, data);
}

export async function getObject(p: string): Promise<Buffer | null> {
  if (storageMode() === "supabase") {
    const { data, error } = await client().storage.from(BUCKET).download(p);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  }
  assertLocalAllowed();
  try {
    return await fs.readFile(localPath(p));
  } catch {
    return null;
  }
}

export async function removeObjects(paths: string[]) {
  if (paths.length === 0) return;
  if (storageMode() === "supabase") {
    await client().storage.from(BUCKET).remove(paths);
    return;
  }
  assertLocalAllowed();
  await Promise.all(paths.map((p) => fs.rm(localPath(p), { force: true })));
}

export type SignedUpload = { path: string; token: string; url: string; key: string };

/** Lets the browser upload straight to the private bucket (bypasses Vercel's ~4.5 MB request limit). */
export async function createSignedUpload(p: string): Promise<SignedUpload> {
  const { data, error } = await client().storage.from(BUCKET).createSignedUploadUrl(p);
  if (error || !data) throw new Error(`signed upload failed: ${error?.message}`);
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  return { path: data.path, token: data.token, url: supabaseUrl()!, key };
}
