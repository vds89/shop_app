"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  clearFailures, endSession, hashPassword, matchTotp, passwordProblem, pendingMfaUser, recordFailure,
  requireAdmin, startSession, tooManyFailures, upgradeSessionToMfa, userByInvite, verifyPassword,
} from "@/lib/auth";
import { audit, db, tx } from "@/lib/db";
import {
  finalizeDirectUpload, MAX_PHOTOS, newMediaId, originalKey, photoSlotsLeft, removeMedia, storeUpload,
} from "@/lib/media";
import { createSignedUpload, storageMode, type SignedUpload } from "@/lib/storage";
import { categories } from "@/data/products";

export type FormState = {
  errors?: Record<string, string>;
  message?: string;
  values?: Record<string, string>;
};

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function clientKey(prefix: string, extra: string) {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  return `${prefix}:${extra}:${ip}`;
}

/* ---------------- auth ---------------- */
export async function loginAction(_: FormState, f: FormData): Promise<FormState> {
  const email = str(f, "email").toLowerCase().slice(0, 200);
  const password = String(f.get("password") ?? "").slice(0, 300);
  const key = await clientKey("login", email);
  if (await tooManyFailures(key)) return { message: "Troppi tentativi. Riprova tra 15 minuti." };
  const user = await db.one<{ id: number; pass_hash: string | null; totp_enabled: number }>(
    "SELECT id, pass_hash, totp_enabled FROM users WHERE email = ?",
    [email],
  );
  const ok = verifyPassword(password, user?.pass_hash ?? null);
  if (!user || !ok || !user.totp_enabled) {
    await recordFailure(key);
    return { message: "Credenziali non valide." };
  }
  await clearFailures(key);
  await startSession(user.id, false);
  redirect("/admin/login/mfa");
}

export async function mfaAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await pendingMfaUser();
  if (!user) redirect("/admin/login");
  const key = await clientKey("mfa", user.email);
  if (await tooManyFailures(key)) return { message: "Troppi tentativi. Riprova tra 15 minuti." };
  const row = await db.one<{ totp_secret: string; totp_last_step: number }>(
    "SELECT totp_secret, totp_last_step FROM users WHERE id = ?",
    [user.id],
  );
  const step = row ? matchTotp(row.totp_secret, str(f, "code").replace(/\s/g, ""), row.totp_last_step) : null;
  if (step === null) {
    await recordFailure(key);
    return { message: "Codice non valido." };
  }
  // Atomic replay guard: only one request can advance the step.
  const advanced = await db.exec("UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?", [step, user.id, step]);
  if (advanced === 0) return { message: "Codice già usato. Attendi il prossimo codice." };
  await clearFailures(key);
  await upgradeSessionToMfa(user.id);
  await audit(user.id, "login", "user", user.id);
  redirect("/admin");
}

export async function logoutAction() {
  await endSession();
  redirect("/admin/login");
}

export async function acceptInviteAction(_: FormState, f: FormData): Promise<FormState> {
  const token = str(f, "token");
  const key = await clientKey("invite", token.slice(0, 8));
  if (await tooManyFailures(key)) return { message: "Troppi tentativi." };
  const user = await userByInvite(token);
  if (!user || !user.totp_secret) return { message: "Invito non valido o scaduto." };
  const name = str(f, "name").slice(0, 100);
  const password = String(f.get("password") ?? "");
  const problem = passwordProblem(password);
  const errors: Record<string, string> = {};
  if (!name) errors.name = "Inserisci il tuo nome.";
  if (problem) errors.password = problem;
  if (password !== String(f.get("password2") ?? "")) errors.password2 = "Le password non coincidono.";
  if (Object.keys(errors).length) return { errors, values: { name } };
  const step = matchTotp(user.totp_secret, str(f, "code").replace(/\s/g, ""), 0);
  if (step === null) {
    await recordFailure(key);
    return { errors: { code: "Codice non valido: controlla l’app di autenticazione." }, values: { name } };
  }
  const done = await db.exec(
    `UPDATE users SET name = ?, pass_hash = ?, totp_enabled = 1, totp_last_step = ?, invite_hash = NULL, invite_expires = NULL
     WHERE id = ? AND pass_hash IS NULL`,
    [name, hashPassword(password), step, user.id],
  );
  if (done === 0) return { message: "Invito non valido o scaduto." };
  await audit(user.id, "invite.accept", "user", user.id);
  redirect("/admin/login?invited=1");
}

