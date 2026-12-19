// Database tests: runs every migration on PGlite (Postgres in WebAssembly) with
// minimal stand-ins for Supabase's auth and storage schemas, then checks
// Phase 6 as real users would hit it: tracking triggers, what users may and
// may not change, suspension, takedowns and every admin rule.
//
//   npm run test:db
//
// The stand-ins are not Supabase: run the migrations on a real project too.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const migrationsDir = process.argv[2] ?? new URL("../../supabase/migrations", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const db = new PGlite();

const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
create table auth.users (
  id uuid primary key default gen_random_uuid(), email text,
  raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}',
  email_confirmed_at timestamptz, last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema public, auth, storage to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
`;

let failures = 0;
const ok = (cond, label) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) failures++;
};

async function as(userId, sql, params = []) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ""]);
  await db.exec(userId ? "set role authenticated" : "set role anon");
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}
async function fails(userId, sql, params, label, match) {
  try {
    await as(userId, sql, params);
    ok(false, `${label} (expected an error)`);
  } catch (e) {
    ok(!match || String(e.message).includes(match), `${label} -> ${e.message}`);
  }
}
const su = (sql, params) => db.query(sql, params);
const one = async (p) => (await p).rows[0];

await db.exec(STUB);
for (const file of readdirSync(migrationsDir).sort()) {
  try {
    await db.exec(readFileSync(join(migrationsDir, file), "utf8"));
    console.log(`migrated ${file}`);
  } catch (e) {
    console.log(`MIGRATION FAILED ${file}: ${e.message}`);
    process.exit(1);
  }
}

// --- accounts -------------------------------------------------------------
const mk = async (email, meta, provider = "email") =>
  (await one(su(`insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3) returning id`,
    [email, meta, { provider }]))).id;

const alice = await mk("alice@shop.com", { full_name: "Alice A", company_name: "Alice Co", terms_accepted: true });
const bob = await mk("bob@gmail.com", { name: "Bob Google", picture: "https://x/p.png" }, "google");
const admin = await mk("admin@platform.com", { full_name: "Admin" });

const pa = await one(su("select * from public.profiles where id = $1", [alice]));
ok(pa.email === "alice@shop.com" && pa.company_name === "Alice Co" && pa.terms_accepted_at && pa.role === "user" && pa.status === "active", "email sign-up fills profile + terms");
const pb = await one(su("select * from public.profiles where id = $1", [bob]));
ok(pb.full_name === "Bob Google" && pb.avatar_url === "https://x/p.png" && pb.signup_provider === "google" && pb.terms_accepted_at, "google sign-up fills name/avatar/provider");
const padm = await one(su("select * from public.profiles where id = $1", [admin]));
ok(padm.terms_accepted_at === null, "no terms flag -> terms_accepted_at stays null");

await su("update auth.users set email_confirmed_at = now(), last_sign_in_at = now() where id = $1", [alice]);
const pa2 = await one(su("select last_sign_in_at from public.profiles where id = $1", [alice]));
ok(pa2.last_sign_in_at !== null, "sign-in syncs last_sign_in_at");
const ev = (await su("select action from public.audit_events where user_id = $1 order by id", [alice])).rows.map((r) => r.action);
ok(JSON.stringify(ev) === JSON.stringify(["user.signed_up", "user.email_confirmed", "user.signed_in"]), `auth events ${ev}`);

// --- users cannot escalate --------------------------------------------------
await fails(alice, "update public.profiles set role = 'admin' where id = $1", [alice], "user cannot set own role", "permission denied");
await fails(alice, "update public.profiles set status = 'active', email = 'x' where id = $1", [alice], "user cannot set status/email", "permission denied");
const upd = await as(alice, "update public.profiles set full_name = 'Alice B', company_name = 'New Co' where id = $1 returning full_name", [alice]);
ok(upd.rows[0]?.full_name === "Alice B", "user can update name/company");
await fails(alice, "select * from public.audit_events", [], "user cannot read audit_events", "permission denied");
await fails(alice, "select public.admin_overview()", [], "non-admin blocked from admin_overview", "forbidden");
await fails(alice, "select public.admin_list_users()", [], "non-admin blocked from admin_list_users", "forbidden");
await fails(null, "select public.admin_list_users()", [], "anon blocked from admin_list_users", "permission denied");

// --- content tracking -----------------------------------------------------
const brand = (await one(as(alice, "insert into public.brands (user_id, name, slug) values ($1, 'Alice Home', 'alice-home') returning id", [alice]))).id;
const proj = (await one(as(alice, "insert into public.projects (user_id, brand_id, name) values ($1, $2, 'Sofas') returning id", [alice, brand]))).id;
await as(alice, "update public.projects set name = 'Sofas 2026' where id = $1", [proj]);
const prod = (await one(as(alice, "insert into public.products (project_id, name, status) values ($1, 'Chair', 'draft') returning id", [proj]))).id;
await as(alice, "update public.products set status = 'active' where id = $1", [prod]);
await as(alice, `insert into public.model_assets (project_id, product_id, original_path, format, file_name, file_size) values ($1, $2, 'p', 'glb', 'chair.glb', 1000)`, [proj, prod]);
await as(alice, "update public.model_assets set ar_path = 'a', ar_info = '{}' where product_id = $1", [prod]);
await as(alice, "insert into public.catalog_configs (project_id, configuration) values ($1, '{}')", [proj]);
const publicId = (await one(su("select public_id from public.catalog_configs where project_id = $1", [proj]))).public_id;
await su(`insert into storage.objects (bucket_id, name, metadata) values
  ('originals', $1, '{"size": 1000}'), ('derived', $2, '{"size": 200}'), ('published', $3, '{"size": 50}')`,
  [`${alice}/${proj}/${prod}/models/a.glb`, `${alice}/${proj}/${prod}/thumb.webp`, `${publicId}/v1/a.glb`]);
const snap = JSON.stringify({ products: [{ id: "p-chair", slug: "chair" }, { id: "p-lamp", slug: "lamp" }] });
const site = (await one(as(alice, `insert into public.published_sites (project_id, user_id, slug, snapshot) values ($1, $2, 'alice-shop', $3) returning id`, [proj, alice, snap]))).id;
await as(alice, "update public.published_sites set version = 2 where id = $1", [site]);

const ce = (await su("select action from public.audit_events where user_id = $1 and action not like 'user.%' order by id", [alice])).rows.map((r) => r.action);
ok(JSON.stringify(ce) === JSON.stringify(["project.created", "project.renamed", "product.created", "product.status_changed", "model.uploaded", "ar.generated", "site.published", "site.published"]), `content events ${ce}`);
const actor = await one(su("select count(*)::int n from public.audit_events where user_id = $1 and actor_id = $1", [alice]));
ok(actor.n >= 8, "events record the acting user");

ok((await one(as(null, "select public.get_brand_collection('alice-home', 'alice-shop') s"))).s !== null, "anon sees live site");

// --- admin ---------------------------------------------------------------
await su("update public.profiles set role = 'admin' where id = $1", [admin]);
const ov = (await one(as(admin, "select public.admin_overview() o"))).o;
ok(ov.users.total === 3 && ov.content.products === 1 && ov.content.publishedProducts === 2 && ov.content.storageBytes === 1250 && ov.signupsByDay.length === 30, `overview ${JSON.stringify(ov.users)} ${JSON.stringify(ov.content)}`);

const list = (await one(as(admin, "select public.admin_list_users(null, null, 'most_products', 25, 0) l"))).l;
ok(list.total === 3 && list.users[0].email === "alice@shop.com", "list sorted by most products");
const ast = list.users[0].stats;
ok(ast.projects === 1 && ast.products === 1 && ast.arReady === 1 && ast.liveSites === 1 && ast.publishedProducts === 2 && ast.storageBytes === 1250, `alice stats ${JSON.stringify(ast)}`);
const search = (await one(as(admin, "select public.admin_list_users('alice co') l"))).l;
ok(search.total === 0, "search is substring: 'alice co' does not match 'New Co'");
const search2 = (await one(as(admin, "select public.admin_list_users('new co') l"))).l;
ok(search2.total === 1, "search by company name");
const search3 = (await one(as(admin, "select public.admin_list_users('%') l"))).l;
ok(search3.total === 0, "wildcards in search are literal");
const admins = (await one(as(admin, "select public.admin_list_users(null, 'admin') l"))).l;
ok(admins.total === 1, "filter admins");
const paged = (await one(as(admin, "select public.admin_list_users(null, null, 'newest', 1, 5) l"))).l;
ok(paged.total === 3 && paged.users.length === 0, "offset past end keeps total");

const detail = (await one(as(admin, "select public.admin_get_user($1) d", [alice]))).d;
ok(detail.projects.length === 1 && detail.projects[0].site.slug === "alice-shop" && detail.projects[0].site.products === 2 && detail.emailConfirmedAt, "user detail with projects + site");

const evs = (await one(as(admin, "select public.admin_list_events($1, 'site', null, 50) e", [alice]))).e;
ok(evs.events.length === 2 && evs.events[0].userEmail === "alice@shop.com", "events filter by group");
const pageA = (await one(as(admin, "select public.admin_list_events(null, null, null, 3) e"))).e;
const pageB = (await one(as(admin, "select public.admin_list_events(null, null, $1, 3) e", [pageA.nextBefore]))).e;
ok(pageA.events.length === 3 && pageB.events[0].id < pageA.events[2].id, "event paging");

const sites = (await one(as(admin, "select public.admin_list_sites(null, 'live') s"))).s;
ok(sites.total === 1 && sites.sites[0].ownerEmail === "alice@shop.com", "list live sites");

// --- limits on admins ---------------------------------------------------------
await fails(admin, "select public.admin_set_user_status($1, 'suspended', 'x')", [admin], "admin cannot suspend self", "cannot_change_self");
await fails(admin, "select public.admin_set_user_role($1, 'user')", [admin], "admin cannot demote self", "cannot_change_self");
await fails(admin, "select public.admin_set_user_status($1, 'suspended', '  ')", [alice], "suspension needs a reason", "reason_required");
await fails(admin, "select public.admin_take_down_site($1, '')", [site], "takedown needs a reason", "reason_required");
await su("update public.profiles set role = 'admin' where id = $1", [bob]);
await fails(admin, "select public.admin_set_user_status($1, 'suspended', 'spam')", [bob], "admin must be demoted before suspension", "admin_must_be_demoted");
await as(admin, "select public.admin_set_user_role($1, 'user')", [bob]);
ok((await one(su("select role from public.profiles where id = $1", [bob]))).role === "user", "admin demotes another admin");

// --- suspension -----------------------------------------------------------------
await as(admin, "select public.admin_set_user_status($1, 'suspended', 'Payment fraud')", [alice]);
ok((await as(alice, "select * from public.projects")).rows.length === 0, "suspended user sees no projects");
ok((await as(alice, "select * from public.products")).rows.length === 0, "suspended user sees no products");
await fails(alice, "insert into public.projects (user_id, brand_id, name) values ($1, $2, 'x')", [alice, brand], "suspended user cannot create", "row-level security");
ok((await as(alice, "select status, suspended_reason from public.profiles where id = $1", [alice])).rows[0]?.suspended_reason === "Payment fraud", "suspended user can read the reason");
ok((await as(alice, "select * from storage.objects where bucket_id = 'originals'")).rows.length === 0, "suspended user loses storage access");
ok((await one(as(null, "select public.get_brand_collection('alice-home', 'alice-shop') s"))).s === null, "suspended owner's site is offline");
await fails(alice, "select public.admin_overview()", [], "suspended user still not admin", "forbidden");
await as(admin, "select public.admin_set_user_status($1, 'active')", [alice]);
ok((await as(alice, "select * from public.projects")).rows.length === 1, "reactivated user sees projects again");
ok((await one(as(null, "select public.get_brand_collection('alice-home', 'alice-shop') s"))).s !== null, "site back after reactivation");

// --- takedown -------------------------------------------------------------------
await as(admin, "select public.admin_take_down_site($1, 'Counterfeit goods')", [site]);
ok((await one(as(null, "select public.get_brand_collection('alice-home', 'alice-shop') s"))).s === null, "taken-down site is offline");
await as(alice, `insert into public.published_sites (project_id, user_id, slug, snapshot, version) values ($1, $2, 'alice-shop', $3, 3)
  on conflict (project_id) do update set is_published = true, snapshot = excluded.snapshot, version = excluded.version`, [proj, alice, snap]);
const after = await one(su("select taken_down_at, version from public.published_sites where id = $1", [site]));
ok(after.taken_down_at !== null && after.version === 3, "owner republish keeps the takedown");
await as(alice, "update public.published_sites set taken_down_at = null, taken_down_reason = null where id = $1", [site]);
const stillDown = await one(su("select taken_down_at from public.published_sites where id = $1", [site]));
ok(stillDown.taken_down_at !== null, "owner cannot clear takedown");
const del = await as(alice, "delete from public.published_sites where id = $1 returning id", [site]);
ok(del.rows.length === 0, "owner cannot delete a taken-down site");
const own = (await as(alice, "select taken_down_reason from public.published_sites where id = $1", [site])).rows[0];
ok(own?.taken_down_reason === "Counterfeit goods", "owner can read the takedown reason");
await as(admin, "select public.admin_restore_site($1)", [site]);
ok((await one(as(null, "select public.get_brand_collection('alice-home', 'alice-shop') s"))).s !== null, "restored site is live");

const actions = (await one(as(admin, "select public.admin_list_actions() a"))).a;
const names = actions.actions.map((a) => a.action);
ok(names.includes("user.suspend") && names.includes("site.take_down") && names.includes("site.restore") && actions.actions[0].adminEmail === "admin@platform.com", `admin actions logged ${names}`);

// --- brands, delivery page, analytics, custom domains (migrations 000009-000012) ---------
ok((await one(as(null, "select public.get_brand_site('alice-home') s"))).s !== null, "anon sees the brand's website");
ok((await one(as(null, "select public.get_brand_product('alice-home', 'chair') s"))).s !== null, "anon sees a live product");
ok((await one(as(null, "select public.get_brand_product('alice-home', 'draft') s"))).s === null, "a product that isn't live stays hidden");
await fails(alice, "insert into public.projects (user_id, brand_id, name) values ($1, $2, 'x')", [alice, (await one(as(bob, "insert into public.brands (user_id, name, slug) values ($1, 'Bob Co', 'bob-co') returning id", [bob]))).id], "a collection cannot go in someone else's brand", "row-level security");

const token = "Abcdefghij0123456789xyz";
await as(alice, "update public.brands set kit_token = $1 where id = $2", [token, brand]);
const kit = (await one(as(null, "select public.get_brand_kit($1) k", [token]))).k;
ok(kit?.brand?.slug === "alice-home" && kit.collections.length === 1 && kit.brand.domain === null, `delivery page opens with its code ${JSON.stringify(kit?.brand)}`);
ok((await one(as(null, "select public.get_brand_kit('WrongCode0123456789abc') k"))).k === null, "a wrong delivery code shows nothing");

for (const [product, kind, source] of [["chair", "view", "qr"], ["chair", "view", "qr"], ["chair", "ar", "qr"], ["lamp", "interact", "embed"], ["draft", "view", "link"], ["chair", "hack", "link"], ["chair", "view", "email"]]) {
  await as(null, "select public.record_product_event('alice-home', $1, $2, $3)", [product, kind, source]);
}
await as(null, "select public.record_product_event('nobody-here', 'chair', 'view', 'link')");
const stats = (await as(alice, "select product_id, source, views, interactions, ar_starts from public.product_stats order by product_id, source")).rows;
ok(JSON.stringify(stats) === JSON.stringify([
  { product_id: "p-chair", source: "qr", views: 2, interactions: 0, ar_starts: 1 },
  { product_id: "p-lamp", source: "embed", views: 0, interactions: 1, ar_starts: 0 },
]), `visitors are counted for live products only ${JSON.stringify(stats)}`);
ok((await as(bob, "select * from public.product_stats")).rows.length === 0, "other users cannot see a brand's numbers");
ok((await as(null, "select * from public.product_stats").catch(() => ({ rows: [] }))).rows.length === 0, "visitors cannot read the numbers");
await fails(alice, "update public.product_stats set views = 9999", [], "owners cannot change the numbers", "permission denied");

await as(alice, "update public.brands set custom_domain = 'ar.alicehome.com' where id = $1", [brand]);
ok((await one(as(null, "select public.brand_for_domain('AR.AliceHome.com') b"))).b === "alice-home", "a connected domain finds its brand");
ok((await one(as(null, "select public.brand_for_domain('unknown.com') b"))).b === null, "an unknown domain finds nothing");
await fails(bob, "update public.brands set custom_domain = 'ar.alicehome.com' where slug = 'bob-co'", [], "two brands cannot share a domain", "duplicate key");
await fails(alice, "update public.brands set custom_domain = 'Not A Domain' where id = $1", [brand], "the domain must be a clean host name", "check constraint");
ok((await one(as(null, "select public.get_brand_kit($1) k", [token]))).k.brand.domain === "ar.alicehome.com", "the delivery page shows the domain");

// --- AI allowance ------------------------------------------------------------------
const aiCount = async (uid) =>
  (await one(su("select count(*)::int n from public.audit_events where user_id = $1 and action = 'ai.materials'", [uid]))).n;
const r1 = (await one(as(alice, "select public.reserve_ai_credit('materials', $1, null, 'Tap') r", [proj]))).r;
ok(r1.allowed === true && r1.remaining === 49 && r1.limit === 50, `reserve counts one use ${JSON.stringify(r1)}`);
await as(alice, "select public.complete_ai_credit($1, $2)", [r1.eventId, { model: "claude-opus-5-5", outputTokens: 900, status: "hacked" }]);
const done = await one(su("select metadata from public.audit_events where id = $1", [r1.eventId]));
ok(done.metadata.status === "done" && done.metadata.model === "claude-opus-5-5", "complete marks the use done and keeps token data");
await as(alice, "select public.release_ai_credit($1)", [r1.eventId]);
ok((await aiCount(alice)) === 1, "a completed use cannot be released");
const r2 = (await one(as(alice, "select public.reserve_ai_credit('materials') r"))).r;
await as(alice, "select public.release_ai_credit($1)", [r2.eventId]);
ok((await aiCount(alice)) === 1, "a failed call's reservation is released");
const other = (await one(as(admin, "select public.reserve_ai_credit('materials') r"))).r;
await as(alice, "select public.release_ai_credit($1)", [other.eventId]);
ok((await one(su("select count(*)::int n from public.audit_events where id = $1", [other.eventId]))).n === 1, "users cannot release someone else's use");
await as(alice, "update public.profiles set ai_monthly_limit = 9999 where id = $1", [alice]).catch(() => {});
ok((await one(su("select ai_monthly_limit l from public.profiles where id = $1", [alice]))).l === 50, "users cannot raise their own AI limit");
await fails(alice, "select public.admin_set_ai_limit($1, 500)", [alice], "non-admin cannot set AI limits", "forbidden");
await as(admin, "select public.admin_set_ai_limit($1, 2)", [alice]);
const r3 = (await one(as(alice, "select public.reserve_ai_credit('materials') r"))).r;
const r4 = (await one(as(alice, "select public.reserve_ai_credit('materials') r"))).r;
ok(r3.allowed === true && r4.allowed === false && r4.remaining === 0, "the monthly limit is enforced");
const allowance = (await one(as(alice, "select public.ai_allowance('materials') a"))).a;
ok(allowance.used === 2 && allowance.remaining === 0, `allowance reports usage ${JSON.stringify(allowance)}`);
await fails(null, "select public.reserve_ai_credit('materials')", [], "anonymous visitors cannot use AI");
await fails(alice, "select public.reserve_ai_credit('Bad Feature!')", [], "feature names are validated", "invalid_feature");
const limitLog = (await one(as(admin, "select public.admin_list_actions() a"))).a.actions.map((a) => a.action);
ok(limitLog.includes("user.set_ai_limit"), "changing an AI limit is logged");

// --- deleting accounts ------------------------------------------------------------
await su("delete from auth.users where id = $1", [alice]);
ok((await one(su("select count(*)::int n from public.audit_events where user_id = $1", [alice]))).n === 0, "account deletion removes its events");
const kept = await one(su("select count(*)::int n from public.admin_actions where target_email = 'alice@shop.com' and target_user_id is null"));
ok(kept.n > 0, "admin actions survive account deletion");

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
