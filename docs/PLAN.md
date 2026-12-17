# Placioo — Architecture & Development Plan

Status: **PROPOSED — awaiting approval before any code is written.**
Repo state at planning time: empty (greenfield). Node 24, npm 11, git 2.52, Windows 11.

---

## 0. AR engineering principles (these drive the architecture)

These are the facts about WebAR that shape every decision below. Most "AR platforms" fail because they ignore them.

### 0.1 Three different renderers, three different lighting worlds

| Context | Renderer | Who controls light |
|---|---|---|
| Studio editor viewport | Three.js / R3F | Us (full control: lights, HDRI, shadows, tone mapping) |
| Web 3D viewer (catalog, AR preview page) | `<model-viewer>` (Three.js inside) | Us, but limited to: `environment-image`, `skybox-image`, `exposure`, `shadow-intensity`, `shadow-softness`, tone mapping |
| **Real AR session** (Scene Viewer / Quick Look / WebXR) | Google / Apple / browser native | **The device.** Custom lights, HDRIs, background and ground plane from our editor are ignored. The OS estimates real-world light from the camera feed |

Consequences:
1. **The editor's lighting rig only affects the web viewer, never native AR.** The UI must say so. We never promise parity.
2. **What *does* survive into AR is the model itself**: geometry, scale, PBR materials, textures, emissive, alpha mode. So AR quality = **material/texture quality + correct real-world scale + a lean file**, not lighting.
3. Therefore the editor has two kinds of edits, stored differently:
   - **Look edits (viewer-only):** lights, HDRI, exposure, shadows, background, camera. Saved as config JSON; applied at runtime in the web viewer only.
   - **Asset edits (AR-affecting):** material overrides (base color, roughness, metalness, emissive, opacity), transform/scale/pivot. These must be **baked into an AR export GLB**, otherwise AR shows the untouched original.
4. Publishing therefore produces a **derived "AR-ready GLB"** (original + baked asset edits) in addition to the viewer config. Originals are never modified.

### 0.2 Material & finish fidelity

- PBR metallic-roughness only. Base color must be sRGB; normal/ORM maps linear. Wrong color-space on upload is the #1 cause of "looks washed out in AR".
- Metals look black without an environment. In AR the OS supplies reflections; in the web viewer we **must** supply a neutral HDRI (`environment-image="neutral"` or our own) or metals/glossy finishes look dead. Default every viewer to a good IBL.
- **Tone-mapping parity:** `model-viewer` uses Khronos PBR Neutral tone mapping by default. The editor viewport will use `THREE.NeutralToneMapping` too so colors seen while editing match the published web viewer. (Editor "cinematic" ACES option can exist but is flagged "not what the published viewer uses".)
- Respect glTF extensions we can support everywhere: `KHR_materials_emissive_strength`, `_clearcoat`, `_sheen`, `_transmission`, `_ior`, `_volume`. **Caveat:** Quick Look (USDZ) and Scene Viewer support only a subset (transmission and clearcoat are weak/absent). The material editor will show a per-property "AR support" badge, and the validator will warn.
- Texture budget for AR: ≤2048² (mobile), power-of-two preferred, JPEG for base color/ORM, PNG only when alpha needed. Later: KTX2/Basis for the web viewer, **but Scene Viewer and Quick Look do not reliably take KTX2 → AR export keeps JPEG/PNG textures**, web viewer can use the compressed variant. This is why `optimized_file_url` and `ar_file_url` are separate columns.

### 0.3 Scale, units, placement

- glTF units are **meters**. A sofa authored at 100× scale appears building-sized in AR. We must (a) read the bounding box on upload, (b) show real-world dimensions in the editor ("1.82 m × 0.84 m × 0.91 m"), (c) offer "set real-world size" which bakes scale, (d) warn on implausible sizes.
- `ar-scale="fixed"` (true size, no pinch) is the correct default for furniture/products where size matters; `auto` (pinch-to-scale) for decor/toys. Quick Look honors fixed via `allowsContentScaling=0`.
- `ar-placement`: `floor` (default) or `wall` (art, frames, TV). Pivot/origin must sit at the model's base-center for floor placement or objects float/sink. "Center & ground model" tool bakes this.
- Model-viewer shadow in AR: Scene Viewer renders its own contact shadow; Quick Look has `ar-modes` + `shadow-intensity` effect. No custom control.

