import Link from "next/link";
import { logoutAction } from "@/app/admin/actions";
import type { AdminUser } from "@/lib/auth";

const links = [
  ["/admin", "Prodotti"],
  ["/admin/orders", "Ordini"],
  ["/admin/withdrawals", "Recessi"],
  ["/admin/fiscal", "Fiscale"],
  ["/admin/channels", "Canali"],
  ["/admin/destinations", "Destinazioni"],
] as const;

export function AdminShell({ user, children }: { user: AdminUser; children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="wrap flex flex-wrap items-center justify-between gap-3 py-3">
          <Link href="/admin" className="font-serif text-xl font-semibold no-underline">Casa Bottega · Admin</Link>
          <nav aria-label="Amministrazione" className="flex flex-wrap items-center gap-1">
            {links.map(([href, label]) => (
              <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium uppercase tracking-[0.12em] no-underline hover:text-accent">
                {label}
              </Link>
            ))}
            <Link href="/it" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium uppercase tracking-[0.12em] no-underline hover:text-accent">
              Vedi negozio
            </Link>
            <form action={logoutAction}>
              <button className="btn btn-ghost btn-sm" title={user.email}>Esci</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="wrap py-8">{children}</main>
    </>
  );
}

export function Notice({ saved, error }: { saved?: string; error?: string }) {
  return (
    <>
      {saved ? <p role="status" className="mb-4 rounded-xl bg-[#dff0ec] p-3 font-medium text-[#00574e]">Salvato.</p> : null}
      {error ? <p role="alert" className="mb-4 rounded-xl bg-[#fadde2] p-3 font-medium text-[#8f1f37]">{error}</p> : null}
    </>
  );
}
