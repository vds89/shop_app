"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  clearFailures, endSession, hashPassword, matchTotp, passwordProblem, pendingMfaUser, recordFailure,
  requireAdmin, startSession, tooManyFailures, upgradeSessionToMfa, userByInvite, verifyPassword,
} from "@/lib/auth";
import { audit, db, tx } from "@/lib/db";
import { MAX_PHOTOS, removeMediaFile, storeUpload } from "@/lib/media";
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
  if (tooManyFailures(key)) return { message: "Troppi tentativi. Riprova tra 15 minuti." };
  const user = db().prepare("SELECT * FROM users WHERE email = ?").get(email) as
    | { id: number; pass_hash: string | null; totp_enabled: number }
    | undefined;
  const ok = verifyPassword(password, user?.pass_hash ?? null);
  if (!user || !ok || !user.totp_enabled) {
    recordFailure(key);
    return { message: "Credenziali non valide." };
  }
  clearFailures(key);
  await startSession(user.id, false);
  redirect("/admin/login/mfa");
}

export async function mfaAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await pendingMfaUser();
  if (!user) redirect("/admin/login");
  const key = await clientKey("mfa", user.email);
  if (tooManyFailures(key)) return { message: "Troppi tentativi. Riprova tra 15 minuti." };
  const row = db().prepare("SELECT totp_secret, totp_last_step FROM users WHERE id = ?").get(user.id) as
    | { totp_secret: string; totp_last_step: number }
    | undefined;
  const step = row ? matchTotp(row.totp_secret, str(f, "code").replace(/\s/g, ""), row.totp_last_step) : null;
  if (step === null) {
    recordFailure(key);
    return { message: "Codice non valido." };
  }
  db().prepare("UPDATE users SET totp_last_step = ? WHERE id = ?").run(step, user.id);
  clearFailures(key);
  await upgradeSessionToMfa(user.id);
  audit(user.id, "login", "user", user.id);
  redirect("/admin");
}

export async function logoutAction() {
  await endSession();
  redirect("/admin/login");
}

export async function acceptInviteAction(_: FormState, f: FormData): Promise<FormState> {
  const token = str(f, "token");
  const key = await clientKey("invite", token.slice(0, 8));
  if (tooManyFailures(key)) return { message: "Troppi tentativi." };
  const user = userByInvite(token);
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
    recordFailure(key);
    return { errors: { code: "Codice non valido: controlla l'app di autenticazione." }, values: { name } };
  }
  db()
    .prepare(
      `UPDATE users SET name = ?, pass_hash = ?, totp_enabled = 1, totp_last_step = ?, invite_hash = NULL, invite_expires = NULL WHERE id = ?`,
    )
    .run(name, hashPassword(password), step, user.id);
  audit(user.id, "invite.accept", "user", user.id);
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

  const dup = db().prepare("SELECT id FROM products WHERE sku = ? AND id IS NOT ?").get(sku, id) as { id: number } | undefined;
  if (dup) return { errors: { sku: "Questo SKU esiste già." }, values, message: "Controlla i campi evidenziati." };

  const now = Date.now();
  const oneOff = f.get("one_off") ? 1 : 0;
  const pers = f.get("personalization") ? 1 : 0;
  const featured = f.get("featured") ? 1 : 0;
  let savedId: number;
  try {
    savedId = tx(() => {
      const d = db();
      let pid: number;
      if (id) {
        const exists = d.prepare("SELECT id FROM products WHERE id = ?").get(id);
        if (!exists) throw new Error("not-found");
        d.prepare(
          `UPDATE products SET sku=?, category=?, price_minor=?, availability=?, one_off=?, lead_time_days=?,
            personalization=?, dimensions=?, weight_g=?, featured=?, tone=?, low_stock_threshold=?, channel=?, updated_at=? WHERE id=?`,
        ).run(sku, category, price!, availability, oneOff, lead, pers, str(f, "dimensions").slice(0, 100), weight, featured, tone, low, channel, now, id);
        pid = id;
      } else {
        let slug = slugify(copy.it.name) || slugify(sku);
        let n = 1;
        while (d.prepare("SELECT 1 FROM products WHERE slug = ?").get(slug)) slug = `${slugify(copy.it.name) || "prodotto"}-${++n}`;
        const stock = Number(str(f, "initial_stock") || 0);
        const r = d
          .prepare(
            `INSERT INTO products (slug, sku, category, price_minor, availability, one_off, lead_time_days, personalization,
              dimensions, weight_g, featured, tone, low_stock_threshold, channel, status, stock_on_hand, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'draft', ?, ?, ?)`,
          )
          .run(slug, sku, category, price!, availability, oneOff, lead, pers, str(f, "dimensions").slice(0, 100), weight, featured, tone, low, channel, Number.isInteger(stock) && stock >= 0 ? stock : 0, now, now);
        pid = Number(r.lastInsertRowid);
      }
      d.prepare("DELETE FROM product_copy WHERE product_id = ?").run(pid);
      const ins = d.prepare(
        "INSERT INTO product_copy (product_id, locale, name, short, description, materials, care, warnings) VALUES (?,?,?,?,?,?,?,?)",
      );
      for (const [l, c] of Object.entries(copy)) ins.run(pid, l, c.name, c.short, c.description, c.materials, c.care, c.warnings);
      audit(user.id, id ? "product.update" : "product.create", "product", pid, sku);
      return pid;
    });
  } catch {
    return { message: "Salvataggio non riuscito.", values };
  }
  revalidatePath("/admin");
  redirect(`/admin/products/${savedId}?saved=1`);
}

