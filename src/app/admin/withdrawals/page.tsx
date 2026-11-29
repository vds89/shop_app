import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { AdminShell, Notice } from "@/components/admin/AdminShell";
import { withdrawalAction } from "../order-actions";

export default async function Withdrawals({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const rows = await db.q<Record<string, string | number | null>>(
    `SELECT w.*, o.public_ref, o.delivered_at, o.shipped_at, o.paid_at FROM withdrawals w JOIN orders o ON o.id = w.order_id ORDER BY w.id DESC LIMIT 100`,
  );
  return (
    <AdminShell user={user}>
      <h1 className="display text-4xl">Recessi</h1>
      <p className="mt-2 max-w-prose text-muted">Ogni dichiarazione riceve subito una conferma con data e ora per email. Il termine (di norma 14 giorni dal ricevimento della merce) va verificato con il consulente (PENDING_ADVISER) e prescinde dalla logistica del reso: per questo è mostrata la data di consegna.</p>
      <div className="mt-4"><Notice saved={sp.saved} /></div>
      {rows.length === 0 ? <p className="rounded-xl bg-papaya p-8 text-center">Nessuna richiesta di recesso.</p> : (
        <ul className="space-y-4">
          {rows.map((w) => (
            <li key={w.id} className="rounded-xl border border-line bg-surface p-5">
              <p className="font-medium"><Link href={`/admin/orders/${w.order_id}`}>Ordine {w.public_ref}</Link> · ricevuto il {new Date(Number(w.created_at)).toLocaleString("it-IT")}</p>
              <p className="text-sm text-muted">Consegna: {w.delivered_at ? new Date(Number(w.delivered_at)).toLocaleDateString("it-IT") : "non registrata"} · Messaggio: {w.message || "—"}</p>
              <form action={withdrawalAction} className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
                <input type="hidden" name="id" value={w.id as number} />
                <label className="text-sm font-medium">Stato
                  <select name="status" defaultValue={String(w.status)} className="field">
                    <option value="received">Ricevuto</option><option value="accepted">Accettato</option><option value="rejected">Respinto</option><option value="completed">Concluso (rimborso fatto)</option>
                  </select>
                </label>
                <label className="text-sm font-medium">Nota interna<input name="note" defaultValue={String(w.staff_note)} className="field" /></label>
                <button className="btn btn-ghost btn-sm">Salva</button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
