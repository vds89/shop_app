import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/i18n";
import { AdminShell } from "@/components/admin/AdminShell";
import { FISC, FUL, PAY } from "@/lib/order-labels";
import { reconcileAction } from "../order-actions";

export default async function Orders({ searchParams }: { searchParams: Promise<{ f?: string; reconciled?: string }> }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const filter = ["todo", "review", "pending"].includes(sp.f ?? "") ? sp.f : "";
  const where = filter === "todo" ? "payment_status IN ('paid','partially_refunded') AND fulfilment_status = 'unfulfilled'" : filter === "review" ? "fulfilment_status = 'blocked' OR needs_reconcile = 1" : filter === "pending" ? "payment_status = 'pending'" : "TRUE";
  const orders = await db.q<Record<string, string | number>>(
    `SELECT id, public_ref, created_at, total_minor, ship_country, payment_status, fulfilment_status, fiscal_status, review_reason, needs_reconcile, provider FROM orders WHERE ${where} ORDER BY id DESC LIMIT 100`,
  );
  return (
    <AdminShell user={user}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="display text-4xl">Ordini e spedizioni</h1>
        <form action={reconcileAction}><button className="btn btn-wheat btn-sm">Riconcilia pagamenti in sospeso</button></form>
      </div>
      {sp.reconciled ? <p role="status" className="mt-4 rounded-xl bg-[#dff0ec] p-3 font-medium text-[#00574e]">{sp.reconciled}</p> : null}
      <nav aria-label="Filtri" className="mt-4 flex flex-wrap gap-2">
        {[["", "Tutti"], ["todo", "Da spedire"], ["review", "Da verificare"], ["pending", "In attesa di pagamento"]].map(([v, l]) => (
          <Link key={v} href={v ? `/admin/orders?f=${v}` : "/admin/orders"} aria-current={filter === v ? "true" : undefined} className={`btn btn-ghost btn-sm ${filter === v ? "!bg-papaya" : ""}`}>{l}</Link>
        ))}
      </nav>
      {orders.length === 0 ? (
        <p className="mt-6 rounded-xl bg-papaya p-8 text-center">Nessun ordine.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[760px] text-left text-sm">
            <caption className="sr-only">Ordini</caption>
            <thead className="border-b border-line bg-papaya text-xs uppercase tracking-wider">
              <tr>{["Ordine", "Data", "Totale", "Paese", "Pagamento", "Evasione", "Fiscale"].map((h) => <th key={h} scope="col" className="p-3">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {orders.map((o) => (
                <tr key={o.id}>
                  <th scope="row" className="p-3 font-medium"><Link href={`/admin/orders/${o.id}`}>{o.public_ref}</Link>{o.provider === "fake" ? <span className="badge ml-2 bg-wheat text-[#6b4300]">prova</span> : null}</th>
                  <td className="p-3">{new Date(Number(o.created_at)).toLocaleString("it-IT")}</td>
                  <td className="p-3">{formatPrice(Number(o.total_minor), "it")}</td>
                  <td className="p-3">{o.ship_country}</td>
                  <td className="p-3">{PAY[o.payment_status]}</td>
                  <td className="p-3">{FUL[o.fulfilment_status]}{o.review_reason || o.needs_reconcile ? <span className="badge ml-2 bg-[#fadde2] text-[#8f1f37]">verifica</span> : null}</td>
                  <td className="p-3">{FISC[o.fiscal_status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-sm text-muted">Pagamento, evasione, scorta e fiscale sono stati separati: un ordine pagato non è automaticamente spedibile né fatturato.</p>
    </AdminShell>
  );
}
