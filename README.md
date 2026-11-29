# Bottega Demo — handmade shop (stages 1–2: `start`, `admin`)

Italian/English storefront plus an Italian owner admin, built with Next.js (App Router), TypeScript and Tailwind CSS. Data lives in Postgres (Supabase on Vercel, or a local Postgres for development); photos live in a private Supabase Storage bucket. No payments and no other external services.

## Deploy on Vercel + Supabase

1. In Vercel, import the repo and connect the **Supabase** integration (Storage tab). Create a **private** bucket named `product-media` in the Supabase dashboard (set a 10 MB file size limit on it).
2. Environment variables are added by the integration (`POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, …). Add `SITE_URL` (your public URL) and `ALLOW_INDEXING=false`.
3. Deploy. The `vercel-build` script applies pending migrations (`migrations/*.sql`) before building. Migrations also turn on Row Level Security for every table, so the public Supabase REST API cannot read or write your data.
4. Optional demo content (only works while the products table is empty): `npm run db:seed` with the production variables loaded.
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
npm run db:seed                  # labelled demo products
npm run dev
```

Option B, use your Supabase database: `vercel env pull .env.local` (needs the Vercel CLI and a linked project), then `npm run db:migrate` and `npm run dev`. Be careful: this is the same database as production.

Open **http://localhost:3000** (redirects to `/it`; English is at `/en`). Without `SUPABASE_*` variables photos are stored on local disk (`./data/storage`, development only); in production they require Supabase Storage.

Production check: `npm run build; npm run start` (set `ALLOW_LOCAL_STORAGE=1` if you run it locally without Supabase).

## Admin (owner area)

Invite-only, password + authenticator-app (TOTP) sign-in at **/admin**. Create an invite with `npm run admin:invite -- you@example.com` (uses whichever database your environment points to; the link is printed in the terminal, no email is sent, valid 48 h, single use).

What you can do: create/edit products (IT required, EN optional), upload and reorder photos (phone or desktop; originals stay private, the site serves a cleaned copy), publish / unpublish / archive / duplicate, delete never-published drafts, adjust stock with an audit trail, download a listing pack (ZIP), review the channel matrix and record destination approvals (recording only: nothing becomes purchasable).

## Checks

```powershell
npm run lint
npx tsc --noEmit
npm run build
```

## Configuration

See `.env.example`.

- `SITE_URL` — public base URL used in canonical links, sitemap and JSON-LD.
- `ALLOW_INDEXING` — `false` by default: every page is `noindex` and `robots.txt` disallows all. Set to `true` only after the owner approves a production launch with real data.

## Structure

- `migrations/` — SQL schema (applied in order by `npm run db:migrate`).
- `scripts/` — `migrate`, `seed`, `invite`, `local-db`.
- `src/lib/db.ts` — Postgres pool and query helpers; `storage.ts` — Supabase Storage (or local disk in dev); `auth.ts`, `media.ts`, `listing.ts`.
- `src/data/products.ts` — product queries; `src/data/seed.ts` — labelled demo products.
- `src/app/[locale]/…` — storefront; `src/app/admin/…` — owner area; `src/app/media/[id]` — photo delivery; `src/app/placeholder/…` — generated placeholder photos.