### 0.4 Platform AR matrix (the honest compatibility story)

| Platform | Mechanism | Needs | Notes |
|---|---|---|---|
| Android Chrome | WebXR (`webxr`) → fallback **Scene Viewer** | HTTPS, GLB, ARCore device | `ar-modes="webxr scene-viewer quick-look"`. Scene Viewer fetches the GLB **itself**, so URL must be **publicly reachable with CORS and correct content-type** — signed/private URLs expire or fail |
| iOS Safari | **Quick Look** (USDZ). WebXR not available on iOS Safari | USDZ file | model-viewer can generate USDZ at runtime from GLB (limits: no Draco, no KTX2, weaker materials). Plan: runtime generation in MVP, optional pre-baked USDZ upload as `ios_src`, server-side USDZ later |
| Desktop | None | – | 3D viewer + **QR code** "scan to view in AR on phone" fallback. Required, not optional |
| In-app browsers (Instagram/FB webviews) | Often broken | – | Detect and show "open in Safari/Chrome" message |
| Android w/o ARCore, old iOS | Unsupported | – | `model-viewer` `ar-status` + `canActivateAR` drive clear error UI |

Public asset requirements: HTTPS, `Content-Type: model/gltf-binary` (GLB) / `model/vnd.usdz+zip` (USDZ), `Access-Control-Allow-Origin`, no auth. → **Published assets live in a public bucket**; originals stay private.

Budget (enforced by validator, warnings then hard limit): GLB ≤ ~15 MB recommended for AR (hard cap 50 MB for upload), ≤ ~100k triangles recommended, ≤ 2048² textures.

### 0.5 What we deliberately will not do
- No fake AR UI. AR is launched only through `model-viewer`'s real activation. Desktop gets QR + 3D fallback.
- No claim of identical lighting editor ↔ AR. The AR Preview screen says what is simulated vs. real.

---

## 1. Architecture overview

```
Next.js 15 App Router (Vercel)
 ├─ (marketing)       landing / login / signup / reset
 ├─ (dashboard)       auth-protected studio  ── Supabase SSR auth (cookies, middleware)
 │    projects → products → editor / AR / catalog builder / publish
 └─ store/[slug]      PUBLIC dynamic catalog renderer (one app, template chosen from data)
         └─ reads published snapshot via RLS-safe RPC (anon key, no service role)

Data access layer (repositories, interface-first)
 ├─ supabase adapter   (production)
 └─ local adapter      (dev fallback: IndexedDB for files + JSON, local "auth")

Supabase: Auth · Postgres (RLS) · Storage (private originals / public published) 
```

### Key design decisions

1. **Draft vs. published snapshot.** Editing writes to *draft* tables. **Publish** copies an immutable snapshot (catalog config, selected products, per-product viewer config, AR config, asset URLs) into `published_sites.snapshot jsonb` and copies the AR-ready GLB into the public bucket. The public site reads only the snapshot. This gives: draft/published separation, safe public access, instant rollback, no accidental live changes, and "Preview" in the builder reads draft live.
2. **Three-layer model state (explicit in schema and code):**
   - *Original* — `model_assets.original_path`, private, immutable.
   - *Editor configuration* — `appearance_configs.configuration_json` (versioned, Zod-validated).
   - *Published viewer configuration* — frozen copy inside the snapshot.
