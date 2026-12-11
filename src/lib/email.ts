import "server-only";
import nodemailer from "nodemailer";
import { db, type Db } from "@/lib/db";
import { formatPrice, type Locale } from "@/lib/i18n";
import { orderLink } from "@/lib/orders";

type OrderRow = {
  id: number; public_ref: string; locale: Locale; email: string; customer_name: string;
  items_minor: number; shipping_minor: number; total_minor: number; ship_country: string;
  delivery_estimate: string; carrier: string; tracking: string; token_expires: number | null;
};
type ItemRow = { name: string; qty: number; unit_minor: number };

export type EmailKind = "order_confirmation" | "shipping" | `refund:${number}` | `withdrawal_ack:${number}` | "withdrawal_update";

const T = {
  it: {
    legal: "Condizioni di vendita:",
    returns: "Recesso e resi (con modulo tipo):",
    withdraw: "Puoi esercitare il diritto di recesso dalla pagina del tuo ordine o da questa pagina:",
    greet: (n: string) => (n ? `Ciao ${n},` : "Ciao,"),
    order: "Ordine", total: "Totale", ship: "Spedizione", items: "Articoli", country: "Paese di consegna",
    est: "Consegna stimata", link: "Segui il tuo ordine (link personale, non condividerlo):",
  },
  en: {
    legal: "Terms of sale:",
    returns: "Withdrawal and returns (with model form):",
    withdraw: "You can exercise your right of withdrawal from your order page or from this page:",
    greet: (n: string) => (n ? `Hello ${n},` : "Hello,"),
    order: "Order", total: "Total", ship: "Shipping", items: "Items", country: "Delivery country",
    est: "Estimated delivery", link: "Follow your order (personal link, do not share it):",
  },
} as const;

async function summary(d: Db, o: OrderRow, items: ItemRow[]) {
  const t = T[o.locale];
  const lines = items.map((i) => `- ${i.qty} × ${i.name}: ${formatPrice(i.unit_minor * i.qty, o.locale)}`);
  return [
    `${t.order} ${o.public_ref}`, "", t.items + ":", ...lines,
    `${t.ship}: ${formatPrice(o.shipping_minor, o.locale)}`,
    `${t.total}: ${formatPrice(o.total_minor, o.locale)}`,
    `${t.country}: ${o.ship_country}`,
    ...(o.delivery_estimate ? [`${t.est}: ${o.delivery_estimate}`] : []),
  ].join("\n");
}

export async function buildEmail(d: Db, orderId: number, kind: EmailKind, extra: Record<string, string> = {}) {
  const o = (await d.one<OrderRow>("SELECT * FROM orders WHERE id = ?", [orderId]))!;
  const items = await d.q<ItemRow>("SELECT name, qty, unit_minor FROM order_items WHERE order_id = ? ORDER BY id", [orderId]);
  const t = T[o.locale];
  const sum = await summary(d, o, items);
  const link = orderLink(o);
  const base = link.replace(/\/order\/.*/, "");
  const foot = `\n\n${t.link}\n${link}\n\n${t.withdraw}\n${base}/withdrawal\n\n${t.legal}\n${base}/terms\n${t.returns}\n${base}/returns\n`;
  const it = o.locale === "it";
  switch (kind) {
    case "order_confirmation":
      return { subject: it ? `Conferma ordine ${o.public_ref}` : `Order confirmation ${o.public_ref}`, body: `${t.greet(o.customer_name)}\n\n${it ? "Abbiamo ricevuto il tuo pagamento. Ecco il riepilogo dell'ordine:" : "We received your payment. Here is your order summary:"}\n\n${sum}${foot}` };
    case "shipping":
      return { subject: it ? `Il tuo ordine ${o.public_ref} è stato spedito` : `Your order ${o.public_ref} has shipped`, body: `${t.greet(o.customer_name)}\n\n${it ? "Corriere" : "Carrier"}: ${o.carrier}\n${it ? "Tracking" : "Tracking"}: ${o.tracking}\n\n${sum}${foot}` };
    case "withdrawal_update":
      return { subject: it ? `Aggiornamento sul recesso, ordine ${o.public_ref}` : `Withdrawal update, order ${o.public_ref}`, body: `${t.greet(o.customer_name)}\n\n${extra.text ?? ""}${foot}` };
    default:
      if (kind.startsWith("refund:"))
        return { subject: it ? `Rimborso per l'ordine ${o.public_ref}` : `Refund for order ${o.public_ref}`, body: `${t.greet(o.customer_name)}\n\n${it ? "Importo rimborsato" : "Refunded amount"}: ${formatPrice(Number(extra.amount ?? 0), o.locale)}\n${it ? "I tempi di accredito dipendono dal tuo istituto di pagamento." : "Crediting time depends on your payment provider."}${foot}` };
      return { subject: it ? `Abbiamo ricevuto la tua richiesta di recesso (${o.public_ref})` : `We received your withdrawal request (${o.public_ref})`, body: `${t.greet(o.customer_name)}\n\n${it ? "Conferma di ricezione della dichiarazione di recesso" : "Acknowledgement of receipt of your withdrawal statement"}\n${it ? "Data e ora" : "Date and time"}: ${extra.at ?? ""}\n${it ? "Ordine" : "Order"}: ${o.public_ref}\n\n${it ? "Ti contatteremo con le istruzioni per il reso e il rimborso." : "We will contact you with return and refund instructions."}${foot}` };
  }
}

