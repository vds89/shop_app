import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { AdminShell, Notice } from "@/components/admin/AdminShell";
import { toggleDestinationAction } from "../actions";

export default async function Destinations({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const rows = db().prepare("SELECT country, name, approved, note FROM destinations ORDER BY name").all() as { country: string; name: string; approved: number; note: string }[];
  return (
    <AdminShell user={user}>
      <h1 className="display text-4xl">Destinazioni approvate</h1>
      <p className="mt-2 max-w-prose text-muted">Nessuna destinazione è attiva di default. Approva un paese solo dopo la verifica di IVA, spedizione, resi e conformità con il consulente (PENDING_ADVISER). In questa fase l’approvazione è solo registrata: non abilita acquisti.</p>
      <div className="mt-4"><Notice saved={sp.saved} error={sp.error} /></div>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {rows.map((r) => (
          <li key={r.country} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{r.name} ({r.country})</p>
              <p className="text-sm text-muted">{r.approved ? "Approvata" : `Non approvata · ${r.note}`}</p>
            </div>
            <form action={toggleDestinationAction} className="flex flex-wrap items-center gap-2">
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
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}
