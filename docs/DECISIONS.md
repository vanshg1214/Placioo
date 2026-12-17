# Technical decisions (ADR log)

Short records of non-obvious choices. Newest last.

## 001 — Repository abstraction with a local fallback
UI depends on `AuthService` / `ProjectRepository` (`src/lib/data/types.ts`). Two implementations: Supabase and a browser-only local store. Chosen so development works without credentials and the backend can be swapped without touching components. The same contract is unit-tested against the local adapter.

## 002 — Client-side data fetching through the repository
Dashboard data is fetched in the browser via TanStack Query + the repository, with Supabase RLS as the security boundary. This keeps one code path for both backends. `proxy.ts` adds an optimistic server redirect for signed-out users; it is a UX layer, not authorization.

## 003 — `proxy.ts`, not `middleware.ts`
Next.js 16 renamed Middleware to Proxy. Session refresh uses `supabase.auth.getClaims()`.

## 004 — Cache Components / partial prefetching disabled (for now)
The scaffold enabled `cacheComponents` and `partialPrefetching`. Both flag every route of an auth-gated, client-rendered dashboard as "dropped segment / not instant". They give no benefit there, so they were removed. **Revisit in Phase 5** for the public `/store/[slug]` pages, where caching and `revalidateTag` on publish are valuable.

## 005 — Slugs generated in the database
`projects.slug` is filled by a `BEFORE INSERT` trigger so uniqueness is race-safe. The local adapter mirrors this with `uniqueSlug()`. The SQL version does not transliterate accents (the TS one does); this only affects cosmetics. Public store slugs are a separate, globally unique value (Phase 5).

## 006 — Activity log written by the repository
Convenience feed, append-only for clients (no update/delete policies). A logging failure never fails the user's action. `project_id` is `ON DELETE SET NULL` and the name is stored so deleted projects still read correctly.

## 007 — `project_summaries` view
Projects plus derived counts. `model_count` is a constant 0 until Phase 2 replaces the view with a real count, with no client change. `security_invoker = true` so RLS applies.

## 008 — Auth enumeration & redirect safety
Login failures use one message for unknown email and wrong password. Password-reset copy never reveals whether an account exists. `?next=` is validated by `safeRedirectPath` (same-origin relative paths only).

## 009 — shadcn on Base UI
The current shadcn style uses Base UI primitives (`render` prop instead of `asChild`; `nativeButton={false}` when rendering a non-button). `DropdownMenuLabel` must live inside a `DropdownMenuGroup`.

## 010 — Unrelated environment note
A stray `package-lock.json` exists in the user's home directory; `turbopack.root` is pinned in `next.config.ts` to avoid Next picking the wrong workspace root.

## 011 — Model validation is a dependency-free GLB reader, run in the browser
`src/lib/models` parses the GLB container and glTF JSON directly (magic bytes, version, chunk lengths, buffers, extensions) and measures triangles, bounds (with node transforms and instancing), textures (PNG/JPEG/WebP/KTX2 headers) and real-world size. Bad files are rejected before any upload, with a plain-language fix. Limits and budgets live in `constants.ts`; "max" blocks, "recommended" only warns. **Not done yet:** the Khronos `gltf-validator` (WASM) for deep schema validation — structural checks cover the common failures; add the validator later if malformed-but-parseable files turn up. Server-side re-validation also belongs with the Phase 4 bake step, since client checks are UX, not security.

## 012 — One model per product; originals are never rewritten
`model_assets.product_id` is unique. Replacing a model uploads a NEW object, repoints the row, then deletes the old object, so a failure at any step leaves the previous model intact. `.gltf` is accepted only when fully self-contained (single embedded buffer) and is repacked to GLB; multi-file glTF is rejected with instructions.

## 013 — Storage layout and access
Two private buckets: `originals` (models, product photos) and `derived` (thumbnails). First path segment is the owner's user id, which the `storage.objects` policies enforce. Files are read through short-lived signed URLs (1 h; queries refetch at 45 min). A public `published` bucket arrives with publishing (Phase 5). Composite foreign keys `(id, project_id)` stop rows from being attached across projects.

