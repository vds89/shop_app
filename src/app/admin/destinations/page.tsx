import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/i18n";
import { AdminShell, Notice } from "@/components/admin/AdminShell";
import { saveDestinationAction } from "../order-actions";
import { toggleDestinationAction } from "../actions";

export default async function Destinations({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const rows = await db.q<{ country: string; name: string; approved: number; note: string; shipping_minor: number | null; delivery_days: string }>(
    "SELECT country, name, approved, note, shipping_minor, delivery_days FROM destinations ORDER BY name",
  );
  return (
    <AdminShell user={user}>
      <h1 className="display text-4xl">Destinazioni e spedizione</h1>
      <p className="mt-2 max-w-prose text-muted">Nessuna destinazione è attiva di default. Un paese diventa acquistabile solo con un prezzo di spedizione e dopo l&apos;approvazione esplicita, dopo la verifica di IVA, spedizione, resi e conformità con il consulente (PENDING_ADVISER). I prezzi di spedizione sono forfettari per paese (PENDING_OWNER: tariffe del corriere).</p>
      <div className="mt-4"><Notice saved={sp.saved} error={sp.error} /></div>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {rows.map((r) => (
          <li key={r.country} className="grid gap-4 p-4 lg:grid-cols-2">
            <div>
              <p className="font-medium">{r.name} ({r.country}) {r.approved ? <span className="badge ml-2 bg-[#dff0ec] text-[#00574e]">Acquistabile</span> : null}</p>
              <p className="text-sm text-muted">{r.approved ? "Approvata" : `Non approvata · ${r.note}`} · Spedizione: {r.shipping_minor == null ? "da impostare" : formatPrice(r.shipping_minor, "it")}</p>
              <form action={toggleDestinationAction} className="mt-3 flex flex-wrap items-center gap-2">
                <input type="hidden" name="country" value={r.country} />
                {r.approved ? (
                  <>
                    <input type="hidden" name="approve" value="0" />
                    <button className="btn btn-ghost btn-sm">Revoca</button>
                  </>
                ) : (
                  <>
                    <input type="hidden" name="approve" value="1" />
                    <label htmlFor={`c-${r.country}`} className="sr-only">Digita APPROVO per confermare {r.name}</label>
                    <input id={`c-${r.country}`} name="confirm" placeholder="Digita APPROVO" className="field w-44" autoComplete="off" />
                    <button className="btn btn-sm">Approva</button>
                  </>
                )}
              </form>
            </div>
            <form action={saveDestinationAction} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <input type="hidden" name="country" value={r.country} />
              <label className="text-sm font-medium">Spedizione (€)<input name="shipping" className="field" inputMode="decimal" defaultValue={r.shipping_minor == null ? "" : (r.shipping_minor / 100).toFixed(2).replace(".", ",")} required /></label>
              <label className="text-sm font-medium">Consegna stimata<input name="days" className="field" defaultValue={r.delivery_days} placeholder="es. 3–5 giorni lavorativi" /></label>
              <button className="btn btn-ghost btn-sm">Salva</button>
            </form>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}
