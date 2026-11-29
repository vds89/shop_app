import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatPrice, type Locale } from "@/lib/i18n";
import { fakeOrder } from "@/lib/fake-order";
import { fakePayAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "SIMULAZIONE pagamento", robots: { index: false, follow: false } };

export default async function FakePay({ params }: { params: Promise<{ session: string }> }) {
  const { session } = await params;
  const o = await fakeOrder(session);
  if (!o) notFound();
  const done = o.payment_status !== "pending";
  const action = fakePayAction.bind(null, session);
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
          <p className="rounded-xl bg-[#fadde2] p-3 font-bold text-[#8f1f37]" role="note">
            SIMULAZIONE: pagina di pagamento finta, solo per prove. Non inserire dati reali né carte vere.
          </p>
          <h1 className="display mt-6 text-3xl">Pagamento di prova</h1>
          <p className="mt-2">Ordine <strong>{o.public_ref}</strong> · totale <strong>{formatPrice(o.total_minor, o.locale as Locale)}</strong></p>
          {done ? (
            <p className="mt-4 rounded-xl bg-papaya p-4">Questa sessione è già stata chiusa ({o.payment_status}).</p>
          ) : (
            <form action={action} className="mt-6 flex flex-col gap-3">
              <label className="text-sm font-medium">Nome (finto)<input name="name" className="field" defaultValue="Cliente Prova" /></label>
              <label className="text-sm font-medium">Indirizzo (finto)<input name="line1" className="field" defaultValue="Via Prova 1" /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-medium">Città<input name="city" className="field" defaultValue="Roma" /></label>
                <label className="text-sm font-medium">CAP<input name="postal" className="field" defaultValue="00100" /></label>
              </div>
              <p className="text-sm">Paese di consegna: <strong>{o.ship_country}</strong></p>
              <button name="scenario" value="pay" className="btn">Simula pagamento riuscito</button>
              <details className="rounded-xl border border-line p-3">
                <summary className="cursor-pointer font-medium">Altri scenari di prova</summary>
                <div className="mt-3 flex flex-col gap-2">
                  <button name="scenario" value="fail" className="btn btn-ghost btn-sm">Pagamento fallito</button>
                  <button name="scenario" value="expire" className="btn btn-ghost btn-sm">Sessione scaduta</button>
                  <button name="scenario" value="wrong_amount" className="btn btn-ghost btn-sm">Importo diverso (verifica manuale)</button>
                  <button name="scenario" value="wrong_country" className="btn btn-ghost btn-sm">Paese diverso (verifica manuale)</button>
                </div>
              </details>
            </form>
          )}
    </main>
  );
}
