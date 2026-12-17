-- =============================================================================
-- Phase 2 — Products, 3D model assets, categories and private file storage
--
-- Ownership model: every child table carries project_id and is guarded by
-- public.owns_project(project_id). Composite foreign keys (id, project_id)
-- make it impossible to attach a row to another project's product or category.
--
-- Storage: two PRIVATE buckets. The first path segment must equal the
-- caller's user id, which is what the storage policies below enforce.
--   originals/{user}/{project}/{product}/models/{file}.glb   model uploads (never modified)
--   originals/{user}/{project}/{product}/images/{file}.ext   product photos
--   derived/{user}/{project}/{product}/thumb.webp            generated thumbnails
-- The public "published" bucket arrives with publishing (Phase 5).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  constraint categories_id_project_key unique (id, project_id)
);

create unique index categories_project_name_idx on public.categories (project_id, lower(name));

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
create table public.products (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  category_id     uuid,
  name            text not null check (char_length(name) between 1 and 100),
  -- '' is replaced by the BEFORE INSERT trigger below before checks run.
  slug            text not null default '' check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description     text not null default '' check (char_length(description) <= 2000),
  price           numeric(12, 2) check (price is null or price >= 0),
  currency        text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  thumbnail_path  text,
  status          text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  ar_enabled      boolean not null default true,
  metadata        jsonb not null default '{}'::jsonb,
  sort_order      int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint products_project_slug_key unique (project_id, slug),
  constraint products_id_project_key unique (id, project_id),
  -- Deleting a category un-assigns its products instead of deleting them.
  constraint products_category_fk
    foreign key (category_id, project_id)
    references public.categories (id, project_id)
    on delete set null (category_id)
);

create index products_project_idx on public.products (project_id, created_at desc);
create index products_category_idx on public.products (category_id);

create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

create or replace function public.products_assign_slug()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  base       text;
  candidate  text;
  suffix     int := 1;
begin
  if new.slug is not null and new.slug <> '' then
    return new;
  end if;

  base := trim(both '-' from lower(regexp_replace(new.name, '[^a-zA-Z0-9]+', '-', 'g')));
  base := trim(both '-' from left(base, 60));
  if base = '' then
    base := 'product';
  end if;

  candidate := base;
  while exists (
    select 1 from public.products p
    where p.project_id = new.project_id and p.slug = candidate
  ) loop
    suffix := suffix + 1;
    candidate := left(base, 60 - char_length(suffix::text) - 1) || '-' || suffix::text;
  end loop;

  new.slug := candidate;
  return new;
end;
$$;

create trigger products_assign_slug
  before insert on public.products
  for each row execute function public.products_assign_slug();

-- ---------------------------------------------------------------------------
-- model_assets: exactly one 3D model per product.
-- original_path points into the private "originals" bucket and is immutable
-- in meaning: replacing a model writes a NEW object and swaps this path.
-- ---------------------------------------------------------------------------
create table public.model_assets (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null,
  product_id     uuid not null unique,
  original_path  text not null,
  format         text not null check (format in ('glb', 'gltf')),
  file_name      text not null check (char_length(file_name) between 1 and 255),
  file_size      bigint not null check (file_size > 0),
  stats          jsonb not null default '{}'::jsonb,
  issues         jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now(),
  constraint model_assets_product_fk
    foreign key (product_id, project_id)
    references public.products (id, project_id)
    on delete cascade
);

create index model_assets_project_idx on public.model_assets (project_id);

-- ---------------------------------------------------------------------------
-- product_images (photos shown on product pages)
-- ---------------------------------------------------------------------------
create table public.product_images (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null,
  product_id  uuid not null,
  path        text not null,
  alt         text not null default '' check (char_length(alt) <= 200),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  constraint product_images_product_fk
    foreign key (product_id, project_id)
    references public.products (id, project_id)
    on delete cascade
);

