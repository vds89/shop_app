# Casa Bottega — handmade shop (stages 1–3: `start`, `admin`, `checkout`)

Italian/English storefront plus an Italian owner admin, built with Next.js (App Router), TypeScript and Tailwind CSS. Data lives in Postgres (Supabase on Vercel, or a local Postgres for development); photos live in a private Supabase Storage bucket. No payments and no other external services.

## Deploy on Vercel + Supabase

1. In Vercel, import the repo and connect the **Supabase** integration (Storage tab). Create a **private** bucket named `product-media` in the Supabase dashboard (set a 10 MB file size limit on it).
2. Environment variables are added by the integration (`POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, …). Add `SITE_URL` (your public URL) and `ALLOW_INDEXING=false`.
3. Deploy. The `vercel-build` script applies pending migrations (`migrations/*.sql`) before building. Migrations also turn on Row Level Security for every table, so the public Supabase REST API cannot read or write your data.
4. Add your own products from the admin (there is no demo content).
5. Create the first admin from your machine with the production variables loaded and `SITE_URL` set to the live URL:
   ```powershell
   vercel env pull .env.production.local --environment=production
   ```
   Then load those values into your shell and run `npm run admin:invite -- you@example.com`. Open the printed link, scan the QR code with an authenticator app, set a password (12+ characters) and sign in at `/admin`. Delete `.env.production.local` afterwards; it is git-ignored but contains secrets.

## Run locally

Requires Node.js 22.18+ (tested with Node 26) and npm.

Option A, no accounts and no Docker: a throw-away local Postgres.

```powershell
npm install
npm run db:local                 # leave running in one terminal (first start downloads Postgres binaries)
```

In a second terminal:

```powershell
$env:DATABASE_URL = "postgres://postgres:postgres@localhost:54329/shop"
npm run db:migrate
npm run dev
```

Option B, use your Supabase database: `vercel env pull .env.local` (needs the Vercel CLI and a linked project), then `npm run db:migrate` and `npm run dev`. Be careful: this is the same database as production.

Open **http://localhost:3000** (redirects to `/it`; English is at `/en`). Without `SUPABASE_*` variables photos are stored on local disk (`./data/storage`, development only); in production they require Supabase Storage.

Production check: `npm run build; npm run start` (set `ALLOW_LOCAL_STORAGE=1` if you run it locally without Supabase).

## Admin (owner area)

Invite-only, password + authenticator-app (TOTP) sign-in at **/admin**. Create an invite with `npm run admin:invite -- you@example.com` (uses whichever database your environment points to; the link is printed in the terminal, no email is sent, valid 48 h, single use).

What you can do: create/edit products (IT required, EN optional), upload and reorder photos (phone or desktop; originals stay private, the site serves a cleaned copy), publish / unpublish / archive / duplicate, delete never-published drafts, adjust stock with an audit trail, download a listing pack (ZIP), review the channel matrix and record destination approvals (recording only: nothing becomes purchasable).

## Checkout (sandbox only)

Guest checkout with server-validated quotes, stock reservation, hosted payment, signed webhooks, durable email outbox, refunds, shipping, guest withdrawal and a fiscal work queue. **It is off unless configured, and live payments are refused unless explicitly approved.**

How it is switched on (`src/lib/payments/config.ts`):

| Situation | Result |
| --- | --- |
| Local development, no Stripe key | Built-in **fake** provider (simulated payment page, clearly labelled as a simulation) |
| `STRIPE_SECRET_KEY=sk_test_…` + `STRIPE_WEBHOOK_SECRET` + `ORDER_TOKEN_SECRET` | Stripe in **test mode** |
| `sk_live_…` key | Refused unless `LIVE_CHECKOUT_APPROVED=true` (do not set it before the owner/advisers approve the launch checklist) |
| Production, nothing configured | Checkout disabled; the cart shows the button as disabled |
| Production, no Stripe key, `ALLOW_FAKE_PAYMENTS=1` | Fake provider (testing only, never with real customers) |

A country is purchasable only after you set its shipping price **and** approve it in **/admin/destinations**.

Stripe test setup (when you create the Stripe account; nothing here creates one for you):

1. Dashboard in **test mode**: copy the secret key into `STRIPE_SECRET_KEY`. In Settings → Payment methods, keep only **cards** enabled until delayed methods are tested (PayPal via Stripe can be enabled later).
2. Developers → Webhooks → add endpoint `https://<your-site>/api/webhooks/stripe` with events `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `charge.refunded`, `charge.dispute.created`. Copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
3. Generate `ORDER_TOKEN_SECRET` (32+ random characters) and set `SITE_URL` to the https site URL. Redirects always use `SITE_URL`, never request headers.
4. Optional: set `CRON_SECRET`; `vercel.json` calls `/api/cron/reconcile` daily (Hobby plans allow one run per day). You can also press **Riconcilia** in **/admin/orders**.

### Testing the fake payment flow on Vercel (temporary)

On Vercel the app runs as production, where checkout stays **disabled** unless it is configured (fail-closed). Until you have Stripe test keys you can still try the full flow with the built-in fake payment page:

1. Generate a secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
2. Vercel → Project → Settings → Environment Variables (Production):
   - `ORDER_TOKEN_SECRET` = the generated value (32+ characters; signs guest order links and the fake webhook)
   - `ALLOW_FAKE_PAYMENTS` = `1`
   - `SITE_URL` = your real `https://…` address (redirects always use it)
3. **Redeploy** (Deployments → latest → Redeploy): variable changes only apply to new deployments.
4. In `/admin/destinations` give Italy a shipping price and approve it.
5. Add a product to the cart → "Procedi al pagamento" → email, country, terms → the fake payment page → "Simula pagamento riuscito" (other scenarios: failed, expired, wrong amount, wrong country).

Caveats while it is on: it is clearly labelled as a simulation and nobody is charged, but anyone visiting the site can place fake orders (they reserve stock and show in your order list, marked "pagamento di prova"). Emails are stored but not delivered. It exercises the same signed-webhook code path Stripe will use, but not Stripe itself.

### Switching from the fake provider to real Stripe (test, then live)

1. In Vercel add `STRIPE_SECRET_KEY` (a **`sk_test_`** key), `STRIPE_WEBHOOK_SECRET` (signing secret of the webhook endpoint `https://<site>/api/webhooks/stripe`, events listed above) and keep `ORDER_TOKEN_SECRET` and `SITE_URL`.
2. **Delete `ALLOW_FAKE_PAYMENTS`** (Settings → Environment Variables → remove it for every environment). As soon as a Stripe key is present the app uses Stripe anyway, but removing the variable guarantees the fake page cannot come back if the key is ever removed.
3. **Redeploy.** Confirm `/fake-pay/anything` now returns 404 and the checkout redirects to a Stripe page.
4. Make a test purchase with card `4242 4242 4242 4242` and check the order shows as paid in `/admin/orders`.
5. Clean up the test orders if you want: the fake ones are marked "pagamento di prova". There is no delete button on purpose; remove them in Supabase (SQL editor) only while the shop has no real orders: `delete from order_items where order_id in (select id from orders where provider = 'fake'); delete from refunds where order_id in (select id from orders where provider = 'fake'); delete from withdrawals where order_id in (select id from orders where provider = 'fake'); delete from outbox where order_id in (select id from orders where provider = 'fake'); delete from orders where provider = 'fake';` Product stock changes made by fake orders are not reverted by this; correct them in the admin stock section.
6. **Going live is a separate, deliberate step** and must not happen before the owner and advisers approve the launch checklist (stage `launch`): only then replace the key with `sk_live_…`, create the live webhook, and set `LIVE_CHECKOUT_APPROVED=true`. Without that variable a live key is refused.
### Troubleshooting the first Stripe test (lessons learned)

- **`SITE_URL` must be the bare address**, e.g. `https://shop-app-pi-tan.vercel.app`, with no `/it` and no trailing path. The code now strips any path, but keep the variable clean.
- **The webhook URL has no language prefix**: `https://<site>/api/webhooks/stripe` (not `/it/api/...`). A wrong URL makes every event fail with 404, the order stays "In attesa", **no confirmation email is sent** and the reserved stock stays held until the session expires.
- After correcting the destination in Stripe (Developers → Webhooks → your endpoint → Edit destination), open the failed event and press **Resend** (or wait for Stripe's automatic retry). The order then becomes paid and the confirmation email is queued.
- If you land on a 404 after paying, the order page still works at `https://<site>/it/order/<token>`; the token is the last part of the broken address.
- **Resend sender address:** `EMAIL_FROM` must be on a domain verified in Resend. A free mailbox such as `…@gmail.com` cannot be verified and will be rejected. For a first test without a domain, use `EMAIL_FROM="Casa Bottega <onboarding@resend.dev>"`; in that mode Resend only delivers to the email address of your own Resend account, so place the test order using that address as the customer email. Check Resend's current documentation for the exact limits. To email real customers you need your own domain. Use `EMAIL_REPLY_TO` for your gmail address if you want replies to land there.
### Free email without a domain: Gmail SMTP

If you do not own a domain you can send through the shop's Gmail account (`casabottega.ordini@gmail.com`). It is used automatically when `RESEND_API_KEY` is **not** set.

1. Sign in to that Google account → **Security** → turn on **2-Step Verification**.
2. Security → **App passwords** (search "app passwords" in the account page if you cannot find it) → create one named "Casa Bottega shop". Copy the 16 characters Google shows (spaces do not matter). This is not your Gmail password; it only works for sending and can be revoked.
3. Vercel → Environment Variables (Production):
   - `SMTP_USER` = `casabottega.ordini@gmail.com`
   - `SMTP_PASSWORD` = the app password
   - `EMAIL_FROM` = `Casa Bottega <casabottega.ordini@gmail.com>` (it must be the Gmail address)
   - Optional: `EMAIL_REPLY_TO` if replies should go elsewhere.
   - **Remove `RESEND_API_KEY`** (and the old `EMAIL_FROM`) if they are set, otherwise Resend is used instead.
4. Redeploy, place a test order and check the order's email list shows "inviata". Use **Riprova invio email** for an earlier stuck message.

Limits and caveats: a personal Gmail account allows roughly 500 messages a day (fine for a small shop); emails come from a Gmail address, so they look less professional than a custom domain and may land in spam more often; there is no delivery log like Resend's, so errors only show next to the email on the order (for example `535` means a wrong app password); and SMTP has no idempotency key, so in the rare case of a dropped connection after Google accepted a message, a retry could send it twice. Google can suspend an account for unusual sending, so treat this as a stop-gap and move to a verified domain (Resend or similar) when the shop grows. You are the controller of this mailbox: add Google to the processors listed in the privacy notice if you rely on it.
### Verifying your sending domain in Resend

Status **Not Started** means Resend has not yet found its DNS records. Until the domain is **Verified**, every send from it is rejected.

1. You must control the DNS of the domain (for `resend.bottega.dev`, the DNS of `bottega.dev`: at the registrar or wherever its nameservers point). If you do not own `bottega.dev` you cannot verify it; use a domain you own (a domain costs roughly €10 a year) or the `onboarding@resend.dev` test sender above.
2. Resend → Domains → your domain → copy **each DNS record exactly as shown** (typically two for sending, MX and TXT/SPF, one DKIM TXT, plus an optional DMARC TXT). Add them at your DNS provider, matching Type, Name and Value. Many providers add the domain automatically to the Name, so you may only need the part before it.
3. Back in Resend press **Verify DNS records**. It goes to *Pending* and then *Verified*; this usually takes minutes but can take up to a day or more.
4. In Vercel set `EMAIL_FROM` to an address on that exact domain, e.g. `Casa Bottega <ordini@resend.bottega.dev>`, and redeploy.
5. For an order whose email already failed: `/admin/orders/<id>` → **Riprova invio email**. The list shows the provider's error next to each message. Resend's own **Emails** log shows what it received and why it refused.
Local test of the whole flow without any account:

```powershell
$env:DATABASE_URL = "postgres://postgres:postgres@localhost:54329/shop"
npm run db:migrate
# in /admin/destinations set Italia's shipping price and approve it, then:
npm run dev        # add a product to the cart -> Procedi al pagamento -> fake payment page
```

Automated tests (real PostgreSQL, needs `npm run db:local` running): `npm test` with `DATABASE_URL` set as above. They create and drop a throw-away `shop_test` database.

Emails: every message is stored in the database outbox first and sent after the transaction commits. Without `RESEND_API_KEY` the **fake adapter** only stores them (shown as "NON recapitata" in the order). With **Resend**:

1. Verify your sending domain in Resend (add the DNS records it shows) and create an API key.
2. In Vercel set `RESEND_API_KEY` and `EMAIL_FROM` (for example `Casa Bottega <ordini@your-domain>`; the domain must be the verified one). Optional: `EMAIL_REPLY_TO`. Redeploy.
3. Messages are retried up to 5 times (same idempotency key, so no duplicates); failures stay visible on the order ("failed" plus the provider error, e.g. `Resend 403` for an unverified domain). The retry happens whenever a payment event arrives, when you press **Riconcilia** in `/admin/orders`, and in the daily cron.
4. Emails created before the key was set stay marked as not delivered; they are not re-sent automatically.
5. Resend becomes a data processor of customer emails and names: list it in the privacy notice (`PENDING_ADVISER`). Emails are plain text, without tracking.
## Seller details and legal pages

The site publishes **Condizioni di vendita** (`/terms`), **Recesso e resi** with the model withdrawal form (`/returns`), the online withdrawal function (`/withdrawal`) and the **Informativa sulla privacy** (`/privacy`), in Italian and English, linked from the footer and the checkout. The texts are in `src/lib/legal.ts`. They are drafted from the Italian Consumer Code and the GDPR and fill in your identity from these environment variables (Vercel → Settings → Environment Variables, then redeploy):

| Variable | Meaning |
| --- | --- |
| `SELLER_LEGAL_NAME` | name of the business or sole trader |
| `SELLER_ADDRESS` | registered address |
| `SELLER_VAT_ID` | partita IVA and/or codice fiscale |
| `SELLER_EMAIL` | customer contact email (shown on Contatti and in the legal texts) |
| `SELLER_PHONE`, `SELLER_PEC`, `SELLER_REGISTRY` | optional |

Nothing is invented: a field that is not set is simply not shown, and the admin home shows a red notice listing what is missing. These details do **not** block payments; a live Stripe key still needs `LIVE_CHECKOUT_APPROVED=true`. Note that consumer-protection rules expect the seller identity to be shown to customers, so set them before selling. These texts are a drafting aid, not legal advice: have them reviewed by a lawyer or your adviser before you take real payments, and update the date in `src/lib/legal.ts` and `TERMS_VERSION` in `src/lib/checkout.ts` whenever you change them.

Also set the **business name in Stripe** (Dashboard → Settings → Business → Public details / Branding) to "Casa Bottega": the payment page shows the name configured in your Stripe account, not the one in this code.

## Removing demo products from a live database

Earlier versions of this project could add sample products ("… (esempio)", SKUs starting `DEMO-`). If your Supabase database contains them, run this in the Supabase SQL editor. It first hides them, then deletes only the ones that no order refers to (products with orders must be kept for the order history and stay archived):

```sql
update products set status = 'archived' where sku like 'DEMO-%';
delete from product_copy where product_id in (
  select id from products p where sku like 'DEMO-%' and not exists (select 1 from order_items oi where oi.product_id = p.id));
delete from stock_audit where product_id in (
  select id from products p where sku like 'DEMO-%' and not exists (select 1 from order_items oi where oi.product_id = p.id));
delete from products p where sku like 'DEMO-%' and not exists (select 1 from order_items oi where oi.product_id = p.id);
select sku, status from products where sku like 'DEMO-%';   -- whatever remains is referenced by orders
```
## Checks

```powershell
npm run lint
npx tsc --noEmit
npm run build
npm test            # needs DATABASE_URL pointing to a local Postgres
```

## Configuration

See `.env.example`.

- `SITE_URL` — public base URL used in canonical links, sitemap and JSON-LD.
- `ALLOW_INDEXING` — `false` by default: every page is `noindex` and `robots.txt` disallows all. Set to `true` only after the owner approves a production launch with real data.

## Structure

- `migrations/` — SQL schema (applied in order by `npm run db:migrate`).
- `scripts/` — `migrate`, `invite`, `local-db`.
- `src/lib/payments/` — provider adapters (`stripe`, `fake`) and fail-closed config; `checkout.ts` (quote, reservation, order); `webhook.ts` (verified, deduplicated events); `order-ops.ts` (refund, ship, withdrawal, reconcile); `stock.ts`; `email.ts` (outbox).
- `tests/` — checkout integration tests.
- `src/lib/db.ts` — Postgres pool and query helpers; `storage.ts` — Supabase Storage (or local disk in dev); `auth.ts`, `media.ts`, `listing.ts`.
- `src/data/products.ts` — product queries; `src/lib/legal.ts` — terms, withdrawal/returns and privacy texts (IT/EN); `src/lib/seller.ts` — seller identity from the environment.
- `src/app/[locale]/…` — storefront; `src/app/admin/…` — owner area; `src/app/media/[id]` — photo delivery; `src/app/placeholder/…` — generated placeholder photos.
