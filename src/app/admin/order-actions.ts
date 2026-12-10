"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { audit, db } from "@/lib/db";
import { markDelivered, markShipped, retryOrderEmails, reconcileOrders, refundOrder, resolveReview, returnToStock, setFiscal, updateWithdrawal } from "@/lib/order-ops";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: number, q: string) => redirect(`/admin/orders/${id}?${q}`);
const err = (id: number, m: string) => back(id, `error=${encodeURIComponent(m)}`);

/** Consequential actions need an explicit confirmation tick. */
function confirmed(f: FormData) {
  return f.get("confirm") === "on";
}

export async function shipAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  if (!confirmed(f)) err(id, "Conferma l'operazione spuntando la casella.");
  const r = await markShipped(id, str(f, "carrier"), str(f, "tracking"), user.id);
  if (!r.ok) err(id, r.error);
  revalidatePath("/admin/orders");
  back(id, "saved=1");
}

export async function deliveredAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  if (!confirmed(f)) err(id, "Conferma l'operazione spuntando la casella.");
  if (!(await markDelivered(id, user.id))) err(id, "Operazione non consentita.");
  back(id, "saved=1");
}

export async function refundAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  if (!confirmed(f)) err(id, "Conferma il rimborso spuntando la casella.");
  const eur = Number(str(f, "amount").replace(",", "."));
  const cents = Math.round(eur * 100);
  if (!Number.isFinite(eur) || cents <= 0) err(id, "Importo non valido.");
  const r = await refundOrder(id, cents, str(f, "reason"), user.id);
  if (!r.ok) err(id, r.error);
  back(id, "saved=1");
}

export async function retryEmailsAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  const r = await retryOrderEmails(id, user.id);
  if (r.queued === 0) err(id, "Nessuna email da reinviare.");
  if (r.failed > 0 && r.sent === 0) err(id, "Invio non riuscito: vedi l'errore accanto all'email nell'elenco.");
  back(id, "saved=1");
}

export async function resolveReviewAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  if (!confirmed(f) || !str(f, "note")) err(id, "Servono una nota e la conferma.");
  if (!(await resolveReview(id, str(f, "note"), user.id))) err(id, "Operazione non consentita.");
  back(id, "saved=1");
}

export async function returnStockAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  if (!confirmed(f)) err(id, "Conferma dopo aver ispezionato la merce.");
  if (!(await returnToStock(id, user.id))) err(id, "La scorta non può essere reintegrata (già reintegrata o ordine non pagato).");
  back(id, "saved=1");
}

export async function fiscalAction(f: FormData) {
  const user = await requireAdmin();
  const id = Number(f.get("id"));
  if (!(await setFiscal(id, str(f, "status"), str(f, "ref"), str(f, "note"), user.id))) err(id, "Stato fiscale non valido.");
  revalidatePath("/admin/fiscal");
  back(id, "saved=1");
}

export async function reconcileAction() {
  const user = await requireAdmin();
  const r = await reconcileOrders();
  await audit(user.id, "orders.reconcile", "orders", "all", JSON.stringify(r));
  revalidatePath("/admin/orders");
  redirect(`/admin/orders?reconciled=${encodeURIComponent(`${r.checked} controllati, ${r.paid} pagati, ${r.released} rilasciati, ${r.stillOpen} ancora aperti, ${r.errors} errori`)}`);
}

export async function withdrawalAction(f: FormData) {
  const user = await requireAdmin();
  await updateWithdrawal(Number(f.get("id")), str(f, "status"), str(f, "note"), user.id);
  revalidatePath("/admin/withdrawals");
  redirect("/admin/withdrawals?saved=1");
}

export async function saveDestinationAction(f: FormData) {
  const user = await requireAdmin();
  const country = str(f, "country");
  const eur = Number(str(f, "shipping").replace(",", "."));
  const cents = Math.round(eur * 100);
  if (!Number.isFinite(eur) || cents < 0 || cents > 100000) redirect(`/admin/destinations?error=${encodeURIComponent("Prezzo di spedizione non valido.")}`);
  await db.exec("UPDATE destinations SET shipping_minor = ?, delivery_days = ?, updated_at = ? WHERE country = ?", [cents, str(f, "days").slice(0, 60), Date.now(), country]);
  await audit(user.id, "destination.rate", "destination", country, `${cents}`);
  redirect("/admin/destinations?saved=1");
}
