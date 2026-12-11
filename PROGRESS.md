# PROGRESS

Stage 1 `start` (storefront) and stage 2 `admin` (owner operations) are implemented locally. Nothing is deployed; no external accounts, live credentials or real payments are used.

## Stage 1 — storefront (done)
- Next.js 16 (App Router) + TypeScript + Tailwind CSS 4.
- Italian (default) and English, stable URLs `/it/...` and `/en/...`; products without a translation are hidden in that locale.
- Home, shop (search, category/availability filter, A→Z/Recent sort), product detail (price, materials, dimensions, weight, availability, lead time, personalization, warnings, shipping/returns summary), story, FAQ, contact, demo cart (browser storage only; checkout button disabled).
- SEO: server-rendered content, canonical, hreflang, OG image, sitemap, robots, Product/Offer JSON-LD (no reviews). Cart and filtered shop URLs are `noindex`. `ALLOW_INDEXING=false` by default.
- Visual design restyled after goodgarms.com/shop (palette, uppercase tracked buttons, marquee hero, 3:4 cards with hover photo swap, filter/sort bar). Fonts: Fraunces + Inter. No assets or copy copied from the reference.

## Stage 2 — admin (done)
- **Data layer:** Postgres (Supabase on Vercel; local embedded Postgres for development) via `pg`, SQL migrations in `migrations/`, applied by `npm run db:migrate` (and automatically by `vercel-build`). Row Level Security is enabled on every table with no policies, and `anon`/`authenticated` privileges are revoked, so the public Supabase REST API cannot touch the data; the app connects as the owner role.
- **Photos:** private Supabase Storage bucket `product-media`. Browser uploads go straight to the bucket with single-use signed URLs (avoids Vercel's ~4.5 MB request limit), then the server verifies the image, keeps the untouched original under `originals/`, and publishes only a resized, metadata-free JPEG under `derivatives/`. Photos are served through `/media/[id]` (derivative only; unpublished photos need an admin session). Local development falls back to disk storage.
- **Auth:** invite-only (`npm run admin:invite`), scrypt passwords (12+ chars), TOTP MFA with atomic replay protection, DB sessions (opaque token, SHA-256 stored, `HttpOnly`, `SameSite=Strict`, `Secure` in production), login/MFA/invite throttling.
- **Access control:** every admin page and server action calls `requireAdmin()`; route handlers (`/admin/export`, non-public `/media/[id]`) answer 404 to anonymous requests.
- **Products:** create (draft), edit with inline validation, IT required / EN optional, integer-cent prices, publish rules, unpublish, archive/restore, duplicate, delete only never-published drafts with no orders (typed SKU confirmation).
- **Stock:** on-hand / reserved / free, low-stock cue, adjustments with reason + audit trail (row-locked transaction; cannot go below reserved; DB CHECK constraints too).
- **Listing pack:** `/admin/export?ids=…` (admin only, ≤20 products, ≤40 MB, `private, no-store`, audit-logged): `manifest.json`, `products.csv` (quoted, formula-injection safe), `description-it/en.txt`, `photos/…` (derivatives), `channel-checklist.txt`. No customer data; publishes nothing.
- **Channels & destinations:** channel matrix page; destination approvals are records only (typed `APPROVO`), nothing becomes purchasable.
- **Orders:** empty-state page; `orders`/`order_items` tables exist so referenced products cannot be deleted.

## Verified
- `npx tsc --noEmit`, `npm run lint`, `npm run build`: pass.
- Against a real local PostgreSQL (UTF-8): migrations applied and are idempotent; seed ok; storefront pages 200; admin flow in browser: invite → activation with TOTP → login → MFA → create product with `Ø € « »` text → publish blocked without photo → invalid image rejected → valid photo accepted → publish → public page with correct JSON-LD price → `/media` served with public cache headers → ZIP export → stock change (negative rejected) → duplicate → delete draft → unpublish → public 404. RLS confirmed enabled on all 11 tables.

## Stage 3 — checkout (done locally, sandbox only)
**Decisions:** Stripe Checkout (hosted) behind a provider adapter, as the brief specifies; PayPal can be added later through Stripe (check availability in your Stripe account) or as a second adapter. The buyer gives only email + delivery country + terms on our site; name and address are collected by the payment page (restricted to the chosen country), which keeps personal data in our database to a minimum until payment. A fake provider (labelled simulation page) runs the identical webhook code for local tests. Idempotency, locking and uniqueness live in PostgreSQL.

- **Quote:** recomputed server-side from the database for destination, stock, price and shipping; client prices/shipping are never read. Only approved countries with a shipping price are accepted (shipping is a flat price per country, `PENDING_OWNER`). Tax is not computed or hard-coded (`PENDING_ADVISER`); the total shown is the amount charged. Terms version is recorded per order (`demo-0`, placeholder). Button wording: "Ordina con obbligo di pagare".
- **Reservation:** one transaction does an atomic conditional `UPDATE … WHERE free stock >= qty` plus order creation. Tested: 8 simultaneous buyers of the last unit → exactly 1 succeeds.
- **Payment:** a redirect never marks paid; only a verified webhook does. Signature checked on the raw body; each event id is stored in the same transaction as its effect (replays and concurrent duplicates are no-ops; a crash rolls both back so the provider retries). Amount, currency, order reference and the delivery country returned by the processor (must equal the quoted country and still be approved) are verified; any mismatch → paid but **blocked for manual review**, no confirmation email, no shipping.
- **States kept separate:** payment, fulfilment, stock (held → consumed/released → returned) and fiscal. Transitions are guarded (a paid order is never moved to expired by a late event).
- **Release:** expired/failed sessions release stock exactly once. If session creation has an ambiguous outcome (timeout/5xx) the reservation is kept and `needs_reconcile` is set; reconcile re-issues the call with the same idempotency key, asks the provider for the session state, and only releases when the provider confirms it cannot be paid (expires it itself if needed). Run from `/admin/orders` ("Riconcilia") or the daily cron.
- **Guest order page:** `/{it,en}/order/<token>` (unguessable HMAC token, 180-day expiry, `noindex`, `no-referrer`), live status polling, tracking, no account needed. Email links are rebuilt from the secret, not stored.
- **Withdrawal:** public `/{it,en}/withdrawal` (footer link on every page and a button on the order page); needs order number + email; timestamped (Europe/Rome) on-screen acknowledgement and acknowledgement email queued in the same transaction; admin list with status, delivery date shown separately from return logistics. Legal wording/deadlines are `PENDING_ADVISER`.
- **Admin:** orders list/filters and detail (state panel, items as purchased, customer/address, review banner, outbox, audit log), mark shipped (carrier + tracking + explicit confirmation → shipping email), mark delivered, partial/full refunds (bounded, idempotency key, failed attempts recorded visibly, refund email), "return to stock after inspection" (separate explicit action), resolve manual review (note + confirmation), fiscal queue with status/reference/note and CSV export of minimum fields, withdrawals page, shipping prices per destination. Consequential actions require a confirmation tick and are audit-logged.
- **Fiscal:** protected work queue only. The shop does **not** issue invoices or transmit to SdI, and says so; Stripe receipts are not fiscal documents. Fiscal decision matrix, VAT regime, invoice timing and credit notes remain for the accountant.
- **Outbox:** emails are stored transactionally and flushed after commit. Adapter: Resend when `RESEND_API_KEY` is set, otherwise a fake that stores but does not deliver (status "fake").
- **Refund/dispute events** from the provider update the order (`charge.refunded`, `charge.dispute.created` → review).

## Verified (stage 3)
- `npx tsc --noEmit`, `npm run lint`, `npm run build`: pass. `npm test`: **15 integration tests pass** against a real PostgreSQL: server-side quote rules; last-unit race; paid only via signed webhook and only once; replay and 5 concurrent duplicates; bad/missing/tampered signatures rejected; amount/currency/country mismatch → blocked, no email, cannot ship; unknown session ignored; expiry releases once and late expiry never un-pays; reconcile; refund bounds + emails + stock returned only on explicit action; shipping rules; guest withdrawal needs ref+email and is acknowledged; token binding/expiry; fail-closed config (live keys, fake provider in production).
- Browser walkthrough with the fake provider: cart → checkout (shipping and total update by country) → simulated payment → order page (cart cleared) → guest withdrawal (wrong email rejected, correct accepted with timestamp) → admin ship / partial refund / fiscal CSV; unsigned webhook → 400; cron without secret → 404.

## Brand and content round (2026-12-10)
- **Brand:** shop name **Casa Bottega** everywhere (header, footer, emails, page titles, share image, authenticator label, admin). Categories confirmed: Tessuti, Gioielli, Ceramica, Legno.
- **All placeholder wording removed from the public site** (demo banner, "Esempio: foto segnaposto" tags, "(esempio)" copy, `PENDING_…` markers, "versione di prova" texts, "carrello demo"). Home, story, FAQ, contact and product pages carry real copy. Demo products and the seed script are gone from the code; an empty catalogue shows "Stiamo preparando i primi prodotti". Product photos no longer carry any overlay; products without photos cannot be published. A "modalità di prova" notice appears on the checkout **only** while a test Stripe key or the fake provider is active.
- **Legal texts written** (IT + EN): terms of sale, withdrawal and returns with the model form, privacy notice (cookies: only technical storage, no analytics), linked from footer/checkout/emails; the accepted terms version is recorded per order (`2026-12-10`). Seller identity comes from `SELLER_*` environment variables (never invented); the admin shows a warning while they are missing; they do **not** gate payments (the earlier block on live keys was removed at the owner's request; live keys still need `LIVE_CHECKOUT_APPROVED=true`). **These texts are a drafting aid, not legal advice; they still need review by a lawyer/adviser before real payments.** Points to confirm with the adviser: the withdrawal/personalisation exclusions, the 30-day delivery clause, the 10-year retention statement, the ADR wording, and the list of processors (Stripe, Vercel, Supabase, Resend) including international transfers and the data region of your Supabase project.
- **Hosting/stack decision recorded:** Supabase (database + file storage) with Vercel on the free (Hobby) plan. Vercel's terms restrict Hobby to personal, non-commercial use, so it must be moved to Pro before the shop sells commercially (see the brief); re-check their current terms and limits (including the daily-only cron) at launch.
- **Skipped on request (still open):** VAT regime / fiscal decision matrix, shipping rules and carrier rates (flat price per country set in the admin), product-safety information. Tests: 36 pass.
## Pre-launch verification round (2026-12-10)
**Done by me, passed:**
- **Resend email adapter** (`src/lib/email.ts`): real sending with `RESEND_API_KEY` + `EMAIL_FROM`, plain text only, idempotency key per outbox row (a retry cannot duplicate an email), 10 s timeout, provider errors stored on the outbox row and shown on the order, fake adapter when no key. Unit-tested against a mocked HTTP client (headers, body, idempotency key, error and missing-`EMAIL_FROM` paths). **Not yet sent through the real Resend API.**
- **Automated tests: 29 pass** (`npm test`, real PostgreSQL): the 15 checkout tests plus 14 new: TOTP against the RFC 6238 vector (replay, wrong code, drift), password hashing, CSV injection guard and folder-name safety, order tokens, email adapter; and on the real database: every admin gate refuses anonymous / password-only / expired / forged sessions; every state-changing admin action refuses a non-admin caller and changes nothing; publish rules; draft-delete safeguards (published, previously published, referenced by an order, wrong SKU) plus the database foreign key; stock adjustment rules and audit trail; destination approval rules (typed word, shipping price required, database constraint); login throttling lockout and reset; multi-product listing pack (structure, UTF-8 BOM, quoting, safe paths, no personal data).
- **Accessibility (axe-core, WCAG 2.0/2.1/2.2 A and AA rules):** 20 public/checkout pages and 9 admin pages scanned, **0 violations** after fixes. Findings fixed: language links and cart link had accessible names that did not contain their visible text (WCAG 2.5.3); the cart link name is now built from real text. No horizontal overflow at 320, 390, 768, 1440 px on the public pages, nor at 320/390/768 on the admin pages. Automated rules catch only part of WCAG: manual keyboard/screen-reader testing is still open.

**Still needs you (cannot be done from here):** Stripe test-mode purchase; a real email sent through Resend (place one order and check the inbox plus the order's email list); photo upload from a phone; a screen reader pass (VoiceOver/TalkBack); the adviser inputs listed below.
## Not verified (stage 3)
- **Nothing was run against Stripe** (no account/keys): real `checkout.sessions.create` parameters (shipping address collection restricted to one country, fixed shipping option, `expires_at`), signature header from real events, `sessions.expire`/`refunds.create`, the shape of `collected_information.shipping_details` on your API version, and the production webhook delivery. Do a test-mode run (card `4242 4242 4242 4242`) and check the order lands as paid; send me logs if anything differs.
- Payment methods are controlled in the Stripe Dashboard (the current SDK has no per-request method list); keep cards only until delayed methods are tested. Delayed methods are handled safely in code (only `payment_status = paid` marks paid) but their async paths were not exercised.
- Real email delivery through Resend (adapter unit-tested only), disputes UI beyond flagging, partial-quantity refunds with stock logic, order-link renewal after expiry, rate-limit lockout path, and mobile/screen-reader checks of the new pages are untested. A customer who abandons the payment page keeps the reservation until the 32-minute session expires (released by the Stripe `expired` event or reconcile).
- Orders created while a country is later revoked remain valid; revocation only blocks new orders.
- The cron runs once a day on Vercel Hobby; sessions are normally closed by the `expired` webhook, so this is a backstop.
## Not verified (needs your Supabase project)
- **Nothing was run against your real Supabase database or Storage bucket**: I had no credentials. Untested there: SSL/pooler connection (`POSTGRES_URL` on port 6543), the migration run during Vercel build (it falls back to the pooled URL if the direct host is unreachable), signed direct uploads from the browser, and storage reads/writes. First deploy is the real test; send me the Vercel build/runtime logs if anything fails.
- No automated tests; no 320 px / screen-reader pass of the admin; only the single-product ZIP path was exercised; session expiry, concurrent edits and rate-limit lockout untested.
- Login throttling keys include `x-forwarded-for`.
- Preview deployments share the same database as production unless you create a separate Supabase project/branch for Preview. Do that before real data.
- No MFA recovery codes; lost authenticator = new invite (delete the user row).
- Product safety/traceability fields and variants are not modelled yet.
## Open items for the owner (`PENDING_OWNER` / `PENDING_ADVISER`)
- Seller details (`SELLER_*` variables) for the legal pages and live payments. Photos, prices, weights, materials and stock are entered by the owner in the admin.
- Adviser review of the drafted legal texts; VAT regime, shipping rules and product-safety information (deferred by the owner).
- Stack decided: Supabase + Vercel. Vercel Hobby is non-commercial: plan the move to Pro before selling; confirm the Supabase project region.

## Next stage: `launch`
Readiness review, not go-live: misconfiguration tests, operator guide, backup/restore drill, security headers and rate limits, logging without personal data, alerting for failed payment/fiscal events, real email provider and DNS, legal/consumer texts and GPSR/product checks with advisers, Stripe test-mode smoke tests (success, failure, refund, withdrawal), and the owner/adviser approval record. Needs from the owner: shop identity, approved destinations and carrier rates, adviser sign-off, Stripe test keys, and an email provider.

## Requirements → tests checklist
| Requirement | Status |
| --- | --- |
| IT/EN UI + localized URLs, hidden missing translations | Manual |
| Search/filter/sort, empty state | Manual |
| Demo cart, no payment | Manual |
| SEO metadata / sitemap / robots / JSON-LD | Manual (HTTP) |
| Owner creates item + photos + publish without code | Manual (desktop browser only) |
| Anonymous/non-admin cannot reach admin/export | Manual (curl + browser) |
| Listing pack contents match product, no PII | Manual (single product) |
| Unapproved/unpublished product not offered publicly | Manual |
| Guest checkout, quote, reservation race, webhook idempotency/mismatch, refunds, withdrawal | Automated (15 tests, real Postgres) + manual (fake provider) |
| Stripe test-mode end-to-end | TODO (needs Stripe test keys) |
| Accessibility: automated axe scan (public, checkout, admin) + overflow checks | Done, 0 violations |
| Accessibility: screen reader / keyboard / touch on a real device | TODO (needs a person) |
| Real email through Resend | TODO (needs your domain + one order) |
| Automated test suite | 29 tests (checkout, admin access, publish/stock/destination rules, exports, email adapter) |