3. **Config is data, templates are code.** Three templates are React component sets that consume one `CatalogConfig` schema (theme tokens → CSS variables; layout → ordered section list). Adding a template = adding a registry entry.
4. **Public data access without service role:** a `SECURITY DEFINER` Postgres function `get_published_site(slug)` returns the snapshot JSON for published rows only. Anon role has `EXECUTE` on it and nothing else. Service-role key is used **only** in server-side code (unpublish cleanup, storage cleanup jobs), never imported in client bundles.
5. **Editor state:** Zustand store + `zundo` temporal middleware for undo/redo. Slider drags are coalesced into one history entry. Autosave debounced (800 ms) with explicit "Saved / Saving / Unsaved" indicator; explicit Save also available.
6. **Material override model:** never mutate the loaded glTF's original materials. Store `{ materialKey: { baseColor, roughness, metalness, emissive, emissiveIntensity, opacity, visible } }` keyed by stable material identity (glTF material **name + index**). Apply on a cloned material instance at runtime; "Reset to original" = delete the override. Keep an "original snapshot" per material for reset/diff.
7. **AR export (bake) pipeline:** `@gltf-transform/core` applies overrides + transform to a copy → validates → uploads as `ar_file`. Runs **in a Next.js route handler / Node runtime** (not edge). Draco/meshopt/KTX2 stages are pluggable later (Vercel function size/time limits → offload heavy work to a worker/queue in phase 2).
8. **Editor vs. preview renderer:** Editing uses R3F + TransformControls. "Preview" and "AR Preview" use `<model-viewer>` with the exact published attributes, so what you preview is what you ship to the web.
9. **Repository abstraction** (`src/lib/data/*`): UI never imports Supabase directly. Local adapter = IndexedDB (files) + a small JSON store, with a mock auth provider. Clearly documented as dev-only; public `/store/[slug]` works in local mode in the same browser only.
10. **Security:** RLS on every table; ownership via `projects.user_id = auth.uid()` (child tables check through project join, with security-definer helper `owns_project(uuid)` to keep policies cheap). Storage policies path-scoped: `{user_id}/{project_id}/...`. Zod validation on every server action. Upload MIME + magic bytes (`glTF` header) check server-side as well as client.

---

## 2. Folder structure

```
ARxAI/
├─ docs/
│   ├─ PLAN.md               ← this file (living checklist at §9)
│   ├─ DECISIONS.md          ← ADR-style log
│   └─ AR-COMPATIBILITY.md   ← device/limits matrix
├─ supabase/
│   ├─ migrations/           ← SQL migrations (0001_core.sql, 0002_rls.sql, 0003_storage.sql, …)
│   ├─ seed.sql
│   └─ config.toml
├─ public/
│   └─ hdri/                 ← bundled neutral/studio/etc. environment maps (small .hdr/.jpg)
├─ src/
│   ├─ app/
│   │   ├─ (auth)/login | signup | reset-password | update-password
│   │   ├─ (dashboard)/
│   │   │   ├─ layout.tsx                 sidebar + topbar
│   │   │   ├─ overview/ | projects/ | models/ | catalog/ | published/ | settings/
│   │   │   └─ projects/[projectId]/
│   │   │        ├─ page.tsx (overview) | products/ | ar/ | catalog/ | settings/
│   │   │        └─ editor/[productId]/page.tsx     ← full-screen dark editor
│   │   ├─ store/[slug]/                  ← PUBLIC renderer
│   │   │    page.tsx | products/page.tsx | products/[productSlug]/page.tsx | about | contact
│   │   ├─ api/
│   │   │    ar-export/route.ts  | publish/route.ts | assets/validate/route.ts
│   │   └─ auth/callback/route.ts
│   ├─ components/
│   │   ├─ ui/                  shadcn primitives
│   │   ├─ layout/              Sidebar, Topbar, PageHeader, EmptyState
│   │   ├─ projects/ products/ upload/
│   │   ├─ editor/
│   │   │    Viewport/ (Canvas, Grid, Ground, Lights, Env, Camera, Gizmo)
│   │   │    panels/ (Hierarchy, Transform, Lighting, Environment, Materials, Camera, Presets)
│   │   │    Toolbar.tsx
│   │   ├─ ar/                  ModelViewerEl, ArPreview, DeviceSupport, QrFallback, ArSettingsForm
│   │   └─ catalog/
│   │        builder/ (TemplatePicker, ProductSelector, ThemePanel, TypographyPanel,
│   │                  SectionsPanel, BrandingPanel, DevicePreviewFrame, PublishDialog)
│   │        templates/ minimal/ luxury/ bold/   (each: Header, Hero, Cards, Detail, Footer…)
│   │        shared/ (ProductViewer, ArButton, SearchFilterSort, ThemeProvider)
│   ├─ lib/
│   │   ├─ data/                repositories: projects, products, assets, configs, catalog, publish
│   │   │    supabase/ | local/ | index.ts (selects adapter by env)
│   │   ├─ supabase/            browser.ts, server.ts, middleware.ts (anon only)
│   │   ├─ three/               loaders (GLTF+Draco+Meshopt+KTX2), dispose.ts, materials.ts,
│   │   │                       bounds.ts, thumbnail.ts, tonemapping.ts
│   │   ├─ gltf/                validate.ts (khronos validator), stats.ts, bake.ts (gltf-transform)
│   │   ├─ schemas/             zod: appearance, lighting, environment, camera, ar, catalog, theme
│   │   ├─ presets/             lighting/environment presets, theme presets, template registry
│   │   └─ utils/               slugify, format, debounce, device-detect
│   ├─ stores/                  editorStore.ts (zustand+zundo), builderStore.ts
│   ├─ hooks/
│   └─ types/
├─ tests/
│   ├─ unit/ (vitest)           schemas, bake, slugs, presets
│   └─ e2e/ (playwright)        the 20-step Definition-of-Done script
├─ .env.example
└─ package.json
```