create index product_images_product_idx on public.product_images (product_id, sort_order);

create or replace function public.product_images_enforce_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.product_images where product_id = new.product_id) >= 8 then
    raise exception 'image_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger product_images_enforce_limit
  before insert on public.product_images
  for each row execute function public.product_images_enforce_limit();

-- ---------------------------------------------------------------------------
-- Row Level Security: owners only, through the project.
-- ---------------------------------------------------------------------------
alter table public.categories     enable row level security;
alter table public.products       enable row level security;
alter table public.model_assets   enable row level security;
alter table public.product_images enable row level security;

create policy "categories: project owner"
  on public.categories for all to authenticated
  using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

create policy "products: project owner"
  on public.products for all to authenticated
  using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

create policy "model_assets: project owner"
  on public.model_assets for all to authenticated
  using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

create policy "product_images: project owner"
  on public.product_images for all to authenticated
  using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

revoke all on public.categories, public.products, public.model_assets, public.product_images
  from anon;

-- ---------------------------------------------------------------------------
-- project_summaries: real model counts, and a cover image taken from the most
-- recent product thumbnail when the project has none of its own.
-- ---------------------------------------------------------------------------
create or replace view public.project_summaries
with (security_invoker = true) as
select
  p.id,
  p.user_id,
  p.name,
  p.slug,
  p.description,
  coalesce(
    p.thumbnail_path,
    (
      select pr.thumbnail_path
      from public.products pr
      where pr.project_id = p.id and pr.thumbnail_path is not null
      order by pr.created_at desc
      limit 1
    )
  ) as thumbnail_path,
  p.status,
  (select count(*) from public.products pr where pr.project_id = p.id)::int as model_count,
  p.created_at,
  p.updated_at
from public.projects p;

-- ---------------------------------------------------------------------------
-- duplicate_project (v2): copies categories, products, model assets and image
-- rows, assigning NEW storage paths, and returns { project, copies }.
-- SQL cannot copy storage objects, so the client copies each listed
-- { bucket, from, to } pair afterwards and rolls the duplicate back on failure.
-- ---------------------------------------------------------------------------
drop function if exists public.duplicate_project(uuid);

create function public.duplicate_project(p_project_id uuid)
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
  copies           jsonb := '[]'::jsonb;
  new_category_id  uuid;
  new_product_id   uuid;
  new_path         text;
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

  for prod in
    select * from public.products where project_id = p_project_id order by sort_order, created_at
  loop
    new_product_id := gen_random_uuid();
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
      insert into public.model_assets (
        project_id, product_id, original_path, format, file_name, file_size, stats, issues
      )
      values (
        copy_row.id, new_product_id, new_path, asset.format, asset.file_name,
        asset.file_size, asset.stats, asset.issues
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
  end loop;

  return jsonb_build_object('project', to_jsonb(copy_row), 'copies', copies);
end;
$$;

revoke all on function public.duplicate_project(uuid) from public, anon;
grant execute on function public.duplicate_project(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage buckets (private) and policies
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'originals', 'originals', false, 52428800,
    array['model/gltf-binary', 'application/octet-stream', 'image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'derived', 'derived', false, 5242880,
    array['image/webp', 'image/png', 'image/jpeg']
  )
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Users may only touch objects whose first path segment is their own user id.
create policy "originals: owner read"
  on storage.objects for select to authenticated
  using (bucket_id = 'originals' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "originals: owner insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'originals' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "originals: owner update"
  on storage.objects for update to authenticated
  using (bucket_id = 'originals' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'originals' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "originals: owner delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'originals' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "derived: owner read"
  on storage.objects for select to authenticated
  using (bucket_id = 'derived' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "derived: owner insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'derived' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "derived: owner update"
  on storage.objects for update to authenticated
  using (bucket_id = 'derived' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'derived' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "derived: owner delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'derived' and (storage.foldername(name))[1] = (select auth.uid())::text);