/* ---------------- products ---------------- */
function parsePrice(v: string): number | null {
  const s = v.replace(/\s/g, "").replace("€", "").replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function intField(f: FormData, k: string, min: number, max: number, label: string, errors: Record<string, string>) {
  const raw = str(f, k);
  const n = raw === "" ? 0 : Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    errors[k] = `${label}: inserisci un numero intero tra ${min} e ${max}.`;
    return 0;
  }
  return n;
}

export async function saveProductAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const idRaw = str(f, "id");
  const id = idRaw ? Number(idRaw) : null;
  const values: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (typeof v === "string" && k !== "id") values[k] = v;
  const errors: Record<string, string> = {};

  const sku = str(f, "sku");
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/.test(sku)) errors.sku = "SKU: 2–40 caratteri (lettere, numeri, - o _).";
  const price = parsePrice(str(f, "price"));
  if (price === null) errors.price = "Prezzo non valido (es. 28,00).";
  const category = str(f, "category");
  if (!(categories as string[]).includes(category)) errors.category = "Scegli una categoria.";
  const availability = str(f, "availability");
  if (!["in_stock", "made_to_order", "sold_out"].includes(availability)) errors.availability = "Scegli la disponibilità.";
  const channel = str(f, "channel");
  if (!["shop", "etsy", "instagram", "other"].includes(channel)) errors.channel = "Canale non valido.";
  const lead = intField(f, "lead_time_days", 0, 365, "Giorni di preparazione", errors);
  const weight = intField(f, "weight_g", 0, 100000, "Peso (g)", errors);
  const low = intField(f, "low_stock_threshold", 0, 1000, "Soglia scorta bassa", errors);
  const initialStock = id ? 0 : intField(f, "initial_stock", 0, 100000, "Scorta iniziale", errors);
  const tone = /^#[0-9a-fA-F]{6}$/.test(str(f, "tone")) ? str(f, "tone") : "#c9a98a";

  const copy: Record<string, Record<string, string>> = {};
  for (const l of ["it", "en"]) {
    const c = {
      name: str(f, `${l}_name`).slice(0, 120),
      short: str(f, `${l}_short`).slice(0, 200),
      description: str(f, `${l}_description`).slice(0, 3000),
      materials: str(f, `${l}_materials`).slice(0, 300),
      care: str(f, `${l}_care`).slice(0, 500),
      warnings: str(f, `${l}_warnings`).slice(0, 800),
    };
    const any = Object.values(c).some(Boolean);
    if (l === "it" && !c.name) errors.it_name = "Il nome italiano è obbligatorio.";
    if (l === "en" && any && !c.name) errors.en_name = "Per pubblicare l'inglese serve il nome (o svuota tutti i campi EN).";
    if (c.name || l === "it") copy[l] = c;
  }
  if (Object.keys(errors).length) return { errors, values, message: "Controlla i campi evidenziati." };

  const dup = await db.one("SELECT id FROM products WHERE sku = ? AND id IS DISTINCT FROM ?::bigint", [sku, id]);
  if (dup) return { errors: { sku: "Questo SKU esiste già." }, values, message: "Controlla i campi evidenziati." };

  const now = Date.now();
  const oneOff = f.get("one_off") ? 1 : 0;
  const pers = f.get("personalization") ? 1 : 0;
  const featured = f.get("featured") ? 1 : 0;
  const dims = str(f, "dimensions").slice(0, 100);
  let savedId: number;
  try {
    savedId = await tx(async (t) => {
      let pid: number;
      if (id) {
        const n = await t.exec(
          `UPDATE products SET sku=?, category=?, price_minor=?, availability=?, one_off=?, lead_time_days=?,
            personalization=?, dimensions=?, weight_g=?, featured=?, tone=?, low_stock_threshold=?, channel=?, updated_at=? WHERE id=?`,
          [sku, category, price!, availability, oneOff, lead, pers, dims, weight, featured, tone, low, channel, now, id],
        );
        if (n === 0) throw new Error("not-found");
        pid = id;
      } else {
        const base = slugify(copy.it.name) || slugify(sku) || "prodotto";
        let slug = base;
        let n = 1;
        while (await t.one("SELECT 1 FROM products WHERE slug = ?", [slug])) slug = `${base}-${++n}`;
        const r = await t.one<{ id: number }>(
          `INSERT INTO products (slug, sku, category, price_minor, availability, one_off, lead_time_days, personalization,
            dimensions, weight_g, featured, tone, low_stock_threshold, channel, status, stock_on_hand, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'draft', ?, ?, ?) RETURNING id`,
          [slug, sku, category, price!, availability, oneOff, lead, pers, dims, weight, featured, tone, low, channel, initialStock, now, now],
        );
        pid = r!.id;
      }
      await t.exec("DELETE FROM product_copy WHERE product_id = ?", [pid]);
      for (const [l, c] of Object.entries(copy)) {
        await t.exec(
          "INSERT INTO product_copy (product_id, locale, name, short, description, materials, care, warnings) VALUES (?,?,?,?,?,?,?,?)",
          [pid, l, c.name, c.short, c.description, c.materials, c.care, c.warnings],
        );
      }
      await audit(user.id, id ? "product.update" : "product.create", "product", pid, sku, t);
      return pid;
    });
  } catch {
    return { message: "Salvataggio non riuscito.", values };
  }
  // "Salva e pubblica": publish right after saving, so unsaved form changes (e.g. "In evidenza") are not lost.
  if (str(f, "intent") === "publish") {
    const saved = (await ensureProduct(savedId))!;
    const problem = await publishProblems(saved);
    if (problem) {
      revalidatePath("/", "layout");
      redirect(`/admin/products/${savedId}?error=${encodeURIComponent("Modifiche salvate, ma non pubblicato. " + problem)}`);
    }
    await db.exec("UPDATE products SET status = 'published', ever_published = 1, updated_at = ? WHERE id = ?", [Date.now(), savedId]);
    await audit(user.id, "product.publish", "product", savedId, saved.sku);
  }
  revalidatePath("/", "layout");
  redirect(`/admin/products/${savedId}?saved=1`);
}