---

## 3. Database schema (improved)

Improvements over the suggested schema: `owner` denormalized for fast RLS, **separate original/viewer/AR file columns**, versioned configs, category as a table, product images as a table, publish **snapshot**, activity log, per-project slug uniqueness vs. global store slug uniqueness.

```sql
profiles(id uuid pk → auth.users, full_name, avatar_url, created_at)

projects(id, user_id → profiles, name, slug text, description, thumbnail_path,
         status text check in ('draft','published'), created_at, updated_at)
  unique(user_id, slug)

categories(id, project_id, name, sort_order)   unique(project_id, name)

products(id, project_id, category_id null, name, slug, description, price numeric null,
         currency text default 'USD', thumbnail_path, model_asset_id null,
         is_active bool, ar_enabled bool, status check in ('draft','active','archived'),
         metadata jsonb default '{}', sort_order, created_at, updated_at)
  unique(project_id, slug)

product_images(id, product_id, path, alt, sort_order, created_at)

model_assets(id, project_id, product_id, 
             original_path,      -- private bucket, immutable
             viewer_path null,   -- optimized web variant (Draco/KTX2 later)
             ar_path null,       -- baked AR-ready GLB (public bucket after publish)
             usdz_path null,     -- optional pre-baked iOS
             format ('glb'|'gltf'), file_size, 
             stats jsonb,        -- tris, verts, materials, textures, bbox, maxTextureSize
             validation jsonb,   -- validator report (errors/warnings)
             created_at)

appearance_configs(id, product_id, name, configuration_json jsonb,
                   schema_version int, is_default bool, created_at, updated_at)
  unique partial index: one default per product

lighting_presets(id, project_id, name, configuration_json, is_builtin bool, created_at)

ar_configs(id, product_id unique, configuration_json,   -- ar_modes, ar_scale, placement,
           created_at, updated_at)                      -- ios/android toggles, poster, etc.

catalog_configs(id, project_id unique, template_id, theme_json, layout_json,
                branding_json, selected_products uuid[] / jsonb ordered, 
                created_at, updated_at)

published_sites(id, project_id unique, slug text UNIQUE global, is_published,
                snapshot jsonb, snapshot_version int, published_at, created_at)
                -- future: custom_domain text unique null, domain_verified_at

activity_log(id, user_id, project_id null, action, entity, entity_id, meta jsonb, created_at)
```

Indexes: all FKs; `products(project_id, is_active)`; `published_sites(slug) where is_published`; `projects(user_id, updated_at desc)`; GIN on `products.metadata` only if filtering needs it.

**RLS:** enabled on all tables. Policy pattern: `using (owns_project(project_id))` / for `projects`: `user_id = auth.uid()`. `published_sites` has **no anon SELECT**; anon reads only through `get_published_site(slug)` RPC. `updated_at` triggers. Unique slug generation + reserved slug list (`admin`, `api`, `store`…).

**Storage buckets**
- `originals` (private): `{user_id}/{project_id}/{asset_id}/original.glb`
- `derived` (private): viewer/ar variants, thumbnails while drafting
- `published` (**public**, read-only to anon): `{site_id}/{product_id}/model.glb | model.usdz | poster.jpg`, brand assets (logo/favicon)
- Policies: owners write under their own prefix; anon read only `published`. Delete product → delete storage objects (server-side cleanup, in a transaction-ish order with retry log).

---

## 4. Core component breakdown