## 014 — Local mode stores files in IndexedDB
localStorage cannot hold 3D models. `local/blob-store.ts` keeps blobs in IndexedDB (memory fallback for tests/private windows); records stay in localStorage. Object URLs are cached by key and released on delete/overwrite.

## 015 — Thumbnails come from `<model-viewer>`
Same engine as the on-page viewer and later AR, so previews match. Rendering happens in a hidden element and a failure (no WebGL, hidden tab, timeout) yields no thumbnail rather than blocking the upload.

## 016 — Duplicating a project copies files from the client
SQL cannot copy storage objects. `duplicate_project` copies rows with fresh ids/paths and returns `{ project, copies[] }`; the client copies each file and deletes the half-made duplicate if any copy fails. Duplicates never share files, so deleting one cannot break the other.

## 017 — Uploads use XHR, not supabase-js
`supabase-js` exposes no upload progress. `supabase/storage.ts` posts multipart to the Storage endpoint with the user's access token; RLS still decides access. Resumable (TUS) uploads are a later option for files near the 50 MB limit.

## 018 — The AR export edits the glTF JSON directly
`src/lib/ar/bake.ts` writes the editor's asset edits into a copy of the GLB without decoding any geometry. Size/placement is a single wrapper node around the scene's roots; material colour, roughness, metalness, opacity and emissive are rewritten on the material records (sRGB→linear); a hidden material has its primitives removed. Consequences: meshes stay compressed (Draco/meshopt), no heavy dependency, runs in the browser (no server, no body-size limits), and it is exact — a unit test asserts the exported file measures what the editor shows, and the export measures its own result for the checklist. The original file is never modified; every export starts from the original, so regenerating cannot compound edits.

## 019 — Material keys are glTF material indices
Saved material overrides are keyed `"<glTF material index>:<name>"` (from the loader's `parser.associations`), because the export must find the same material in the file. Materials that exist only in the viewer (e.g. the loader's default) get an `x` prefix and can't be exported. **Note:** overrides saved before Phase 4 used the order materials were first visited; for most models that equals the glTF order, but a mismatch makes the export skip that edit and report it ("Some edits couldn't be applied") rather than guess.

## 020 — The AR file is private; owners preview through signed URLs
The generated AR GLB lives in the private `derived` bucket (`derived/{user}/{project}/{product}/ar/{file}.glb`). The studio's AR page and the phone page use a one-hour signed URL, which Scene Viewer and model-viewer can fetch. Customers need a stable public URL, so **publishing (Phase 5) must copy the AR file to a public bucket**. The plan's "done when: AR launches from a published link" therefore completes in Phase 5; Phase 4 delivers everything up to it and is testable on a phone through any HTTPS address.

## 021 — Honest AR availability
AR starts only through `<model-viewer>`'s real activation. The AR button appears only where `canActivateAR` is true; otherwise a plain-language message explains why (in-app browser, insecure origin, unsupported phone, no AR file) and desktops get the 3D view plus a QR code. The QR code encodes the current origin and warns when that is localhost, which phones cannot open.

## 022 — iPhone AR uses a runtime-generated USDZ
Quick Look needs USDZ; `<model-viewer>` generates it from the loaded model at tap time. No prebuilt USDZ pipeline yet (Plan §0.4). Features Quick Look renders poorly (transmission, clearcoat, sheen, KTX2…) are flagged in the checklist rather than hidden.

## 023 — "Out of date" is decided by the edits only, never by record ids
The AR file's fingerprint (`arSourceHash`) covers only the size/placement and material edits (plus a version number). It once included the model record's id, so a duplicated project — which gets new ids for identical data — showed its AR file as "Out of date" even though nothing had changed (found when testing duplication on Supabase). Replacing a model already discards its AR file, so an existing AR file always belongs to the current model and the id was redundant. A regression test now asserts a duplicate's AR file stays up to date. Bump `HASH_VERSION` whenever the export logic changes so older AR files are flagged for regeneration.

## 024 — Publishing copies files; the public never touches private storage
Publishing is orchestrated in the browser (`lib/publish/publish.ts`): make sure each product has a fresh AR model, copy the model, poster, photos and branding into the PUBLIC `published` bucket under `published/{public_id}/v{n}/…`, build an immutable JSON snapshot, then commit it. Any failure deletes what was copied and leaves the previous version live. The folder is a random per-project `public_id`, never the user or project id, so a public URL reveals nothing about the account (`owns_public_folder()` keeps writes owner-only). Unpublishing deletes the files and clears the snapshot but keeps the row, which reserves the address.