/** Queue an email inside the caller's transaction. (order, kind) is unique, so repeats are no-ops. */
export async function enqueueEmail(d: Db, orderId: number, kind: EmailKind, extra: Record<string, string> = {}) {
  const o = await d.one<{ email: string }>("SELECT email FROM orders WHERE id = ?", [orderId]);
  if (!o?.email) return;
  const m = await buildEmail(d, orderId, kind, extra);
  await d.exec(
    "INSERT INTO outbox (order_id, kind, to_email, subject, body, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT (order_id, kind) DO NOTHING",
    [orderId, kind, o.email, m.subject, m.body, Date.now()],
  );
}

type Message = { to: string; subject: string; body: string; idempotencyKey: string };
type Sender = (m: Message) => Promise<void>;

/** Resend (https://resend.com/docs/api-reference/emails/send-email). Plain text only; no tracking or marketing content. */
export function resendSender(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): Sender {
  return async (m) => {
    const from = env.EMAIL_FROM;
    if (!from) throw new Error("EMAIL_FROM is not set (e.g. \"Casa Bottega <ordini@your-verified-domain>\")");
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        // Same outbox row => same key, so a retry after a timeout cannot send the email twice.
        "Idempotency-Key": m.idempotencyKey,
      },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.body, ...(env.EMAIL_REPLY_TO ? { reply_to: env.EMAIL_REPLY_TO } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      throw new Error(`Resend ${res.status}: ${detail}`);
    }
  };
}

type Transport = { sendMail(m: Record<string, unknown>): Promise<unknown> };

/**
 * Plain SMTP, e.g. a Gmail account with an app password (no domain needed). Same plain-text messages as the Resend adapter.
 * SMTP has no idempotency key: if the connection drops after the server accepted a message, a retry could send it twice.
 */
export function smtpSender(env: NodeJS.ProcessEnv = process.env, transport?: Transport): Sender {
  const t: Transport =
    transport ??
    nodemailer.createTransport({
      host: env.SMTP_HOST || "smtp.gmail.com",
      port: Number(env.SMTP_PORT || 465),
      secure: (env.SMTP_SECURE ?? "true") !== "false",
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
      connectionTimeout: 10_000,
      socketTimeout: 15_000,
    });
  return async (m) => {
    const from = env.EMAIL_FROM || env.SMTP_USER;
    if (!from) throw new Error("EMAIL_FROM or SMTP_USER is not set");
    await t.sendMail({ from, to: m.to, subject: m.subject, text: m.body, ...(env.EMAIL_REPLY_TO ? { replyTo: env.EMAIL_REPLY_TO } : {}) });
  };
}

/** Resend if RESEND_API_KEY is set, else SMTP if SMTP_USER and SMTP_PASSWORD are set; otherwise the fake adapter only stores messages. */
export function sender(env: NodeJS.ProcessEnv = process.env): { name: "fake" | "real"; send: Sender } {
  if (env.RESEND_API_KEY) return { name: "real", send: resendSender(env) };
  if (env.SMTP_USER && env.SMTP_PASSWORD) return { name: "real", send: smtpSender(env) };
  return { name: "fake", send: async () => {} };
}

export async function flushOutbox(limit = 20): Promise<{ sent: number; failed: number }> {
  const s = sender();
  let sent = 0;
  let failed = 0;
  const rows = await db.q<{ id: number; to_email: string; subject: string; body: string; attempts: number }>(
    "SELECT id, to_email, subject, body, attempts FROM outbox WHERE status = 'pending' AND attempts < 5 ORDER BY id LIMIT ?",
    [limit],
  );
  for (const r of rows) {
    const claimed = await db.exec("UPDATE outbox SET attempts = attempts + 1 WHERE id = ? AND status = 'pending' AND attempts = ?", [r.id, r.attempts]);
    if (claimed === 0) continue;
    try {
      await s.send({ to: r.to_email, subject: r.subject, body: r.body, idempotencyKey: `outbox-${r.id}` });
      await db.exec("UPDATE outbox SET status = ?, sent_at = ?, last_error = ? WHERE id = ?", [
        s.name === "fake" ? "fake" : "sent", Date.now(), s.name === "fake" ? "fake adapter: stored, NOT delivered" : "", r.id,
      ]);
      sent++;
    } catch (e) {
      await db.exec("UPDATE outbox SET last_error = ?, status = CASE WHEN attempts >= 5 THEN 'failed' ELSE 'pending' END WHERE id = ?", [String((e as Error).message).slice(0, 300), r.id]);
      failed++;
    }
  }
  return { sent, failed };
}
