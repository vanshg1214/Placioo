# Placioo

Upload 3D models, tune them in a web 3D editor, generate real WebAR experiences and publish branded product-catalog websites — from one dashboard.

> **Status:** All 5 phases implemented (Foundation, Products & Models, 3D Editor, AR Experiences, Catalog Builder & Publishing), plus Phase 6: complete sign-in (Google, cross-device email links, CAPTCHA), account tracking and the admin panel.
> **Setting up auth for production:** follow [`docs/AUTH-SETUP.md`](docs/AUTH-SETUP.md) step by step.
> See [`docs/PLAN.md`](docs/PLAN.md) for the architecture and [`docs/PHASES.md`](docs/PHASES.md) for the delivery plan.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui (Base UI) · Supabase (Auth, Postgres, Storage) · TanStack Query · React Hook Form + Zod · Vitest.

## Getting started

```bash
npm install
cp .env.example .env.local     # optional — see "Backends" below
npm run dev                    # http://localhost:3000
```

### Backends

The data layer is abstracted (`src/lib/data`). UI code never imports Supabase directly.

| Mode | When | Notes |
|---|---|---|
| **Local** | No Supabase keys set | Browser-only (`localStorage`). Zero setup, great for development. **Not secure, not shared.** A "Local dev mode" badge is shown in the app. |
| **Supabase** | `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` set | Real auth, Postgres, Row Level Security. |

Force a mode with `NEXT_PUBLIC_DATA_BACKEND=local|supabase`.

### Setting up Supabase

1. Create a Supabase project.
2. Run the SQL in `supabase/migrations/` in order — `…000001_core_foundation.sql`, `…000002_products_and_storage.sql` (private `originals` and `derived` buckets), `…000003_editor_appearance.sql` (saved editor state and presets), `…000004_ar_experiences.sql` (AR settings and AR files), `…000005_catalog_and_publishing.sql` (draft catalog configs, `published_sites`, `published` bucket, and `get_published_site` RPC) `…000006_accounts_tracking_admin.sql` (profile tracking, activity log, suspension, takedowns, admin functions), `…000007_ai_usage.sql` (monthly AI allowance) `…000008_share_and_embed.sql` (iPhone AR files in public storage) `…000009_brands.sql` (brands own the link addresses; collections belong to a brand) `…000010_brand_website.sql` (each brand's website settings) `…000011_client_delivery.sql` (private client delivery pages) and `…000012_analytics_and_domains.sql` (product analytics and custom domains) — in the SQL editor, or with `supabase db push`. **All twelve are required** by this version of the app. Then make yourself admin (see `docs/AUTH-SETUP.md`).
3. Auth → URL configuration: set **Site URL** to your app origin and add `<origin>/auth/callback` to **Redirect URLs** (needed for email confirmation and password reset).
4. Put the project URL and anon key in `.env.local`.

> The app never needs the Supabase service-role key. Deploying: see `docs/DEPLOYMENT.md`.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest) |
| `npm run test:db` | Database tests: all migrations on PGlite, then RLS, tracking, suspension and admin rules |

## Project layout

```
src/
  app/            Routes: (auth), (dashboard), auth/callback, proxy.ts
  components/     ui/ (primitives) · layout/ · auth/ · dashboard/ · projects/ · settings/ · providers/
  hooks/          React Query hooks
  lib/
    data/         Backend interfaces + supabase/ and local/ implementations
    supabase/     Browser/server clients, proxy session helper, error mapping
    schemas/      Zod schemas (shared by forms and data layer)
    utils/        slug, redirect safety, formatting
  types/          Domain types
supabase/migrations/   SQL (tables, RLS, triggers)
tests/unit/            Vitest suites
docs/                  Plan, phases, decisions
```

## Phase 6 checklist — sign-in, tracking, admin