type ProductRow = { id: number; status: string; ever_published: number; price_minor: number; sku: string; slug: string };
const ensureProduct = (id: number) =>
  Number.isInteger(id) ? db.one<ProductRow>("SELECT * FROM products WHERE id = ?", [id]) : Promise.resolve(undefined);

/** Returns a human-readable list of what is missing, or null when the product can be published. */
async function publishProblems(p: ProductRow): Promise<string | null> {
  const it = await db.one<{ name: string; description: string }>(
    "SELECT name, description FROM product_copy WHERE product_id = ? AND locale = 'it'",
    [p.id],
  );
  const media = await db.one<{ n: number }>("SELECT COUNT(*) AS n FROM media WHERE product_id = ?", [p.id]);
  const problems: string[] = [];
  if (!it?.name) problems.push("nome italiano");
  if (!it?.description) problems.push("descrizione italiana");
  if (p.price_minor <= 0) problems.push("prezzo");
  if ((media?.n ?? 0) === 0 && !p.ever_published) problems.push("almeno una foto");
  return problems.length ? "Per pubblicare mancano: " + problems.join(", ") : null;
}

export async function setStatusAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const to = str(f, "to");
  const p = await ensureProduct(id);
  if (!p || !["publish", "unpublish", "archive", "restore"].includes(to)) redirect("/admin");
  if (to === "publish") {
    const problem = await publishProblems(p);
    if (problem) redirect(`/admin/products/${id}?error=${encodeURIComponent(problem)}`);
  }
  const next = to === "publish" ? "published" : to === "archive" ? "archived" : "draft";
  await db.exec(
    "UPDATE products SET status = ?, ever_published = CASE WHEN ? = 'published' THEN 1 ELSE ever_published END, updated_at = ? WHERE id = ?",
    [next, next, Date.now(), id],
  );
  await audit(user.id, `product.${to}`, "product", id, p.sku);
  revalidatePath("/", "layout");
  redirect(`/admin/products/${id}?saved=1`);
}

