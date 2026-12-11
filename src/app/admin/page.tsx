import Link from "next/link";
import { adminProducts, type Product } from "@/data/products";
import { requireAdmin } from "@/lib/auth";
import { AdminShell, Notice } from "@/components/admin/AdminShell";
import { sellerMissing } from "@/lib/seller";
import { formatPrice } from "@/lib/i18n";
import { normalize } from "@/data/products";

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Bozza", cls: "bg-wheat text-[#6b4300]" },
  published: { label: "Pubblicato", cls: "bg-[#dff0ec] text-[#00574e]" },
  archived: { label: "Archiviato", cls: "bg-[#e9e4ea] text-[#4a3a47]" },
};

function stockCue(p: Product) {
  if (p.availability === "made_to_order") return "Su ordinazione";
  const free = p.stockOnHand - p.stockReserved;
  if (free <= 0) return "Esaurito";
  if (free <= p.lowStockThreshold) return `Scorta bassa (${free})`;
  return String(free);
}

export default async function AdminHome({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; deleted?: string }>;
}) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const q = normalize((sp.q ?? "").slice(0, 80));
  const status = ["draft", "published", "archived"].includes(sp.status ?? "") ? sp.status : "";
  const list = (await adminProducts()).filter((p) => {
    if (status && p.status !== status) return false;
    if (!q) return true;
    const hay = normalize([p.sku, p.slug, p.copy.it?.name ?? "", p.copy.en?.name ?? ""].join(" "));
    return hay.includes(q);
  });
  return (
    <AdminShell user={user}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="display text-4xl">Prodotti</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/products/new" className="btn">Nuovo prodotto</Link>
        </div>
      </div>
      {sellerMissing().length > 0 ? (
        <p role="note" className="mt-4 rounded-xl border-2 border-[#8f1f37] bg-[#fadde2] p-4 text-sm font-medium text-[#8f1f37]">
          Dati del venditore incompleti: nelle pagine legali, nel footer e nei contatti mancano {sellerMissing().join(", ")}. Impostali nelle variabili d&apos;ambiente di Vercel (SELLER_*): i pagamenti non sono bloccati, ma le pagine legali restano incomplete.
        </p>
      ) : null}
      {sp.deleted ? <Notice saved="1" /> : null}
      <form method="get" role="search" className="mt-6 grid gap-3 rounded-xl bg-papaya p-4 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="q" className="mb-1 block text-sm font-medium">Cerca per nome o SKU</label>
          <input id="q" name="q" defaultValue={sp.q ?? ""} className="field" maxLength={80} />
        </div>
        <div>
          <label htmlFor="status" className="mb-1 block text-sm font-medium">Stato</label>
          <select id="status" name="status" defaultValue={status} className="field">
            <option value="">Tutti</option>
            <option value="draft">Bozza</option>
            <option value="published">Pubblicato</option>
            <option value="archived">Archiviato</option>
          </select>
        </div>
        <button className="btn">Filtra</button>
      </form>

      {list.length === 0 ? (
        <p className="mt-8 rounded-xl bg-papaya p-8 text-center">Nessun prodotto trovato.</p>
      ) : (
        <form action="/admin/export" method="get" className="mt-6">
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">Elenco prodotti</caption>
              <thead className="border-b border-line bg-papaya text-xs uppercase tracking-wider">
                <tr>
                  <th scope="col" className="p-3"><span className="sr-only">Seleziona</span></th>
                  <th scope="col" className="p-3">Prodotto</th>
                  <th scope="col" className="p-3">Stato</th>
                  <th scope="col" className="p-3">Prezzo</th>
                  <th scope="col" className="p-3">Scorta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3">
                      <input type="checkbox" name="ids" value={p.id} aria-label={`Seleziona ${p.sku}`} className="h-5 w-5" />
                    </td>
                    <td className="p-3">
                      <Link href={`/admin/products/${p.id}`} className="font-medium">{p.copy.it?.name ?? p.sku}</Link>
                      <div className="text-xs text-muted">{p.sku}</div>
                    </td>
                    <td className="p-3"><span className={`badge ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span></td>
                    <td className="p-3">{formatPrice(p.priceMinor, "it")}</td>
                    <td className="p-3">{stockCue(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ExportButton />
        </form>
      )}
    </AdminShell>
  );
}

function ExportButton() {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button
        className="btn btn-wheat"
        formAction="/admin/export"
        name="dummy"
        value="1"
      >
        Scarica pacchetto inserzioni (ZIP)
      </button>
      <p className="text-sm text-muted">Seleziona fino a 20 prodotti. Non viene pubblicato nulla su canali esterni.</p>
    </div>
  );
}
