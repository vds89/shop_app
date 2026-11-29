import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { AdminShell } from "@/components/admin/AdminShell";

export default async function Orders() {
  const user = await requireAdmin();
  const orders = db().prepare("SELECT id, created_at, status FROM orders ORDER BY id DESC LIMIT 50").all() as { id: number; created_at: number; status: string }[];
  return (
    <AdminShell user={user}>
      <h1 className="display text-4xl">Ordini e spedizioni</h1>
      {orders.length === 0 ? (
        <div className="mt-6 rounded-xl bg-papaya p-8">
          <p className="font-medium">Nessun ordine.</p>
          <p className="mt-2 text-muted">Il checkout reale non è attivo in questa versione: ordini, pagamenti, spedizioni e flusso fiscale arrivano nella fase «checkout» (con chiavi sandbox). Qui comparirà la coda di evasione.</p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-line rounded-xl border border-line bg-surface">
          {orders.map((o) => (
            <li key={o.id} className="p-4">#{o.id} · {new Date(o.created_at).toLocaleString("it-IT")} · {o.status}</li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
