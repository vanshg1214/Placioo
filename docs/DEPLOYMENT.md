# Deploying Placioo

Placioo is a Next.js app with Supabase for accounts, data and files. Vercel is
the recommended host. Share links, QR codes, embeds and AR only work for other
people once the app runs on a public **https** address.

## 1. Supabase

1. Create a project at supabase.com (pick the region closest to your users).
2. SQL editor: run every file in `supabase/migrations/` **in order**, 000001 to 000009.
3. Authentication → URL configuration:
   - Site URL: your live address, e.g. `https://placioo.vercel.app`
   - Redirect URLs: add `https://<your address>/auth/callback` and `https://<your address>/auth/confirm`
4. Project settings → API: copy the **Project URL** and the **anon public** key.
5. After your first sign-up, make yourself admin (see `docs/AUTH-SETUP.md`).

## 2. Vercel

Either connect the GitHub repository (Vercel → Add New → Project → import it;
every push then deploys), or deploy from this folder with `vercel` / `vercel --prod`.

Environment variables (Project → Settings → Environment Variables, for Production and Preview):

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_DATA_BACKEND` | `supabase` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon public key |
| `NEXT_PUBLIC_SITE_URL` | Your live address, e.g. `https://placioo.vercel.app` |
| `ANTHROPIC_API_KEY` | From console.anthropic.com (server-only, never `NEXT_PUBLIC_`) |

Optional: `NEXT_PUBLIC_AUTH_GOOGLE`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (see `.env.example`).

`NEXT_PUBLIC_*` values are built into the app: after changing one, redeploy.

Framework preset: Next.js (detected automatically). Build command and output: defaults.

## 3. Check on real devices

- Sign up, create a brand, add a collection, upload a model, set it Active, then Share → Create links.
- Open a product link on an **Android** phone (Chrome): "View in your room" should open Google's AR viewer.
- Open it on an **iPhone** (Safari): it should open AR Quick Look.
- Scan the QR code from a computer screen.
- Paste the 3D viewer and AR button embed codes into a test page on another site.
- Check a product with a known real size (e.g. 2 cm) appears at that size in AR.