export async function duplicateAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const p = Number.isInteger(id) ? await db.one("SELECT * FROM products WHERE id = ?", [id]) : undefined;
  if (!p) redirect("/admin");
  const newId = await tx(async (t) => {
    let sku = `${p.sku}-COPIA`;
    let slug = `${p.slug}-copia`;
    let n = 1;
    while (await t.one("SELECT 1 FROM products WHERE sku = ? OR slug = ?", [sku, slug])) {
      n++;
      sku = `${p.sku}-COPIA${n}`;
      slug = `${p.slug}-copia${n}`;
    }
    const now = Date.now();
    const r = await t.one<{ id: number }>(
      `INSERT INTO products (slug, sku, category, price_minor, availability, one_off, lead_time_days, personalization,
        dimensions, weight_g, featured, tone, placeholder_count, low_stock_threshold, channel, status, stock_on_hand, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,0,?,1,?,?, 'draft', 0, ?, ?) RETURNING id`,
      [slug, sku, p.category, p.price_minor, p.availability, p.one_off, p.lead_time_days, p.personalization, p.dimensions, p.weight_g, p.tone, p.low_stock_threshold, p.channel, now, now],
    );
    await t.exec(
      `INSERT INTO product_copy (product_id, locale, name, short, description, materials, care, warnings)
       SELECT ?, locale, name || CASE WHEN locale = 'it' THEN ' (copia)' ELSE ' (copy)' END, short, description, materials, care, warnings
       FROM product_copy WHERE product_id = ?`,
      [r!.id, id],
    );
    await audit(user.id, "product.duplicate", "product", r!.id, `da ${p.sku}`, t);
    return r!.id;
  });
  redirect(`/admin/products/${newId}?saved=1`);
}

export async function deleteDraftAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const p = await ensureProduct(id);
  if (!p) redirect("/admin");
  const refs = await db.one<{ n: number }>("SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?", [id]);
  if (p.status !== "draft" || p.ever_published || (refs?.n ?? 0) > 0 || str(f, "confirm") !== p.sku) {
    redirect(`/admin/products/${id}?error=${encodeURIComponent("Eliminazione non consentita: solo bozze mai pubblicate e senza ordini; digita lo SKU per confermare. Altrimenti archivia.")}`);
  }
  const media = await db.q<{ id: string }>("SELECT id FROM media WHERE product_id = ?", [id]);
  await tx(async (t) => {
    await t.exec("DELETE FROM stock_audit WHERE product_id = ?", [id]);
    await t.exec("DELETE FROM products WHERE id = ?", [id]);
    await audit(user.id, "product.delete", "product", id, p.sku, t);
  });
  await Promise.all(media.map((m) => removeMedia(m.id)));
  revalidatePath("/", "layout");
  redirect("/admin?deleted=1");
}

/* ---------------- photos ---------------- */
/** Fallback path (no direct upload): the browser posts the files to the server. */
export async function uploadMediaAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  if (!(await ensureProduct(id))) redirect("/admin");
  const files = f.getAll("photos").filter((x): x is File => x instanceof File && x.size > 0).slice(0, MAX_PHOTOS);
  const errors: string[] = [];
  let ok = 0;
  for (const file of files) {
    const r = await storeUpload(id, file);
    if (r.ok) ok++;
    else errors.push(r.error);
  }
  if (ok) await audit(user.id, "media.upload", "product", id, `${ok} foto`);
  revalidatePath("/", "layout");
  const q = errors.length ? `?error=${encodeURIComponent(errors.join(" "))}` : "?saved=1";
  redirect(`/admin/products/${id}${q}`);
}

export type PrepareResult =
  | { ok: true; uploads: (SignedUpload & { id: string })[] }
  | { ok: false; error: string };

/** Step 1 of direct upload: hand the browser signed, single-use upload URLs for the private bucket. */
export async function prepareUploadsAction(productId: number, count: number): Promise<PrepareResult> {
  await requireAdmin();
  if (storageMode() !== "supabase") return { ok: false, error: "Caricamento diretto non disponibile." };
  if (!(await ensureProduct(productId))) return { ok: false, error: "Prodotto non trovato." };
  const n = Math.min(Math.max(Math.floor(count), 0), MAX_PHOTOS);
  const left = await photoSlotsLeft(productId);
  if (n === 0 || n > left) return { ok: false, error: `Puoi aggiungere ancora ${left} foto.` };
  const uploads: (SignedUpload & { id: string })[] = [];
  for (let i = 0; i < n; i++) {
    const id = newMediaId();
    uploads.push({ ...(await createSignedUpload(originalKey(id))), id });
  }
  return { ok: true, uploads };
}