- [x] Email links (confirm, reset) verified server-side at `/auth/confirm` with `token_hash`: they work on any device
- [x] Continue with Google (hidden until `NEXT_PUBLIC_AUTH_GOOGLE=true`); cancelled/failed Google sign-in explained on the login page
- [x] "Resend confirmation email" (60 s cooldown) after sign-up and when signing in unconfirmed
- [x] Terms + privacy acceptance at sign-up (recorded on the profile); optional company name; placeholder `/terms` and `/privacy` pages (**replace before launch**)
- [x] Optional Cloudflare Turnstile CAPTCHA on sign-up, sign-in, reset and resend (verified by Supabase)
- [x] Profiles track email, company, role, status, provider, terms, last sign-in; users can edit only name/avatar/company (column grants)
- [x] `audit_events` written by database triggers for sign-ups, sign-ins, projects, products, models, AR and publishing
- [x] Suspension enforced in the database (restrictive RLS on every table and bucket; public sites go offline); suspended users see why
- [x] Admin panel `/admin`: overview with sign-ups chart, users (search, filter, sort, CSV export), user detail, websites, activity feed, admin log
- [x] Admin actions: suspend/reactivate (reason), make/remove admin, take down/restore websites (reason); all logged; admins can't change themselves
- [x] 51 database checks (`npm run test:db`), 274 unit tests, `tsc`, `eslint`, `next build` green; admin and auth flows clicked through in local mode

## Phase 2 checklist

- [x] Drag-and-drop or browse upload of GLB/GLTF, multiple files, sequential queue with per-file progress and retry
- [x] Validation before upload: format/magic bytes, size, triangles, texture size, units/scale, unsupported extensions, external files; plain-language errors
- [x] Quality advice: heavy meshes/textures, Quick Look (iOS) fidelity risks
- [x] Auto-generated thumbnail and interactive 3D preview (`<model-viewer>`)
- [x] Products: name, description, category, price + currency, status, AR toggle, photo gallery
- [x] Search, status and category filters; category manager
- [x] Replace model (old file deleted only after the new one is saved); delete with full storage cleanup (product and project)
- [x] Duplicate project copies products, models and photos
- [x] Cross-project 3D Models library; real model counts and cover images on projects
- [x] Local mode keeps files in IndexedDB; unit tests cover validation and the local repositories

## Phase 1 checklist

- [x] Next.js + Tailwind + shadcn scaffold, Poppins design system (white canvas, indigo primary, coral AR accent)
- [x] Data-layer abstraction with local dev fallback and Supabase implementation
- [x] Sign up, sign in, sign out, forgot/update password, protected routes, open-redirect-safe `next`
- [x] Dashboard shell: responsive sidebar/drawer, overview stats, activity feed, first-run onboarding
- [x] Project create / rename / duplicate / delete with confirmation, search and status filter
- [x] Project workspace (overview + settings); later tabs shown as disabled with their phase
- [x] Account settings: profile and password
- [x] SQL migration: profiles, projects, activity log, RLS, slug trigger, duplicate RPC
- [x] 43 unit tests, `tsc`, `eslint`, `next build` green
- [x] Browser-verified in local mode: register → create → duplicate → rename → delete → sign out → guard → sign in

### Not yet verified (be aware)

- **Phase 6 against real Supabase:** the SQL passed 51 checks on PGlite with stand-ins for Supabase's `auth`/`storage` schemas, and the UI was clicked through in local mode, but Google sign-in, real emails, CAPTCHA and the migration on a live Supabase project have not been run. The Supabase project in `.env.local` no longer exists (its host doesn't resolve). Follow `docs/AUTH-SETUP.md` §9 once a project exists.

- **Real AR on real phones has not been tested** (Android and iPhone). The export, checklist and viewer are unit-tested and run in a desktop browser, but only a phone can confirm AR actually launches. It needs an HTTPS address your phone can open (your deployed site or a tunnel); localhost won't work. Customers get a stable public AR link when publishing arrives in Phase 5.

- **Phase 2 in a real browser and on Supabase:** the upload UI, thumbnail rendering and 3D preview have only been type-checked and built, not clicked through; the Phase 2 SQL (RLS, storage policies, `duplicate_project` v2) has never run against a live database.

- **Supabase mode has not been exercised against a live project** (no credentials were available). The adapter type-checks and mirrors the tested local adapter, but the SQL migration and RLS policies still need a run against a real database. Do this first when credentials exist.
- **Real-device AR spike (Plan §M0)** is deferred to the start of Phase 3/4 — it needs a phone and the model pipeline.
- Mobile layout was implemented but only desktop was visually checked.
