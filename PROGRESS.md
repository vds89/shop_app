# PROGRESS

Stage 1 `start` (storefront) and stage 2 `admin` (owner operations) are implemented locally. Nothing is deployed; no external accounts, live credentials or real payments are used.

## Stage 1 — storefront (done)
- Next.js 16 (App Router) + TypeScript + Tailwind CSS 4.
- Italian (default) and English, stable URLs `/it/...` and `/en/...`; products without a translation are hidden in that locale.
- Home, shop (search, category/availability filter, A→Z/Recent sort), product detail (price, materials, dimensions, weight, availability, lead time, personalization, warnings, shipping/returns summary), story, FAQ, contact, demo cart (browser storage only; checkout button disabled).
- SEO: server-rendered content, canonical, hreflang, OG image, sitemap, robots, Product/Offer JSON-LD (no reviews). Cart and filtered shop URLs are `noindex`. `ALLOW_INDEXING=false` by default.
- Visual design restyled after goodgarms.com/shop (palette, uppercase tracked buttons, marquee hero, 3:4 cards with hover photo swap, filter/sort bar). Fonts: Fraunces + Inter. No assets or copy copied from the reference.

## Stage 2 — admin (done, local)
**Architecture decision:** the brief's default is managed Postgres + managed auth + object storage (e.g. Supabase). Since no external accounts may be created yet, this stage runs on a local SQLite file (Node built-in `node:sqlite`) with local disk uploads. Data access is isolated in `src/lib/db.ts`, `src/data/products.ts`, `src/lib/media.ts` and `src/lib/auth.ts` so these can be swapped for Postgres/Supabase/S3 later. SQLite on local disk is **not** suitable for serverless hosting.

- **Auth:** invite-only (CLI `npm run admin:invite`), scrypt password hashes (12+ chars), TOTP MFA (RFC 6238; implementation checked against the RFC test vector), TOTP replay protection, DB-backed opaque sessions (SHA-256 stored, `HttpOnly`, `SameSite=Strict`, `Secure` in production), 8 h session, login/MFA/invite rate limiting (5 failures / 15 min).
- **Access control:** every admin page and server action calls `requireAdmin()` server-side; route handlers (`/admin/export`, `/media/[id]` for non-public photos) use `adminOrNull()` and answer 404 to anonymous requests. Server Actions also get Next's built-in Origin check. Unpublished/archived products and their photos are never served publicly.
- **Products:** create (draft), edit with inline validation, IT required / EN optional, price stored as integer cents (EUR), publish (needs IT name + description, price, ≥1 photo unless previously published), unpublish, archive/restore, duplicate, delete only never-published drafts with no order references and typed SKU confirmation.
- **Photos:** upload from phone/desktop, ≤8 MB, ≤10 per product, format verified by decoding (not by client MIME), pixel limit, auto-rotate, metadata stripped, re-encoded to JPEG (max 1600×2000), reorder/delete. Only the derivative is stored; **originals are not kept** (see open items).
- **Stock:** on-hand / reserved / free, low-stock cue and threshold, adjustments with required reason and audit trail (cannot go below reserved).
- **Listing pack:** `/admin/export?ids=…` (admin only, ≤20 products, ≤40 MB, `private, no-store`, audit-logged). ZIP: `manifest.json`, `products.csv` (UTF-8 with BOM, all cells quoted, formula-injection neutralised, standard columns), `description-it.txt`, `description-en.txt` when available, `photos/01-main.jpg…`, `channel-checklist.txt`; per-SKU folders for multi-item packs. Never fetches external URLs, contains no order/customer data, publishes nothing. Copy buttons for title/description and a price preview are on the product page.
- **Channels & policy:** channel matrix page (qualitative; fees marked to verify), per-product "active channel" field for one-off stock, destination approval records (default none approved; typing `APPROVO` required; recording only, does not enable purchases).
- **Orders:** empty-state page; `orders`/`order_items` tables exist so referenced products can never be deleted. Order-line snapshots, shipments and margin tracking belong to `checkout`.
- Storefront now reads published products from the DB (pages are dynamic).

## Verified (this session)
- `npx tsc --noEmit`, `npm run lint`, `npm run build`: pass (build prints a Turbopack warning about dynamic filesystem access in `src/lib/db.ts` for the `DATA_DIR` path; harmless).
- Manual end-to-end against the production server: invite → activation with TOTP → login with wrong password rejected → MFA → create product (inline validation errors shown) → publish blocked without photo → non-image upload rejected → real JPEG accepted, stored without EXIF → publish → public page 200 with correct JSON-LD price → ZIP download (correct file list, `application/zip`, `private, no-store`) → stock adjustment (negative rejected, positive recorded) → duplicate → delete-draft (wrong SKU rejected, correct SKU deleted) → unpublish → public 404 → destination approval requires `APPROVO`.
- Anonymous requests: `/admin*` redirect to login, `/admin/export` 404, unknown media 404.

## Not verified / known gaps
- No automated tests yet (unit/e2e/axe). Not run: concurrent-edit conflicts, multi-admin, session expiry, CSRF beyond Next's Origin check, rate-limit lockout path, mobile layout of the admin at 320 px, screen-reader pass of admin, malicious-ZIP/CSV opening in real spreadsheet software.
- The CSV injection guard and ZIP structure for multi-product packs were implemented but only the single-product path was exercised.
- Login throttling keys include `x-forwarded-for`, which is spoofable unless a trusted proxy sets it.
- Originals are not retained (brief asks for private originals + derivatives); needs a private bucket in the managed-storage step.
- No MFA recovery codes or invite email; a lost authenticator requires an operator to re-invite (delete the user row).
- Product-specific safety/traceability fields and variants/SKU children from the brief's data model are not modelled yet.
- Etsy/other channel-specific templates are not built (only the generic pack); no channel is claimed compatible.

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
