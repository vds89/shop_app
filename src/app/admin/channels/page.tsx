import { requireAdmin } from "@/lib/auth";
import { AdminShell } from "@/components/admin/AdminShell";

// Qualitative notes only: fees, eligibility and rules change and must be re-verified on the official pages (owner to confirm).
const rows = [
  ["Negozio proprio", "Sì (controllo su brand e dati)", "Costi di pagamento per ordine (verificare Stripe Italia)", "Tutto gestito da te", "Pubblicazione: gestita qui", "Canale predefinito"],
  ["Etsy", "Da verificare per il tuo account/categoria/paese", "Commissioni e costi di inserzione: verificare sul sito ufficiale", "Spedizione e stock gestiti manualmente", "Solo copia/incolla manuale: nessuna pubblicazione automatica", "Primo canale di scoperta consigliato"],
  ["Instagram / Pinterest", "Traffico verso il negozio", "Nessuna commissione di vendita diretta", "Foto e testi dal pacchetto", "Manuale", "Solo promozione"],
  ["Google Merchant Center", "Opzionale, se idoneo", "Da verificare", "Feed ufficiale (fase successiva)", "Non attivo", "Non ora"],
  ["Facebook Marketplace", "Condizionale/locale: verificare account e categoria", "Da verificare", "Gestione manuale", "Non attivo", "Disabilitato per ora"],
  ["Vinted", "Non per nuovi prodotti artigianali salvo regole esplicite", "—", "—", "Disabilitato", "Disabilitato"],
];

export default async function Channels() {
  const user = await requireAdmin();
  return (
    <AdminShell user={user}>
      <h1 className="display text-4xl">Canali di vendita</h1>
      <p className="mt-2 max-w-prose text-muted">Matrice di partenza, da verificare. Non si usano mai scraping o bot di pubblicazione non ufficiali. Ogni pezzo unico va assegnato a un solo canale attivo (campo «Canale» nel prodotto).</p>
      <div className="mt-6 overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[860px] text-left text-sm">
          <caption className="sr-only">Matrice dei canali</caption>
          <thead className="border-b border-line bg-papaya text-xs uppercase tracking-wider">
            <tr>{["Canale", "Idoneità", "Costi tipici", "Gestione / spedizione / scorte", "Pubblicazione ufficiale", "Nota"].map((h) => <th key={h} scope="col" className="p-3">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r[0]}>
                <th scope="row" className="p-3 font-medium">{r[0]}</th>
                {r.slice(1).map((c, i) => <td key={i} className="p-3 align-top">{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-sm text-muted">Il tracciamento del margine per canale (ricavi − materiali − lavoro − imballaggio − spedizione − commissioni − resi) richiede i dati d’ordine e arriva con la fase «checkout».</p>
    </AdminShell>
  );
}
