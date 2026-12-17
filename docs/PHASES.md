# Placioo — 5-Phase Delivery Plan

Web app: Next.js + Supabase + Three.js + model-viewer. UI: white background, Poppins, indigo primary (`#4F46E5`), coral AR accent (`#FF5A36`). 3D editor is dark.

Total: about 3–4 weeks calendar time. Each phase ends with a working, testable build.

---

## Phase 1 — Foundation & Projects (about 4–5 days)
*Covers M0 + M1. Goal: a user can sign up and manage projects.*

- AR spike: confirm editor and web-viewer look match, and AR launches on real phones
- Next.js app, Tailwind, shadcn, Poppins design system
- Supabase connection plus local dev fallback
- Sign up, login, logout, password reset, protected routes
- Dashboard shell: sidebar, top bar, overview stats, onboarding
- Project create, rename, duplicate, delete
- Database tables and Row Level Security for users and projects

**Done when:** a user registers, creates a project, and cannot see anyone else's.

---

## Phase 2 — Model Library & Products (about 4–5 days)
*Covers M2. Goal: upload and manage 3D products.*

- Drag-and-drop GLB/GLTF upload with progress
- File validation (format, size, triangles, textures) and clear errors
- Auto-generated thumbnails and model preview
- Product details: name, description, category, price, images, status, AR toggle
- Search, filter, categories, rename, replace, delete (with storage cleanup)
- Storage buckets: originals kept private and untouched

**Done when:** three GLBs upload, bad files are rejected, and delete cleans up everything.

---

## Phase 3 — 3D Editor (about 6–8 days)
*Covers M3. Goal: a professional editor with saved settings.*

- Viewport: orbit, zoom, pan, grid, ground, fit-to-view
- Transform: position, rotation, scale, reset, center, real-world size
- Lighting: ambient, directional, point, hemisphere, exposure, shadows, add/remove
- Environment: 6 presets, HDRI, rotation, brightness, background
- Materials: per-material colour, roughness, metalness, emissive, opacity, reset to original
- Camera settings and presets
- Lighting and appearance presets (save, rename, duplicate, delete, apply)
- Undo/redo, autosave, exact restore on reopen

**Done when:** you edit lighting and materials, save, reload, and everything comes back exactly.

---

## Phase 4 — AR Experiences (about 3–4 days)
*Covers M4. Goal: real AR on real phones.*

- AR-ready GLB export that bakes in material and scale edits
- AR settings: scale mode, placement (floor/wall), per-product enable
- Android (WebXR and Scene Viewer) and iPhone (Quick Look) support
- Device checks, clear unsupported-device messages, QR code fallback for desktop
- AR preview screen and AR quality checklist (size, triangles, scale)

**Done when:** AR launches from a published link on an Android phone and an iPhone.

---

## Phase 5 — Catalog Builder & Publishing (about 8–10 days)
*Covers M5 + M6 + M7. Goal: the complete flow, from catalog to public URL.*

- Product selection and ordering for the catalog
- Three templates: Minimal Modern, Premium Luxury, Creative Bold (home, listing, detail, about, contact)
- Section toggle and reorder, hero, categories, banner, footer
- Visual customization: colours, fonts, buttons, cards, spacing, logo, favicon, social links
- Live preview in desktop, tablet and mobile
- Publish, unpublish, unique `/store/slug` URL, copy link
- Public catalog with working 3D viewers and AR buttons
- Final testing: all 20 Definition-of-Done steps, performance, accessibility, security check, docs

**Done when:** a published catalog works on desktop and mobile with 3D and AR, and the 20-step test passes.