function ensureProduct(id: number) {
  return db().prepare("SELECT * FROM products WHERE id = ?").get(id) as
    | { id: number; status: string; ever_published: number; price_minor: number; sku: string; slug: string }
    | undefined;
}

export async function setStatusAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const to = str(f, "to");
  const p = ensureProduct(id);
  if (!p || !["publish", "unpublish", "archive", "restore"].includes(to)) redirect("/admin");
  if (to === "publish") {
    const it = db().prepare("SELECT name, description FROM product_copy WHERE product_id = ? AND locale = 'it'").get(id) as
      | { name: string; description: string }
      | undefined;
    const media = db().prepare("SELECT COUNT(*) AS n FROM media WHERE product_id = ?").get(id) as { n: number };
    const problems: string[] = [];
    if (!it?.name) problems.push("nome italiano");
    if (!it?.description) problems.push("descrizione italiana");
    if (p.price_minor <= 0) problems.push("prezzo");
    if (media.n === 0 && !p.ever_published) problems.push("almeno una foto");
    if (problems.length) redirect(`/admin/products/${id}?error=${encodeURIComponent("Per pubblicare mancano: " + problems.join(", "))}`);
  }
  const next = to === "publish" ? "published" : to === "archive" ? "archived" : "draft";
  db()
    .prepare("UPDATE products SET status = ?, ever_published = CASE WHEN ? = 'published' THEN 1 ELSE ever_published END, updated_at = ? WHERE id = ?")
    .run(next, next, Date.now(), id);
  audit(user.id, `product.${to}`, "product", id, p.sku);
  revalidatePath("/", "layout");
  redirect(`/admin/products/${id}?saved=1`);
}

export async function duplicateAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const p = db().prepare("SELECT * FROM products WHERE id = ?").get(id) as Record<string, string | number> | undefined;
  if (!p) redirect("/admin");
  const newId = tx(() => {
    const d = db();
    let sku = `${p.sku}-COPIA`;
    let slug = `${p.slug}-copia`;
    let n = 1;
    while (d.prepare("SELECT 1 FROM products WHERE sku = ? OR slug = ?").get(sku, slug)) {
      n++;
      sku = `${p.sku}-COPIA${n}`;
      slug = `${p.slug}-copia${n}`;
    }
    const now = Date.now();
    const r = d
      .prepare(
        `INSERT INTO products (slug, sku, category, price_minor, availability, one_off, lead_time_days, personalization,
          dimensions, weight_g, featured, tone, placeholder_count, low_stock_threshold, channel, status, stock_on_hand, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,0,?,1,?,?, 'draft', 0, ?, ?)`,
      )
      .run(slug, sku, p.category, p.price_minor, p.availability, p.one_off, p.lead_time_days, p.personalization, p.dimensions, p.weight_g, p.tone, p.low_stock_threshold, p.channel, now, now);
    const nid = Number(r.lastInsertRowid);
    d.prepare(
      `INSERT INTO product_copy (product_id, locale, name, short, description, materials, care, warnings)
       SELECT ?, locale, name || CASE WHEN locale = 'it' THEN ' (copia)' ELSE ' (copy)' END, short, description, materials, care, warnings
       FROM product_copy WHERE product_id = ?`,
    ).run(nid, id);
    audit(user.id, "product.duplicate", "product", nid, `da ${p.sku}`);
    return nid;
  });
  redirect(`/admin/products/${newId}?saved=1`);
}

