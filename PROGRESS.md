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

## Not verified (needs your Supabase project)
- **Nothing was run against your real Supabase database or Storage bucket**: I had no credentials. Untested there: SSL/pooler connection (`POSTGRES_URL` on port 6543), the migration run during Vercel build (it falls back to the pooled URL if the direct host is unreachable), signed direct uploads from the browser, and storage reads/writes. First deploy is the real test; send me the Vercel build/runtime logs if anything fails.
- No automated tests; no 320 px / screen-reader pass of the admin; only the single-product ZIP path was exercised; session expiry, concurrent edits and rate-limit lockout untested.
- Login throttling keys include `x-forwarded-for`.
- Preview deployments share the same database as production unless you create a separate Supabase project/branch for Preview. Do that before real data.
- No MFA recovery codes; lost authenticator = new invite (delete the user row).
- Product safety/traceability fields and variants are not modelled yet.
## Open items for the owner (`PENDING_OWNER` / `PENDING_ADVISER`)
- Shop name, real categories, photos, prices, weights, materials, stock.
- Legal/privacy/terms/returns text, VAT regime, shipping rules, product-safety information (advisers).
- Decide managed stack (Supabase EU region vs another Postgres + object storage) and commercial hosting (Vercel Pro if Vercel); re-check pricing/terms at that time.

## Next stage: `checkout`
Sandbox-only Stripe Checkout, server-validated quotes, inventory reservation with last-item race tests, order records with immutable line snapshots, webhooks (signature, dedupe, replay), email adapter (fake locally), guest order lookup, withdrawal flow, fiscal work queue. Needs from owner: approved destinations and carrier rates, Stripe sandbox keys (when they choose to create the account), accountant input on the fiscal decision matrix.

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
| Accessibility audit (public + admin), 320 px admin | TODO |
| Automated test suite | TODO |