/** Step 2: verify, strip metadata and publish derivatives for files the browser already uploaded. */
export async function finalizeUploadsAction(productId: number, ids: string[]): Promise<{ ok: number; errors: string[] }> {
  const user = await requireAdmin();
  const errors: string[] = [];
  let ok = 0;
  if (!(await ensureProduct(productId))) return { ok, errors: ["Prodotto non trovato."] };
  for (const id of ids.slice(0, MAX_PHOTOS)) {
    const r = await finalizeDirectUpload(productId, String(id));
    if (r.ok) ok++;
    else errors.push(r.error);
  }
  if (ok) await audit(user.id, "media.upload", "product", productId, `${ok} foto`);
  revalidatePath("/", "layout");
  return { ok, errors };
}

export async function moveMediaAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const mediaId = str(f, "media");
  const dir = str(f, "dir") === "up" ? -1 : 1;
  const rows = await db.q<{ id: string }>("SELECT id FROM media WHERE product_id = ? ORDER BY position", [id]);
  const i = rows.findIndex((r) => r.id === mediaId);
  const j = i + dir;
  if (i >= 0 && j >= 0 && j < rows.length) {
    [rows[i], rows[j]] = [rows[j], rows[i]];
    await tx(async (t) => {
      for (const [k, r] of rows.entries()) await t.exec("UPDATE media SET position = ? WHERE id = ?", [k + 1, r.id]);
    });
    await audit(user.id, "media.reorder", "product", id);
  }
  revalidatePath("/", "layout");
  redirect(`/admin/products/${id}`);
}

export async function deleteMediaAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const mediaId = str(f, "media");
  const n = await db.exec("DELETE FROM media WHERE id = ? AND product_id = ?", [mediaId, id]);
  if (n > 0) {
    await removeMedia(mediaId);
    await audit(user.id, "media.delete", "product", id);
  }
  revalidatePath("/", "layout");
  redirect(`/admin/products/${id}`);
}

/* ---------------- stock & policy ---------------- */
export async function adjustStockAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const delta = Number(f.get("delta"));
  const reason = str(f, "reason").slice(0, 200);
  const err = (m: string) => redirect(`/admin/products/${id}?error=${encodeURIComponent(m)}`);
  if (!(await ensureProduct(id))) redirect("/admin");
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 10000) err("Variazione scorta non valida.");
  if (!reason) err("Indica un motivo per la variazione di scorta.");
  const ok = await tx(async (t) => {
    const cur = await t.one<{ stock_on_hand: number; stock_reserved: number }>(
      "SELECT stock_on_hand, stock_reserved FROM products WHERE id = ? FOR UPDATE",
      [id],
    );
    if (!cur) return false;
    const next = cur.stock_on_hand + delta;
    if (next < cur.stock_reserved) return false;
    await t.exec("UPDATE products SET stock_on_hand = ?, updated_at = ? WHERE id = ?", [next, Date.now(), id]);
    await t.exec("INSERT INTO stock_audit (product_id, user_id, delta, new_on_hand, reason, at) VALUES (?,?,?,?,?,?)", [id, user.id, delta, next, reason, Date.now()]);
    return true;
  });
  if (!ok) err("La scorta non può scendere sotto la quantità riservata.");
  revalidatePath("/", "layout");
  redirect(`/admin/products/${id}?saved=1`);
}

export async function toggleDestinationAction(f: FormData) {
  const user = await requireAdmin();
  const country = str(f, "country");
  const approve = str(f, "approve") === "1";
  if (approve && str(f, "confirm") !== "APPROVO") {
    redirect(`/admin/destinations?error=${encodeURIComponent("Per approvare digita APPROVO.")}`);
  }
  if (approve) {
    const d = await db.one<{ shipping_minor: number | null }>("SELECT shipping_minor FROM destinations WHERE country = ?", [country]);
    if (d?.shipping_minor == null) redirect(`/admin/destinations?error=${encodeURIComponent("Imposta prima il prezzo di spedizione (PENDING_OWNER).")}`);
  }
  await db.exec("UPDATE destinations SET approved = ?, updated_at = ? WHERE country = ?", [approve ? 1 : 0, Date.now(), country]);
  await audit(user.id, approve ? "destination.approve" : "destination.revoke", "destination", country);
  redirect("/admin/destinations?saved=1");
}

export const _unused = randomBytes;
