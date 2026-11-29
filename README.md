# Bottega Demo — handmade shop (stages 1–2: `start`, `admin`)

Italian/English storefront plus an Italian owner admin, built with Next.js (App Router), TypeScript and Tailwind CSS.
Local only: a SQLite file (`data/shop.db`, created on first run and seeded with labelled demo products), no payments, no external services or accounts.

## Run locally

Requires Node.js 20.9+ (tested with Node 26) and npm.

```powershell
npm install
npm run dev
```

Then open **http://localhost:3000** (redirects to `/it`; English is at `/en`).

Production check: `npm run build; npm run start` (same URL).

## Admin (owner area)

The admin is invite-only with password + authenticator-app (TOTP) sign-in. Create your first invite while the site is running (or after it has started once):

```powershell
npm run admin:invite -- you@example.com
```

Open the printed link (valid 48 h, single use), scan the QR code with an authenticator app, set a password (12+ characters), then sign in at **http://localhost:3000/admin**. The link is printed in the terminal only; no email is sent.

What you can do: create/edit products (IT required, EN optional), upload and reorder photos (phone or desktop), publish / unpublish / archive / duplicate, delete never-published drafts, adjust stock with an audit trail, download a listing pack (ZIP) for one or several products, review the channel matrix and record destination approvals (recording only: nothing becomes purchasable).

Data and uploads live in `./data` (git-ignored). Delete that folder to reset to the demo products.

## Checks

```powershell
npm run lint
npx tsc --noEmit
npm run build
```

## Configuration

Copy `.env.example` to `.env.local` if needed.

- `SITE_URL` — public base URL used in canonical links, sitemap and JSON-LD.
- `ALLOW_INDEXING` — `false` by default: every page is `noindex` and `robots.txt` disallows all. Set to `true` only after the owner approves a production launch with real data.

## Structure

- `src/lib/i18n.ts` — locales, UI strings (it/en), price formatting.
- `src/data/products.ts` — synthetic demo products (per-locale copy; one product is Italian-only on purpose, so it is hidden in English).
- `src/app/[locale]/…` — home, `shop`, `product/[slug]`, `story`, `faq`, `contact`, `cart`.
- `src/app/placeholder/[slug]/[n]` — generated placeholder "photos" (SVG, labelled).
- `src/app/sitemap.ts`, `src/app/robots.ts` — SEO.