## 025 — The public site reads one RPC, never tables
Anonymous visitors have no table access. `get_published_site(slug)` is `security definer` and returns only the snapshot of a published site. The server re-validates it with `parseSnapshot` (https-only URLs, repaired fields) before rendering. Store pages are rendered per request (`force-dynamic`) so unpublishing takes effect immediately, and `/store/*` is excluded from the session proxy.

## 026 — Templates are configuration, not copies
One `StoreRenderer` renders every template. A template supplies Hero, ProductCard, ProductGrid and Detail; header, footer and navigation are shared and honour the header/nav/footer style settings. Theme is CSS variables (`themeStyle`) plus `.store-*` primitives, so a colour change cannot require a code change. At most one live 3D viewer exists at a time; others show posters.

## 027 — The builder previews in an iframe, not a scaled page
The preview is a real page at `/preview/[projectId]` inside an iframe, so the desktop/tablet/mobile buttons give it a real viewport width and the site responds exactly as on that device. The builder posts its draft to the frame (same-origin, checked on both sides); nothing saves, reloads or republishes. Preview uses private signed URLs; only publishing makes anything public. Undo/redo and autosave are shared with the 3D editor through a generic document store.

## 020 — Email links are verified server-side with `token_hash`
`?code=` (PKCE) links only work in the browser that requested the email, so confirming on a phone after signing up on a laptop failed. The email templates now link to `/auth/confirm?token_hash=…&type=…`, where the server calls `verifyOtp`. `/auth/confirm` still accepts `?code=` for emails sent with default templates; `/auth/callback` remains the Google return address (OAuth is always same-browser).

## 021 — Tracking is written by database triggers, not the app
`audit_events` is filled by triggers on `auth.users` and the content tables, so events can't be skipped by a buggy or modified client, and they record `auth.uid()` as the actor (an admin acting on someone shows as such). Clients have no access to the table; admins read it only through `admin_list_events`. `record_event` silently skips events for an account that no longer exists, so tracking can never block a delete (children of a deleted project are summarised by `project.deleted`). The older `activity_log` stays as the user's own dashboard feed.

## 022 — Roles and status live on `profiles`, protected by column grants
Users keep their own-row UPDATE policy, but table-level UPDATE was revoked and re-granted only on `full_name`, `avatar_url`, `company_name`. Role, status, email and tracking columns are written by SECURITY DEFINER triggers and admin functions only. JWT custom claims were not used: a role change would only apply after token refresh, while a profile lookup applies immediately.

## 023 — Suspension is restrictive RLS, not an Auth ban
Each content table and the three buckets get an `AS RESTRICTIVE` policy requiring `is_account_active()`, ANDed with the existing owner policies, and `get_published_site` requires an active owner. Effects are immediate and need no service-role key. A suspended user can still sign in and read their profile, so the app can say why. (Banning in Supabase Auth would need the service-role key on a server and wouldn't revoke tokens already issued.)

## 024 — Admin access through SECURITY DEFINER functions only
No admin RLS policies were added to user tables: admins read across accounts only through `admin_*` functions that call `assert_admin()` and return shaped JSON. This keeps the blast radius small (an admin session can't run arbitrary queries over user data through the REST API) and puts the limits in one place: reasons required, no self-changes, admins demoted before suspension, takedown kept on republish (a BEFORE trigger) and taken-down rows not deletable by owners. Every action writes `admin_actions`, which keeps the emails of both parties even after either account is deleted.

## 025 — Local mode mirrors the admin rules
`local/admin.ts` reimplements the admin functions over localStorage so the panel works without Supabase, and the first local account is made admin. Its activity feed is thinner (sign-ups, sign-ins, project changes, admin actions). The proxy now skips the server session check whenever the backend is local, including when Supabase keys exist but `NEXT_PUBLIC_DATA_BACKEND=local` forces local mode (previously that combination bounced every dashboard page to the login screen).

