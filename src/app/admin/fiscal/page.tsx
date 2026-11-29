import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/i18n";
import { FISC } from "@/lib/order-labels";
import { AdminShell } from "@/components/admin/AdminShell";

export default async function Fiscal({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const rows = await db.q<Record<string, string | number>>(
    `SELECT id, public_ref, paid_at, total_minor, refunded_minor, ship_country, fiscal_status, fiscal_ref, fiscal_note, payment_status
     FROM orders WHERE payment_status IN ('paid','partially_refunded','refunded') ${sp.all ? "" : "AND fiscal_status = 'to_review'"} ORDER BY id DESC LIMIT 200`,
  );
  return (
    <AdminShell user={user}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="display text-4xl">Coda fiscale</h1>
        <form action="/admin/fiscal/export" method="get"><button className="btn btn-wheat btn-sm">Esporta CSV per il commercialista</button></form>
      </div>
      <p className="mt-3 max-w-prose text-muted">Tre documenti distinti: l&apos;ordine interno, la ricevuta di pagamento del provider e l&apos;eventuale documento fiscale. Né la ricevuta del provider né una pagina del negozio sono una fattura elettronica: il negozio non invia nulla allo SdI. Regime, IVA e obbligo di fattura vanno stabiliti con il commercialista (PENDING_ADVISER); l&apos;export contiene i campi minimi per lavorare sul portale Fatture e Corrispettivi dove applicabile.</p>
      <p className="mt-3 text-sm"><Link href={sp.all ? "/admin/fiscal" : "/admin/fiscal?all=1"}>{sp.all ? "Mostra solo da valutare" : "Mostra tutti gli ordini pagati"}</Link></p>
      {rows.length === 0 ? <p className="mt-6 rounded-xl bg-papaya p-8 text-center">Niente da valutare.</p> : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[720px] text-left text-sm">
            <caption className="sr-only">Ordini da valutare ai fini fiscali</caption>
            <thead className="border-b border-line bg-papaya text-xs uppercase tracking-wider"><tr>{["Ordine", "Pagato il", "Totale", "Rimborsato", "Paese", "Stato fiscale", "Riferimento"].map((h) => <th key={h} scope="col" className="p-3">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="p-3 font-medium"><Link href={`/admin/orders/${r.id}`}>{r.public_ref}</Link></th>
                  <td className="p-3">{r.paid_at ? new Date(Number(r.paid_at)).toLocaleDateString("it-IT") : "—"}</td>
                  <td className="p-3">{formatPrice(Number(r.total_minor), "it")}</td>
                  <td className="p-3">{Number(r.refunded_minor) ? formatPrice(Number(r.refunded_minor), "it") : "—"}</td>
                  <td className="p-3">{r.ship_country}</td>
                  <td className="p-3">{FISC[r.fiscal_status]}</td>
                  <td className="p-3">{r.fiscal_ref || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminShell>
  );
}