export async function deleteDraftAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const p = ensureProduct(id);
  if (!p) redirect("/admin");
  const refs = db().prepare("SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?").get(id) as { n: number };
  if (p.status !== "draft" || p.ever_published || refs.n > 0 || str(f, "confirm") !== p.sku) {
    redirect(`/admin/products/${id}?error=${encodeURIComponent("Eliminazione non consentita: solo bozze mai pubblicate e senza ordini; digita lo SKU per confermare. Altrimenti archivia.")}`);
  }
  const media = db().prepare("SELECT id FROM media WHERE product_id = ?").all(id) as { id: string }[];
  tx(() => {
    db().prepare("DELETE FROM stock_audit WHERE product_id = ?").run(id);
    db().prepare("DELETE FROM products WHERE id = ?").run(id);
    audit(user.id, "product.delete", "product", id, p.sku);
  });
  media.forEach((m) => removeMediaFile(m.id));
  revalidatePath("/admin");
  redirect("/admin?deleted=1");
}

/* ---------------- photos ---------------- */
export async function uploadMediaAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  if (!ensureProduct(id)) redirect("/admin");
  const files = f.getAll("photos").filter((x): x is File => x instanceof File && x.size > 0).slice(0, MAX_PHOTOS);
  const errors: string[] = [];
  let ok = 0;
  for (const file of files) {
    const r = await storeUpload(id, file);
    if (r.ok) ok++;
    else errors.push(r.error);
  }
  if (ok) audit(user.id, "media.upload", "product", id, `${ok} foto`);
  revalidatePath("/", "layout");
  const q = errors.length ? `?error=${encodeURIComponent(errors.join(" "))}` : "?saved=1";
  redirect(`/admin/products/${id}${q}`);
}

export async function moveMediaAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const mediaId = str(f, "media");
  const dir = str(f, "dir") === "up" ? -1 : 1;
  const rows = db().prepare("SELECT id FROM media WHERE product_id = ? ORDER BY position").all(id) as { id: string }[];
  const i = rows.findIndex((r) => r.id === mediaId);
  const j = i + dir;
  if (i >= 0 && j >= 0 && j < rows.length) {
    [rows[i], rows[j]] = [rows[j], rows[i]];
    tx(() => rows.forEach((r, k) => db().prepare("UPDATE media SET position = ? WHERE id = ?").run(k + 1, r.id)));
    audit(user.id, "media.reorder", "product", id);
  }
  revalidatePath("/", "layout");
  redirect(`/admin/products/${id}`);
}

export async function deleteMediaAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const mediaId = str(f, "media");
  const row = db().prepare("SELECT id FROM media WHERE id = ? AND product_id = ?").get(mediaId, id);
  if (row) {
    db().prepare("DELETE FROM media WHERE id = ?").run(mediaId);
    removeMediaFile(mediaId);
    audit(user.id, "media.delete", "product", id);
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
  if (!ensureProduct(id)) redirect("/admin");
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 10000) err("Variazione scorta non valida.");
  if (!reason) err("Indica un motivo per la variazione di scorta.");
  const ok = tx(() => {
    const cur = db().prepare("SELECT stock_on_hand, stock_reserved FROM products WHERE id = ?").get(id) as { stock_on_hand: number; stock_reserved: number };
    const next = cur.stock_on_hand + delta;
    if (next < cur.stock_reserved) return false;
    db().prepare("UPDATE products SET stock_on_hand = ?, updated_at = ? WHERE id = ?").run(next, Date.now(), id);
    db().prepare("INSERT INTO stock_audit (product_id, user_id, delta, new_on_hand, reason, at) VALUES (?,?,?,?,?,?)").run(id, user.id, delta, next, reason, Date.now());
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
  db().prepare("UPDATE destinations SET approved = ?, updated_at = ? WHERE country = ?").run(approve ? 1 : 0, Date.now(), country);
  audit(user.id, approve ? "destination.approve" : "destination.revoke", "destination", country);
  redirect("/admin/destinations?saved=1");
}
