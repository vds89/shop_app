import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/i18n";
import { FISC, FUL, PAY, STOCK } from "@/lib/order-labels";
import { AdminShell, Notice } from "@/components/admin/AdminShell";
import { deliveredAction, fiscalAction, refundAction, resolveReviewAction, retryEmailsAction, returnStockAction, shipAction } from "../../order-actions";

type O = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const when = (ms: number | null) => (ms ? new Date(Number(ms)).toLocaleString("it-IT") : "—");
const Confirm = ({ text }: { text: string }) => (
  <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" className="mt-1 h-5 w-5" /> <span>{text}</span></label>
);

export default async function OrderDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await requireAdmin();
  const { id: raw } = await params;
  const sp = await searchParams;
  const id = Number(raw);
  const o = Number.isInteger(id) ? await db.one<O>("SELECT * FROM orders WHERE id = ?", [id]) : undefined;
  if (!o) notFound();
  const [items, refunds, withdrawals, emails, events] = await Promise.all([
    db.q<O>("SELECT * FROM order_items WHERE order_id = ? ORDER BY id", [id]),
    db.q<O>("SELECT * FROM refunds WHERE order_id = ? ORDER BY id", [id]),
    db.q<O>("SELECT * FROM withdrawals WHERE order_id = ? ORDER BY id", [id]),
    db.q<O>("SELECT kind, status, to_email, created_at, last_error FROM outbox WHERE order_id = ? ORDER BY id", [id]),
    db.q<O>("SELECT action, detail, at FROM audit_log WHERE entity = 'order' AND entity_id = ? ORDER BY id DESC LIMIT 15", [String(id)]),
  ]);
  const addr = (() => { try { return JSON.parse(o.ship_address_json || "{}"); } catch { return {}; } })();
  const refundable = o.total_minor - o.refunded_minor;
  const paid = ["paid", "partially_refunded"].includes(o.payment_status);

  return (
    <AdminShell user={user}>
      <p className="mb-2 text-sm"><Link href="/admin/orders">← Ordini</Link></p>
      <h1 className="display text-4xl">Ordine {o.public_ref} {o.provider === "fake" ? <span className="badge ml-2 bg-wheat text-[#6b4300]">pagamento di prova</span> : null}</h1>
      <div className="mt-4"><Notice saved={sp.saved} error={sp.error} /></div>

      {o.review_reason || o.needs_reconcile ? (
        <section className="mb-6 rounded-xl border-2 border-[#8f1f37] bg-[#fadde2] p-5" aria-labelledby="rev">
          <h2 id="rev" className="font-serif text-xl text-[#8f1f37]">Da verificare: non spedire finché non è risolto</h2>
          {o.review_reason ? <p className="mt-2 font-mono text-sm">{o.review_reason}</p> : null}
          {o.needs_reconcile ? <p className="mt-2 text-sm">La creazione della sessione di pagamento ha avuto un esito incerto: usa «Riconcilia» nella lista ordini.</p> : null}
          {o.fulfilment_status === "blocked" ? (
            <form action={resolveReviewAction} className="mt-3 grid gap-2">
              <input type="hidden" name="id" value={id} />
              <label className="text-sm font-medium">Nota sulla verifica (obbligatoria)<input name="note" className="field" /></label>
              <Confirm text="Ho verificato il pagamento nel pannello del provider e autorizzo l'evasione." />
              <button className="btn btn-sm self-start">Risolvi e sblocca</button>
            </form>
          ) : null}
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="stati">
          <h2 id="stati" className="font-serif text-xl">Stati (separati)</h2>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted">Pagamento</dt><dd className="font-medium">{PAY[o.payment_status]}</dd>
            <dt className="text-muted">Evasione</dt><dd className="font-medium">{FUL[o.fulfilment_status]}</dd>
            <dt className="text-muted">Scorta</dt><dd className="font-medium">{STOCK[o.stock_state]}</dd>
            <dt className="text-muted">Fiscale</dt><dd className="font-medium">{FISC[o.fiscal_status]}</dd>
            <dt className="text-muted">Creato</dt><dd>{when(o.created_at)}</dd>
            <dt className="text-muted">Pagato</dt><dd>{when(o.paid_at)}</dd>
            <dt className="text-muted">Spedito</dt><dd>{when(o.shipped_at)}</dd>
            <dt className="text-muted">Consegnato</dt><dd>{when(o.delivered_at)}</dd>
            <dt className="text-muted">Riferimento pagamento</dt><dd className="break-all">{o.provider_payment_ref ?? "—"}</dd>
            <dt className="text-muted">Sessione</dt><dd className="break-all">{o.provider_session_id ?? "—"}</dd>
          </dl>
        </section>

        <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="cli">
          <h2 id="cli" className="font-serif text-xl">Cliente e consegna</h2>
          <p className="mt-2">{o.customer_name || "—"} · {o.email}</p>
          <p className="mt-1 text-sm">{[addr.line1, addr.line2, addr.postal_code, addr.city, addr.state].filter(Boolean).join(", ") || "Indirizzo non ancora ricevuto"} · {addr.country ?? o.ship_country}</p>
          <p className="mt-1 text-sm text-muted">Consegna stimata: {o.delivery_estimate || "—"} · Marketing: {o.marketing_consent ? "consenso dato" : "no"} · Condizioni: {o.terms_version}</p>
        </section>
      </div>

      <section className="mt-6 rounded-xl border border-line bg-surface p-5" aria-labelledby="art">
        <h2 id="art" className="font-serif text-xl">Articoli (come acquistati)</h2>
        <ul className="mt-3 divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3 py-2"><span>{i.qty} × {i.name} <span className="text-xs text-muted">({i.sku}{i.reserves ? "" : ", su ordinazione"})</span></span><span>{formatPrice(i.unit_minor * i.qty, "it")}</span></li>
          ))}
          <li className="flex justify-between py-2"><span>Spedizione</span><span>{formatPrice(o.shipping_minor, "it")}</span></li>
          <li className="flex justify-between py-2 text-lg font-semibold"><span>Totale</span><span>{formatPrice(o.total_minor, "it")}</span></li>
          {o.refunded_minor > 0 ? <li className="flex justify-between py-2"><span>Rimborsato</span><span>{formatPrice(o.refunded_minor, "it")}</span></li> : null}
        </ul>
        <p className="mt-2 text-xs text-muted">Il testo del prodotto al momento dell&apos;acquisto è conservato in modo immutabile nello snapshot dell&apos;ordine.</p>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="sped">
          <h2 id="sped" className="font-serif text-xl">Spedizione</h2>
          {o.fulfilment_status === "unfulfilled" && paid ? (
            <form action={shipAction} className="mt-3 grid gap-3">
              <input type="hidden" name="id" value={id} />
              <label className="text-sm font-medium">Corriere<input name="carrier" className="field" required /></label>
              <label className="text-sm font-medium">Numero di tracking<input name="tracking" className="field" required /></label>
              <Confirm text="Confermo di aver spedito il pacco: al cliente verrà inviata l'email di spedizione." />
              <button className="btn btn-sm self-start">Segna come spedito</button>
            </form>
          ) : <p className="mt-2 text-sm text-muted">{o.tracking ? `${o.carrier} · ${o.tracking}` : "Non disponibile in questo stato."}</p>}
          {o.fulfilment_status === "shipped" ? (
            <form action={deliveredAction} className="mt-4 grid gap-2">
              <input type="hidden" name="id" value={id} />
              <Confirm text="La consegna è stata confermata dal corriere (la data decorre per il recesso)." />
              <button className="btn btn-ghost btn-sm self-start">Segna come consegnato</button>
            </form>
          ) : null}
        </section>

        <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="rimb">
          <h2 id="rimb" className="font-serif text-xl">Rimborso</h2>
          {paid && refundable > 0 ? (
            <form action={refundAction} className="mt-3 grid gap-3">
              <input type="hidden" name="id" value={id} />
              <label className="text-sm font-medium">Importo (€, max {(refundable / 100).toFixed(2).replace(".", ",")})<input name="amount" className="field" inputMode="decimal" required defaultValue={(refundable / 100).toFixed(2).replace(".", ",")} /></label>
              <label className="text-sm font-medium">Motivo<input name="reason" className="field" maxLength={200} required /></label>
              <Confirm text="Confermo il rimborso: l'operazione sul provider non è reversibile." />
              <button className="btn btn-sm self-start">Rimborsa</button>
            </form>
          ) : <p className="mt-2 text-sm text-muted">Nessun importo rimborsabile.</p>}
          {refunds.length ? (
            <ul className="mt-4 space-y-1 text-sm">
              {refunds.map((r) => <li key={r.id}>{when(r.created_at)}: {formatPrice(r.amount_minor, "it")} · {r.status}{r.error ? ` (${r.error})` : ""} · {r.reason}</li>)}
            </ul>
          ) : null}
          {o.stock_state === "consumed" && ["refunded", "partially_refunded", "paid"].includes(o.payment_status) ? (
            <form action={returnStockAction} className="mt-4 grid gap-2 border-t border-line pt-4">
              <input type="hidden" name="id" value={id} />
              <Confirm text="Ho ricevuto e ispezionato la merce: reintegra la scorta." />
              <button className="btn btn-ghost btn-sm self-start">Reintegra a magazzino</button>
            </form>
          ) : null}
        </section>
      </div>

      <section className="mt-6 rounded-xl border border-line bg-surface p-5" aria-labelledby="fisc">
        <h2 id="fisc" className="font-serif text-xl">Fiscale</h2>
        <p className="mt-2 text-sm text-muted">La ricevuta del provider e questa pagina NON sono una fattura elettronica. Il trattamento (regime, IVA, fattura sì/no) va deciso con il commercialista (PENDING_ADVISER).</p>
        {paid || o.payment_status === "refunded" ? (
          <form action={fiscalAction} className="mt-3 grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="id" value={id} />
            <label className="text-sm font-medium">Stato
              <select name="status" defaultValue={o.fiscal_status === "not_started" ? "to_review" : o.fiscal_status} className="field">
                <option value="to_review">Da valutare</option><option value="document_issued">Documento emesso</option><option value="not_required">Non necessario</option>
              </select>
            </label>
            <label className="text-sm font-medium">Riferimento documento<input name="ref" defaultValue={o.fiscal_ref} className="field" /></label>
            <label className="text-sm font-medium">Nota / motivo<input name="note" defaultValue={o.fiscal_note} className="field" /></label>
            <button className="btn btn-sm sm:col-span-3 sm:self-start">Salva</button>
          </form>
        ) : null}
      </section>

      {withdrawals.length ? (
        <section className="mt-6 rounded-xl border border-line bg-surface p-5">
          <h2 className="font-serif text-xl">Recesso</h2>
          <ul className="mt-2 space-y-1 text-sm">{withdrawals.map((w) => <li key={w.id}>Ricevuto il {when(w.created_at)} · {w.status} · {w.message}</li>)}</ul>
          <p className="mt-2 text-sm"><Link href="/admin/withdrawals">Gestisci i recessi</Link></p>
        </section>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="font-serif text-xl">Email (coda)</h2>
          {emails.length === 0 ? <p className="mt-2 text-sm text-muted">Nessuna.</p> : (
            <>
              <ul className="mt-2 space-y-1 text-sm">{emails.map((e, i) => <li key={i}>{e.kind} → {e.to_email} · <strong>{e.status === "fake" ? "salvata, NON recapitata (adattatore finto)" : e.status === "sent" ? "inviata" : e.status === "pending" ? "in attesa di invio" : e.status === "failed" ? "fallita" : e.status}</strong>{e.last_error && e.status !== "fake" ? ` · ${e.last_error}` : ""}</li>)}</ul>
              {emails.some((e) => e.status !== "sent") ? (
                <form action={retryEmailsAction} className="mt-3">
                  <input type="hidden" name="id" value={id} />
                  <button className="btn btn-ghost btn-sm">Riprova invio email</button>
                </form>
              ) : null}
            </>
          )}
        </section>
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="font-serif text-xl">Registro attività</h2>
          <ul className="mt-2 space-y-1 text-xs text-muted">{events.map((e, i) => <li key={i}>{when(e.at)} · {e.action} {e.detail}</li>)}</ul>
        </section>
      </div>
    </AdminShell>
  );
}
