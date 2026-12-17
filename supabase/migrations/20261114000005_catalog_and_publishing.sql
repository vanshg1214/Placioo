-- =============================================================================
-- Phase 5 — Catalog builder and publishing
--
--   catalog_configs    the DRAFT catalog (template, theme, sections, branding,
--                      selected products). One per project; owners only.
--   published_sites    the LIVE catalog: an immutable snapshot plus its public
--                      address. Editing a draft never changes a live site.
--   storage "published"  a PUBLIC bucket holding only what a snapshot points
--                      at (AR-ready models, posters, photos, logo, favicon).
--
-- Public visitors have NO access to any table. The only thing they can call is
-- get_published_site(slug), which returns the snapshot of a published site and
-- nothing else (no ids of drafts, no private paths, no other projects).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- catalog_configs (draft)
-- ---------------------------------------------------------------------------
create table public.catalog_configs (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null unique references public.projects (id) on delete cascade,
  -- Random name of this project's folder in the PUBLIC bucket. Unrelated to the user or
  -- project id, so public file addresses reveal neither.
  public_id      uuid not null unique default gen_random_uuid(),
  configuration  jsonb not null check (octet_length(configuration::text) <= 100000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger catalog_configs_set_updated_at
  before update on public.catalog_configs
  for each row execute function public.set_updated_at();

alter table public.catalog_configs enable row level security;

create policy "catalog_configs: project owner"
  on public.catalog_configs for all to authenticated
  using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

revoke all on public.catalog_configs from anon;

-- ---------------------------------------------------------------------------
-- published_sites (live)
-- ---------------------------------------------------------------------------
create table public.published_sites (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null unique references public.projects (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  slug          text not null unique
                  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 40)
                  -- Mirrors RESERVED_SLUGS in src/lib/catalog/slug.ts: platform routes can never be a store address.
                  check (slug <> all (array[
                    'admin','api','app','assets','auth','ar','billing','catalog','dashboard','docs','editor','help',
                    'login','logout','models','new','overview','preview','projects','published','settings','signup',
                    'static','store','stores','studio','support','www'
                  ])),
  is_published  boolean not null default true,
  snapshot      jsonb not null check (octet_length(snapshot::text) <= 2000000),
  -- Files in the public bucket that belong to this publication, so they can be deleted on unpublish/delete.
  asset_paths   text[] not null default '{}',
  version       int not null default 1,
  published_at  timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

create index published_sites_user_idx on public.published_sites (user_id);

alter table public.published_sites enable row level security;

-- Owners manage their own site. There is deliberately NO policy for anonymous readers.
create policy "published_sites: project owner"
  on public.published_sites for all to authenticated
  using (user_id = (select auth.uid()) and public.owns_project(project_id))
  with check (user_id = (select auth.uid()) and public.owns_project(project_id));

revoke all on public.published_sites from anon;

-- ---------------------------------------------------------------------------
-- The ONLY public entry point: the snapshot of a published site.
-- SECURITY DEFINER lets it read the table on the visitor's behalf; it returns
-- null for unknown or unpublished slugs, and never anything but the snapshot.
-- ---------------------------------------------------------------------------
create or replace function public.get_published_site(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select s.snapshot
  from public.published_sites s
  where s.slug = lower(p_slug) and s.is_published;
$$;

revoke all on function public.get_published_site(text) from public;
grant execute on function public.get_published_site(text) to anon, authenticated;

-- Is this address free for the given project (or free at all, when no project is given)?
-- Signed-in users only, so strangers can't enumerate which addresses exist.
create or replace function public.is_site_slug_available(p_slug text, p_project_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.published_sites s
    where s.slug = lower(p_slug)
      and (p_project_id is null or s.project_id <> p_project_id)
  );
$$;

revoke all on function public.is_site_slug_available(text, uuid) from public, anon;
grant execute on function public.is_site_slug_available(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Public storage bucket. Reading is public by design (that is what a published
-- site is); writing is limited to the folder of a project the user owns.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'published', 'published', true, 52428800,
  array['model/gltf-binary', 'image/webp', 'image/png', 'image/jpeg']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Does the signed-in user own the project whose public folder this is?
create or replace function public.owns_public_folder(p_folder text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.catalog_configs c
    where c.public_id::text = p_folder and public.owns_project(c.project_id)
  );
$$;

revoke all on function public.owns_public_folder(text) from public, anon;
grant execute on function public.owns_public_folder(text) to authenticated;

create policy "published: owner read"
  on storage.objects for select to authenticated
  using (bucket_id = 'published' and public.owns_public_folder((storage.foldername(name))[1]));

create policy "published: owner insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'published' and public.owns_public_folder((storage.foldername(name))[1]));

create policy "published: owner update"
  on storage.objects for update to authenticated
  using (bucket_id = 'published' and public.owns_public_folder((storage.foldername(name))[1]))
  with check (bucket_id = 'published' and public.owns_public_folder((storage.foldername(name))[1]));

create policy "published: owner delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'published' and public.owns_public_folder((storage.foldername(name))[1]));

-- Logo and favicon uploads live in the private "originals" bucket until published.
-- (Its existing owner policies already cover the {user}/{project}/branding/ path.)

-- ---------------------------------------------------------------------------
-- duplicate_project (v5): also returns productMap { oldId: newId } so the client
-- can copy the catalog draft and point its product list at the new products.
-- A duplicate starts UNPUBLISHED: it never copies published_sites.
-- ---------------------------------------------------------------------------
create or replace function public.duplicate_project(p_project_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  source_row       public.projects;
  copy_row         public.projects;
  cat              public.categories;
  prod             public.products;
  asset            public.model_assets;
  img              public.product_images;
  category_map     jsonb := '{}'::jsonb;
  product_map      jsonb := '{}'::jsonb;
  copies           jsonb := '[]'::jsonb;
  new_category_id  uuid;
  new_product_id   uuid;
  new_path         text;
  new_ar_path      text;
  new_thumb        text;
  prefix           text;
begin
  select * into source_row from public.projects where id = p_project_id;
  if not found then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;

  insert into public.projects (user_id, name, description, status)
  values (
    source_row.user_id,
    left(source_row.name, 73) || ' (copy)',
    source_row.description,
    'draft'
  )
  returning * into copy_row;

  for cat in
    select * from public.categories where project_id = p_project_id order by sort_order, created_at
  loop
    insert into public.categories (project_id, name, sort_order)
    values (copy_row.id, cat.name, cat.sort_order)
    returning id into new_category_id;

    category_map := category_map || jsonb_build_object(cat.id::text, new_category_id::text);
  end loop;

  insert into public.look_presets (project_id, name, configuration)
  select copy_row.id, name, configuration
  from public.look_presets
  where project_id = p_project_id;

  for prod in
    select * from public.products where project_id = p_project_id order by sort_order, created_at
  loop
    new_product_id := gen_random_uuid();
    product_map := product_map || jsonb_build_object(prod.id::text, new_product_id::text);
    prefix := source_row.user_id::text || '/' || copy_row.id::text || '/' || new_product_id::text;
    new_thumb := null;

    if prod.thumbnail_path is not null then
      new_thumb := prefix || '/thumb' || coalesce(substring(prod.thumbnail_path from '\.[^./]+$'), '.webp');
      copies := copies || jsonb_build_array(
        jsonb_build_object('bucket', 'derived', 'from', prod.thumbnail_path, 'to', new_thumb)
      );
    end if;

    insert into public.products (
      id, project_id, category_id, name, slug, description, price, currency,
      thumbnail_path, status, ar_enabled, metadata, sort_order
    )
    values (
      new_product_id, copy_row.id, (category_map ->> prod.category_id::text)::uuid,
      prod.name, prod.slug, prod.description, prod.price, prod.currency,
      new_thumb, prod.status, prod.ar_enabled, prod.metadata, prod.sort_order
    );

    for asset in select * from public.model_assets where product_id = prod.id loop
      new_path := prefix || '/models/' || gen_random_uuid()::text
                  || coalesce(substring(asset.original_path from '\.[^./]+$'), '.glb');
      new_ar_path := null;

      if asset.ar_path is not null then
        new_ar_path := prefix || '/ar/' || gen_random_uuid()::text || '.glb';
        copies := copies || jsonb_build_array(
          jsonb_build_object('bucket', 'derived', 'from', asset.ar_path, 'to', new_ar_path)
        );
      end if;

      insert into public.model_assets (
        project_id, product_id, original_path, format, file_name, file_size, stats, issues,
        ar_path, ar_info
      )
      values (
        copy_row.id, new_product_id, new_path, asset.format, asset.file_name,
        asset.file_size, asset.stats, asset.issues,
        new_ar_path, case when new_ar_path is null then null else asset.ar_info end
      );
      copies := copies || jsonb_build_array(
        jsonb_build_object('bucket', 'originals', 'from', asset.original_path, 'to', new_path)
      );
    end loop;

    for img in select * from public.product_images where product_id = prod.id order by sort_order loop
      new_path := prefix || '/images/' || gen_random_uuid()::text
                  || coalesce(substring(img.path from '\.[^./]+$'), '.jpg');
      insert into public.product_images (project_id, product_id, path, alt, sort_order)
      values (copy_row.id, new_product_id, new_path, img.alt, img.sort_order);
      copies := copies || jsonb_build_array(
        jsonb_build_object('bucket', 'originals', 'from', img.path, 'to', new_path)
      );
    end loop;

    insert into public.appearance_configs (project_id, product_id, configuration, schema_version)
    select copy_row.id, new_product_id, configuration, schema_version
    from public.appearance_configs
    where product_id = prod.id;

    insert into public.ar_configs (project_id, product_id, configuration)
    select copy_row.id, new_product_id, configuration
    from public.ar_configs
    where product_id = prod.id;
  end loop;

  return jsonb_build_object('project', to_jsonb(copy_row), 'copies', copies, 'productMap', product_map);
end;
$$;

revoke all on function public.duplicate_project(uuid) from public, anon;
grant execute on function public.duplicate_project(uuid) to authenticated;