| Area | Key pieces | Notes |
|---|---|---|
| Auth | Supabase SSR clients, middleware route guard, forms (RHF+Zod) | Email/password + reset flow |
| Dashboard shell | Sidebar, Topbar, PageHeader, onboarding checklist, EmptyState | Light theme |
| Projects | ProjectCard, CreateProjectDialog, Rename/Duplicate/Delete dialogs | Duplicate deep-copies products+configs, **copies storage objects** |
| Upload | DropZone, UploadQueue, per-file progress (XHR/TUS), validator step, thumbnail step | Never inserts the product row until validation passes |
| Validation | magic-byte check, size cap, `gltf-validator` (WASM, worker), stats (tris/tex/bbox), warnings | `.gltf` w/ external files → require multi-file drop, repacked to GLB client-side |
| Thumbnails | Offscreen R3F render → PNG (neutral studio) → upload | Re-generated on save in editor (optional) |
| Editor viewport | Canvas, OrbitControls, TransformControls gizmo, Grid, ShadowCatcher, light helpers, Environment, Fit/Center | Dark theme; on-demand `frameloop="demand"` for perf |
| Editor panels | Hierarchy (scene graph tree, visibility toggle), Transform, Lighting (list + add/remove), Environment, Materials (select by mesh/material), Camera (+ presets), Presets | One Zustand slice each |
| Persistence | `useAutosave`, config diff, versioned Zod parse with migration | Corrupt config → fallback to defaults + banner (never silent) |
| AR module | `<model-viewer>` wrapper (SSR-safe, dynamic import), device detection, QR fallback, AR settings, AR checklist (size/tris/scale warnings) | Real activation only |
| Catalog builder | TemplatePicker, ProductSelector (+ drag-reorder), SectionsPanel (toggle/reorder), ThemePanel, TypographyPanel, ComponentsPanel, BrandingPanel, DevicePreviewFrame | Preview = real templates rendered in an iframe-sized container from draft config via same renderer |
| Templates ×3 | **Minimal Modern**, **Premium Luxury**, **Creative Bold** — structurally different (see §6) | Same `CatalogRenderer` contract |
| Publishing | PublishDialog (slug check, confirm), `/api/publish` (snapshot + asset copy + AR bake), unpublish, copy URL | |
| Public store | `store/[slug]` server components + client ProductViewer | ISR/`revalidateTag` on publish |

---

## 5. Dependencies (kept minimal)

Runtime: `next`, `react`, `react-dom`, `typescript`, `tailwindcss`, shadcn deps (`class-variance-authority`, `clsx`, `tailwind-merge`, Radix via shadcn), `lucide-react`, `three`, `@react-three/fiber`, `@react-three/drei`, `zustand`, `zundo`, `@google/model-viewer`, `@supabase/supabase-js`, `@supabase/ssr`, `zod`, `react-hook-form`, `@hookform/resolvers`, `sonner` (toasts), `@dnd-kit/core` + `sortable` (reorder), `qrcode` (AR desktop fallback), `idb` (local adapter).
Server/dev: `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions` (bake; Draco/meshopt later), `gltf-validator` (Khronos), `vitest`, `@playwright/test`, `eslint`.
Deferred: `draco3d`/`meshoptimizer`, `ktx-parse`/KTX2 toolchain, `sharp`.
I will verify the **current stable** versions with `npm view` at scaffold time and pin them (Next 15 vs 16, Tailwind 4, React 19, three r17x ↔ R3F 9 ↔ drei 10 compatibility is the main one to check).

---

## 6. Catalog templates — how they differ structurally

| | Minimal Modern | Premium Luxury | Creative Bold |
|---|---|---|---|
| Header | Slim, centered logo, text nav | Transparent over hero, serif logotype, hamburger overlay | Chunky sticky bar, pill nav, marquee strip |
| Hero | Split: large image + quiet text | Full-bleed, slow fade, subtle parallax | Oversized type, color blocks, rotating live 3D model |
| Product grid | 3–4 col airy cards, image-first | 2-col large editorial cards, hover reveal | Mixed-size bento/offset grid, tilt/hover-flip cards |
| Detail page | Gallery left, info right, 3D tab | Immersive full-height 3D viewer + side drawer | 3D stage with color-swatch driven backdrop, sticky buy bar |
| Motion | Minimal fades | Refined slow transitions | Springy, playful |
| Fonts (defaults) | Inter / system | Serif display + light sans | Heavy display + grotesk |

Shared contract: every template receives `{ site, products, theme, layout, branding }` and must implement Header, Hero, FeaturedProducts, Categories, Collection, PromoBanner, BrandIntro, Footer, ProductCard, ProductList, ProductDetail. Theme tokens are CSS variables (`--c-primary`, `--radius-btn`, `--space-section`, `--grid-cols`…), so customization updates live without re-render of the template tree.

