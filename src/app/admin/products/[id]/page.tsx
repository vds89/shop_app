import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminProduct } from "@/data/products";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/i18n";
import { listingText } from "@/lib/listing";
import { AdminShell, Notice } from "@/components/admin/AdminShell";
import { CopyButton } from "@/components/admin/CopyButton";
import { ProductForm } from "@/components/admin/ProductForm";
import {
  adjustStockAction, deleteDraftAction, deleteMediaAction, duplicateAction, moveMediaAction,
  setStatusAction, uploadMediaAction,
} from "../../actions";

const STATUS_LABEL = { draft: "Bozza", published: "Pubblicato", archived: "Archiviato" } as const;

export default async function EditProduct({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const user = await requireAdmin();
  const { id: idRaw } = await params;
  const sp = await searchParams;
  const p = Number.isInteger(Number(idRaw)) ? adminProduct(Number(idRaw)) : null;
  if (!p) notFound();

  const it = p.copy.it;
  const en = p.copy.en;
  const initialValues: Record<string, string> = {
    id: String(p.id),
    sku: p.sku,
    price: (p.priceMinor / 100).toFixed(2).replace(".", ","),
    category: p.category,
    availability: p.availability === "sold_out" && p.stockOnHand > 0 ? "sold_out" : p.availability,
    lead_time_days: String(p.leadTimeDays),
    dimensions: p.dimensions,
    weight_g: String(p.weightG),
    low_stock_threshold: String(p.lowStockThreshold),
    channel: p.channel,
    tone: p.tone,
    ...(p.oneOff ? { one_off: "on" } : {}),
    ...(p.personalization ? { personalization: "on" } : {}),
    ...(p.featured ? { featured: "on" } : {}),
  };
  for (const [l, c] of [["it", it], ["en", en]] as const) {
    initialValues[`${l}_name`] = c?.name ?? "";
    initialValues[`${l}_short`] = c?.short ?? "";
    initialValues[`${l}_description`] = c?.description ?? "";
    initialValues[`${l}_materials`] = c?.materials ?? "";
    initialValues[`${l}_care`] = c?.care ?? "";
    initialValues[`${l}_warnings`] = c?.warnings ?? "";
  }
  // The stored availability (not the derived one) must be what gets edited.
  const rawAvail = db().prepare("SELECT availability FROM products WHERE id = ?").get(p.id) as { availability: string };
  initialValues.availability = rawAvail.availability;

  const audits = db()
    .prepare("SELECT delta, new_on_hand, reason, at FROM stock_audit WHERE product_id = ? ORDER BY id DESC LIMIT 8")
    .all(p.id) as { delta: number; new_on_hand: number; reason: string; at: number }[];
  const refs = db().prepare("SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?").get(p.id) as { n: number };
  const canDelete = p.status === "draft" && refs.n === 0 && !(db().prepare("SELECT ever_published FROM products WHERE id = ?").get(p.id) as { ever_published: number }).ever_published;
  const free = p.stockOnHand - p.stockReserved;
  const itText = listingText(p, "it");

  return (
    <AdminShell user={user}>
      <p className="mb-2 text-sm"><Link href="/admin">← Prodotti</Link></p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="display text-4xl">{it?.name ?? p.sku}</h1>
        <span className="badge bg-papaya text-ink">{STATUS_LABEL[p.status]}</span>
      </div>
      <div className="mt-4"><Notice saved={sp.saved} error={sp.error} /></div>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <ProductForm initialValues={initialValues} isNew={false} />

        <aside className="flex flex-col gap-6">
          <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="prev">
            <h2 id="prev" className="font-serif text-xl">Anteprima</h2>
            <div className="mt-3 overflow-hidden rounded-xl bg-papaya">
              <Image src={p.images[0]} alt={it?.alts[0] ?? ""} width={600} height={800} unoptimized className="aspect-[3/4] w-full object-cover" />
            </div>
            <p className="mt-3 font-medium">{it?.name}</p>
            <p>
              <span className="text-lg font-medium">{formatPrice(p.priceMinor, "it")}</span>{" "}
              <span className="text-sm text-muted">(IT) · {formatPrice(p.priceMinor, "en")} (EN)</span>
            </p>
            <p className="text-sm text-muted">{p.priceMinor} centesimi · EUR</p>
            {p.status === "published" ? (
              <Link href={`/it/product/${p.slug}`} className="btn btn-ghost btn-sm mt-3">Vedi pagina pubblica</Link>
            ) : (
              <p className="mt-3 text-sm text-muted">Non pubblico: i clienti non possono vederlo.</p>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="stato">
            <h2 id="stato" className="font-serif text-xl">Stato</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.status !== "published" ? (
                <form action={setStatusAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="publish" /><button className="btn btn-sm">Pubblica</button></form>
              ) : (
                <form action={setStatusAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="unpublish" /><button className="btn btn-wheat btn-sm">Rimetti in bozza</button></form>
              )}
              {p.status !== "archived" ? (
                <form action={setStatusAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="archive" /><button className="btn btn-ghost btn-sm">Archivia</button></form>
              ) : (
                <form action={setStatusAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value="restore" /><button className="btn btn-ghost btn-sm">Ripristina in bozza</button></form>
              )}
              <form action={duplicateAction}><input type="hidden" name="id" value={p.id} /><button className="btn btn-ghost btn-sm">Duplica</button></form>
            </div>
            <p className="mt-3 text-xs text-muted">Per pubblicare servono nome e descrizione italiani, prezzo e almeno una foto.</p>
          </section>

          <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="foto">
            <h2 id="foto" className="font-serif text-xl">Foto</h2>
            {p.mediaIds.length === 0 ? <p className="mt-2 text-sm text-muted">Nessuna foto caricata: il sito mostra un segnaposto.</p> : null}
            <ul className="mt-3 grid grid-cols-2 gap-3">
              {p.mediaIds.map((mid, i) => (
                <li key={mid} className="rounded-xl border border-line p-2">
                  <Image src={`/media/${mid}`} alt={`Foto ${i + 1}`} width={300} height={400} unoptimized className="aspect-[3/4] w-full rounded-lg object-cover" />
                  <div className="mt-2 flex flex-wrap gap-1">
                    <form action={moveMediaAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="media" value={mid} /><input type="hidden" name="dir" value="up" /><button className="btn btn-ghost btn-sm px-3" aria-label={`Sposta foto ${i + 1} prima`} disabled={i === 0}>↑</button></form>
                    <form action={moveMediaAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="media" value={mid} /><input type="hidden" name="dir" value="down" /><button className="btn btn-ghost btn-sm px-3" aria-label={`Sposta foto ${i + 1} dopo`} disabled={i === p.mediaIds.length - 1}>↓</button></form>
                    <form action={deleteMediaAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="media" value={mid} /><button className="btn btn-ghost btn-sm px-3" aria-label={`Elimina foto ${i + 1}`}>✕</button></form>
                  </div>
                </li>
              ))}
            </ul>
            <form action={uploadMediaAction} className="mt-4 flex flex-col gap-3">
              <input type="hidden" name="id" value={p.id} />
              <label htmlFor="photos" className="text-sm font-medium">Aggiungi foto (JPEG, PNG, WebP; max 8 MB; anche dalla fotocamera del telefono)</label>
              <input id="photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple className="field py-2" />
              <button className="btn btn-sm">Carica</button>
              <p className="text-xs text-muted">Le foto vengono ricodificate e i metadati (es. posizione GPS) rimossi. La prima foto è quella principale.</p>
            </form>
          </section>

          <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="scorta">
            <h2 id="scorta" className="font-serif text-xl">Scorta</h2>
            <p className="mt-2">
              In magazzino: <strong>{p.stockOnHand}</strong> · riservati: {p.stockReserved} · liberi: {free}
              {p.availability !== "made_to_order" && free <= p.lowStockThreshold ? (
                <span className="badge ml-2 bg-wheat text-[#6b4300]">{free <= 0 ? "Esaurito" : "Scorta bassa"}</span>
              ) : null}
            </p>
            <form action={adjustStockAction} className="mt-3 grid gap-3">
              <input type="hidden" name="id" value={p.id} />
              <div>
                <label htmlFor="delta" className="mb-1 block text-sm font-medium">Variazione (+/−)</label>
                <input id="delta" name="delta" inputMode="numeric" className="field" required placeholder="+3 oppure -1" />
              </div>
              <div>
                <label htmlFor="reason" className="mb-1 block text-sm font-medium">Motivo</label>
                <input id="reason" name="reason" className="field" required maxLength={200} />
              </div>
              <button className="btn btn-sm">Registra variazione</button>
            </form>
            {audits.length ? (
              <ul className="mt-4 space-y-1 text-xs text-muted">
                {audits.map((a, i) => (
                  <li key={i}>{new Date(a.at).toLocaleString("it-IT")}: {a.delta > 0 ? "+" : ""}{a.delta} → {a.new_on_hand} ({a.reason})</li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="pack">
            <h2 id="pack" className="font-serif text-xl">Pacchetto inserzione</h2>
            <p className="mt-2 text-sm text-muted">Testi e foto per copia/incolla manuale su altri canali. Nessuna pubblicazione automatica.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`/admin/export?ids=${p.id}`} className="btn btn-wheat btn-sm">Scarica ZIP</a>
              {it ? <CopyButton text={it.name} label="Copia titolo" /> : null}
              {itText ? <CopyButton text={itText} label="Copia descrizione" /> : null}
            </div>
          </section>

          <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="del">
            <h2 id="del" className="font-serif text-xl">Elimina</h2>
            {canDelete ? (
              <form action={deleteDraftAction} className="mt-3 grid gap-3">
                <input type="hidden" name="id" value={p.id} />
                <label htmlFor="confirm" className="text-sm font-medium">Digita lo SKU ({p.sku}) per confermare</label>
                <input id="confirm" name="confirm" className="field" autoComplete="off" />
                <button className="btn btn-ghost btn-sm">Elimina bozza</button>
              </form>
            ) : (
              <p className="mt-2 text-sm text-muted">Si possono eliminare solo bozze mai pubblicate e senza ordini. Per gli altri prodotti usa «Archivia».</p>
            )}
          </section>
        </aside>
      </div>
    </AdminShell>
  );
}