Performance rule for catalogs: product cards show a **poster image**, not a live WebGL canvas. A `<model-viewer>` is mounted lazily (IntersectionObserver / click "View in 3D") to avoid 20 WebGL contexts on mobile. On the detail page one live viewer. Hero-3D is a single instance.

---

## 7. Milestones (each ends with `tsc`, lint, `next build`, and a manual + automated check before moving on)

### M0 — Plan sign-off & foundation spike (≈1 day)
- Approve this plan; resolve §10 questions.
- **Spike (risk burn-down, throwaway):** load a GLB in R3F **and** model-viewer with identical tone mapping/HDRI, confirm visual parity; confirm `gltf-transform` bake runs in a Node route handler; confirm Supabase public-bucket GLB opens in Scene Viewer on a real Android phone and Quick Look on a real iPhone (via HTTPS tunnel/Vercel preview).
- Exit: parity & AR-launch proven on real devices before building on it.

### M1 — Foundation (≈3–4 days)
Scaffold Next/Tailwind/shadcn, design tokens, dashboard shell, Supabase clients, **migration 0001+0002 (core tables + RLS)**, auth (sign up/login/logout/reset), protected routes, local adapter skeleton, project CRUD (create/rename/duplicate/delete), overview stats, onboarding.
Exit: register → create project → see it → delete it; RLS test proves user B cannot read user A's project.

### M2 — Model management (≈4–5 days)
Storage buckets + policies, drag-drop upload with progress, validation + stats + thumbnail, product CRUD & form, categories, search/filter, replace/delete (with storage cleanup), asset library, model preview dialog, product images.
Exit: upload 3 GLBs incl. one invalid (rejected with clear message); delete removes DB rows and files.

### M3 — 3D editor (≈8–10 days, largest milestone) — sub-steps
1. Viewport + loader (Draco/Meshopt), fit/center, grid, ground, orbit, disposal on unmount.
2. Store + undo/redo + autosave + config schema v1 + persistence round-trip.
3. Transform panel + gizmo + uniform scale + reset/center/fit.
4. Lighting (ambient, directional, point, hemisphere, exposure, shadow, add/remove/enable).
5. Environment (presets + HDRI + rotation + brightness + background + ground + shadows).
6. Materials (scene-graph listing, per-material select, overrides, reset, per-property AR-support badge, material visibility).
7. Camera (FOV, position, presets) + presets system (save/rename/duplicate/delete/apply/restore original, 5 built-ins).
8. Real-world dimensions + "Set real size" + "Ground model" tools.
Exit: DoD steps 5–10.

### M4 — AR (≈4–5 days)
`/api/ar-export` bake (overrides+transform → AR GLB), AR config UI, `<model-viewer>` preview page with real device capability readout, QR fallback, AR checklist (size, triangles, texture size, scale plausibility, public URL reachable), in-app-browser detection, per-product AR toggle.
Exit: DoD step 11; AR launches on a real Android and a real iPhone.

### M5 — Catalog builder (≈8–10 days)
Config schemas, builder state, product selector with order, **three templates** (all pages), sections enable/disable/reorder, theme/typography/components/branding panels, logo/favicon upload, desktop/tablet/mobile preview frame, autosave of catalog config.
Exit: DoD steps 12–15.

### M6 — Publishing (≈3–4 days)
Slug validation/uniqueness, publish dialog, snapshot generation, asset copy to public bucket, `get_published_site` RPC, `/store/[slug]` renderer, unpublish, copy URL, SEO/OG tags, ISR revalidation, 404/unpublished handling, security review of public surface.
Exit: DoD steps 16–20 on real devices.

### M7 — Hardening (≈4–5 days)
Run the full 20-step Playwright script; error boundaries; loading/empty states audit; perf (WebGL context limits, memory disposal, large-model test ≥ 40 MB); a11y pass; RLS test suite; `.env.example`, README, deployment guide; Draco/KTX2 optimization hook points documented.

Total estimate ≈ 5–7 working weeks for one experienced developer; M3 and M5 carry most uncertainty.

---

## 8. Main technical risks & mitigations

| # | Risk | Likelihood/Impact | Mitigation |
|---|---|---|---|
| 1 | **User expects editor lighting to appear in AR** | High / High (product trust) | Explicit UX copy, "Web viewer vs. AR" labels, AR checklist; bake only asset edits |
| 2 | **iOS Quick Look from runtime-generated USDZ** loses materials (transmission, clearcoat, KTX2, Draco) | High / Medium | Limit AR export to Quick-Look-safe features; show warnings; support uploading a hand-made USDZ; server-side USDZ pipeline in phase 2 |
| 3 | Scene Viewer can't fetch asset (private/signed URL, CORS, content-type) | Medium / High | Public `published` bucket, verified headers, "AR reachability" test in checklist |
| 4 | R3F editor vs model-viewer look different | Medium / Medium | Same tone mapping, same default IBL, parity test in M0; Preview mode uses model-viewer itself |
| 5 | Large models (memory, GPU, mobile) | High / High | Size/triangle limits, lazy mount viewers, `dispose()` discipline, one live viewer per page, poster images in grids |
| 6 | WebGL context limits (≈8–16 on mobile) | High / Medium | Never > 1–2 live canvases; posters in lists |
| 7 | Vercel serverless limits (4.5 MB body, 10–60 s) for baking big GLBs | Medium / High | Upload direct to Supabase Storage from browser; route handler downloads from storage server-side; heavy jobs → queue/worker in phase 2; cap bake size |
| 8 | Duplicate-project / delete leaves orphan storage objects | Medium / Medium | Central storage service with path registry; cleanup job; tested |
| 9 | Public catalog leaking draft/private data | Low / Critical | Snapshot-only public reads via RPC, no anon table access, RLS tests |
| 10 | Material identity unstable across re-exports (names missing/duplicated) | Medium / Medium | Key by name+index, store fallback matcher, warn on mismatch rather than silently dropping overrides |
| 11 | Package version drift (R3F/drei/three/Next/Tailwind 4) | Medium / Low | Pin exact versions after compatibility check in M1 |
| 12 | Windows dev: local Supabase needs Docker | Medium / Low | Local adapter fallback; or use hosted Supabase dev project |
| 13 | Scope: 3 templates × pages × customization is large | High / Medium | Strict shared contract + token system; build template 1 fully, then 2 & 3 on top |
| 14 | Copyright/IP of user-uploaded models, abuse | Low / Medium | ToS checkbox, size quotas, rate limits (phase 2) |

---

## 9. Development checklist (living)

- [ ] M0 Plan approved · parity + device AR spike passed
- [ ] M1 Foundation · auth · project CRUD · RLS tests
- [ ] M2 Upload · validate · product CRUD · asset library · cleanup
- [ ] M3 Editor (8 sub-steps) · persistence round-trip
- [ ] M4 AR export · preview · real-device test (Android + iOS)
- [ ] M5 Builder · 3 templates · theming · live preview
- [ ] M6 Publish · public renderer · unpublish
- [ ] M7 20-step E2E green · perf/a11y/security pass · docs

DoD 20-step script tracked in `tests/e2e/definition-of-done.spec.ts`.

---

## 10. Environment variables

```
# Public (browser-safe)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_SITE_URL=              # e.g. https://app.example.com — used for public store URLs & QR codes
NEXT_PUBLIC_DATA_BACKEND=supabase  # supabase | local

# Server-only (NEVER exposed to client; no NEXT_PUBLIC_ prefix)
SUPABASE_SERVICE_ROLE_KEY=         # storage cleanup, publish copy, unpublish
MAX_UPLOAD_MB=50
AR_RECOMMENDED_MAX_MB=15
AR_RECOMMENDED_MAX_TRIS=100000
# Phase 2 / future
CUSTOM_DOMAIN_ROOT=
```

---

## 11. Decisions I need from you before M0/M1

1. **Supabase:** do you have (or can create) a hosted Supabase project, and do you have Docker for local Supabase? If neither, I start on the local adapter and wire Supabase in M1 once credentials exist.
2. **Vercel / HTTPS:** AR testing needs HTTPS and a real phone. OK to deploy previews to Vercel (or use a tunnel) from M0?
3. **Test devices:** do you have an ARCore Android phone and an iPhone to validate real AR?
4. **Sample GLBs:** can you supply 3 real product GLBs (furniture/sneaker) — ideally one with metals/glass — or should I use Khronos sample models for dev?
5. **iOS strategy:** accept runtime-generated USDZ for MVP (recommended), with optional USDZ upload as `ios_src`?
6. **Store URL form:** path-based `/store/slug` only for MVP (as specified), custom domains later — confirm.
7. **Language/currency:** single currency per project (default USD) OK?
