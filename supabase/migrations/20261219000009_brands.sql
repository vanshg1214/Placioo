-- =============================================================================
-- Migration 9: brands
--
-- A brand (a client of the studio) owns the public address of its links and
-- groups its collections (stored as projects):
--
--   /p/<brand>                      the brand's page (its live collections)
--   /p/<brand>/<product>            a product (what links and QR codes open)
--   /p/<brand>/collections/<slug>   one collection's catalogue page
--   /embed/<brand>/<product>        the 3D viewer for other websites
--
-- Collections still publish one at a time (published_sites stays per project),
-- so updating one collection never rebuilds the whole brand. A collection's
-- address is now unique within its brand, and product addresses are kept
-- unique within a brand.
--
-- Existing data: every account with projects gets one brand (named after its
-- company, or "My brand"), and its projects move into it.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- brands
-- ---------------------------------------------------------------------------
create table public.brands (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  name         text not null check (char_length(trim(name)) between 1 and 80),
  slug         text not null unique
                 check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 40)
                 -- Mirrors RESERVED_SLUGS in src/lib/catalog/slug.ts.
                 check (slug <> all (array['admin','api','app','assets','auth','ar','billing','catalog','dashboard','docs','editor','help','embed','login','logout','models','new','overview','preview','projects','published','settings','share','signup','static','store','stores','studio','support','www'])),
  description  text not null default '' check (char_length(description) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index brands_user_idx on public.brands (user_id, name);

create trigger brands_set_updated_at
  before update on public.brands
  for each row execute function public.set_updated_at();

alter table public.brands enable row level security;

create policy "brands: owner"
  on public.brands for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "brands: account must be active"
  on public.brands as restrictive for all to authenticated
  using ((select public.is_account_active()))
  with check ((select public.is_account_active()));

revoke all on public.brands from anon;

create or replace function public.owns_brand(p_brand_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.brands b
    where b.id = p_brand_id and b.user_id = (select auth.uid())
  );
$$;

revoke all on function public.owns_brand(uuid) from public, anon;
grant execute on function public.owns_brand(uuid) to authenticated;

-- A free platform-wide brand address made from a name (used for existing data only).
create or replace function public.free_brand_slug(p_name text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  base       text;
  candidate  text;
  suffix     int := 1;
begin
  base := trim(both '-' from lower(regexp_replace(coalesce(p_name, ''), '[^a-zA-Z0-9]+', '-', 'g')));
  base := trim(both '-' from left(base, 36));
  if char_length(base) < 3 or base = any (array['admin','api','app','assets','auth','ar','billing','catalog','dashboard','docs','editor','help','embed','login','logout','models','new','overview','preview','projects','published','settings','share','signup','static','store','stores','studio','support','www']) then
    base := trim(both '-' from left(coalesce(nullif(base, ''), 'my-brand') || '-3d', 36));
  end if;
  candidate := base;
  while exists (select 1 from public.brands b where b.slug = candidate) loop
    suffix := suffix + 1;
    candidate := base || '-' || suffix::text;
  end loop;
  return candidate;
end;
$$;

revoke all on function public.free_brand_slug(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- projects (collections) belong to a brand
-- ---------------------------------------------------------------------------
alter table public.projects add column brand_id uuid references public.brands (id) on delete cascade;

do $$
declare
  owner record;
  new_brand uuid;
begin
  for owner in
    select distinct pr.user_id, coalesce(nullif(trim(p.company_name), ''), 'My brand') as brand_name
    from public.projects pr
    join public.profiles p on p.id = pr.user_id
    where pr.brand_id is null
  loop
    insert into public.brands (user_id, name, slug)
    values (owner.user_id, left(owner.brand_name, 80), public.free_brand_slug(owner.brand_name))
    returning id into new_brand;

    update public.projects set brand_id = new_brand where user_id = owner.user_id and brand_id is null;
  end loop;
end;
$$;

alter table public.projects alter column brand_id set not null;
create index projects_brand_idx on public.projects (brand_id, updated_at desc);

-- A collection can only be put in (or moved to) a brand of the same owner.
create policy "projects: brand must be the owner's"
  on public.projects as restrictive for all to authenticated
  using (true)
  with check (public.owns_brand(brand_id));

-- Collection summaries now say which brand they belong to (new column at the end).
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
  p.updated_at,
  p.brand_id
from public.projects p;

-- ---------------------------------------------------------------------------
-- Product addresses are unique within a brand (links are /p/<brand>/<product>).
-- A given address that is taken in the brand (e.g. a copied collection) gets a suffix.
-- ---------------------------------------------------------------------------
create or replace function public.products_assign_slug()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  base       text;
  candidate  text;
  suffix     int := 1;
  brand      uuid;
begin
  select pj.brand_id into brand from public.projects pj where pj.id = new.project_id;

  if new.slug is not null and new.slug <> '' then
    base := new.slug;
  else
    base := trim(both '-' from lower(regexp_replace(new.name, '[^a-zA-Z0-9]+', '-', 'g')));
    base := trim(both '-' from left(base, 60));
    if base = '' then
      base := 'product';
    end if;
  end if;

  candidate := base;
  while exists (
    select 1 from public.products p
    join public.projects pj on pj.id = p.project_id
    where p.slug = candidate
      and p.id <> new.id
      and (pj.brand_id = brand or p.project_id = new.project_id)
  ) loop
    suffix := suffix + 1;
    candidate := left(base, 60 - char_length(suffix::text) - 1) || '-' || suffix::text;
  end loop;

  new.slug := candidate;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- duplicate_project (v6): the copy stays in the same brand.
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

  insert into public.projects (user_id, brand_id, name, description, status)
  values (
    source_row.user_id,
    source_row.brand_id,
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

-- ---------------------------------------------------------------------------
-- published_sites: a collection's address is unique within its brand
-- ---------------------------------------------------------------------------
alter table public.published_sites add column brand_id uuid references public.brands (id) on delete cascade;

update public.published_sites s set brand_id = pr.brand_id from public.projects pr where pr.id = s.project_id;

alter table public.published_sites alter column brand_id set not null;
alter table public.published_sites drop constraint published_sites_slug_key;
alter table public.published_sites add constraint published_sites_brand_slug_key unique (brand_id, slug);

-- The brand always follows the collection; clients cannot point a site at another brand.
create or replace function public.published_sites_set_brand()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select pr.brand_id into new.brand_id from public.projects pr where pr.id = new.project_id;
  return new;
end;
$$;

create trigger published_sites_set_brand
  before insert or update on public.published_sites
  for each row execute function public.published_sites_set_brand();

-- ---------------------------------------------------------------------------
-- Public entry points (the ONLY things anonymous visitors can call).
-- A brand serves nothing while its owner is suspended; taken-down or stopped
-- collections are left out. Each returns the brand's CURRENT name and address
-- with frozen snapshots, never anything else.
-- ---------------------------------------------------------------------------
drop function if exists public.get_published_site(text);
drop function if exists public.is_site_slug_available(text, uuid);

create or replace function public.brand_public_json(p_brand public.brands)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('slug', p_brand.slug, 'name', p_brand.name, 'description', p_brand.description);
$$;

revoke all on function public.brand_public_json(public.brands) from public, anon, authenticated;

-- The live collection of a brand that shares this product (the most recent, should two ever).
create or replace function public.get_brand_product(p_brand text, p_product text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('brand', public.brand_public_json(b), 'collection', s.snapshot)
  from public.brands b
  join public.profiles owner on owner.id = b.user_id and owner.status = 'active'
  join public.published_sites s on s.brand_id = b.id and s.is_published and s.taken_down_at is null
  where b.slug = lower(p_brand)
    and s.snapshot -> 'products' @> jsonb_build_array(jsonb_build_object('slug', lower(p_product)))
  order by s.published_at desc
  limit 1;
$$;

create or replace function public.get_brand_collection(p_brand text, p_collection text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('brand', public.brand_public_json(b), 'collection', s.snapshot)
  from public.brands b
  join public.profiles owner on owner.id = b.user_id and owner.status = 'active'
  join public.published_sites s on s.brand_id = b.id and s.is_published and s.taken_down_at is null
  where b.slug = lower(p_brand) and s.slug = lower(p_collection);
$$;

-- The brand with all its live collections (oldest first), or null for an unknown or offline brand.
create or replace function public.get_brand_site(p_brand text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'brand', public.brand_public_json(b),
    'collections', coalesce((
      select jsonb_agg(s.snapshot order by s.published_at)
      from public.published_sites s
      where s.brand_id = b.id and s.is_published and s.taken_down_at is null
    ), '[]'::jsonb)
  )
  from public.brands b
  join public.profiles owner on owner.id = b.user_id and owner.status = 'active'
  where b.slug = lower(p_brand);
$$;

revoke all on function public.get_brand_product(text, text) from public;
revoke all on function public.get_brand_collection(text, text) from public;
revoke all on function public.get_brand_site(text) from public;
grant execute on function public.get_brand_product(text, text) to anon, authenticated;
grant execute on function public.get_brand_collection(text, text) to anon, authenticated;
grant execute on function public.get_brand_site(text) to anon, authenticated;

-- Is this brand address free (for p_brand_id, when changing it)? Signed-in users only.
create or replace function public.is_brand_slug_available(p_slug text, p_brand_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.brands b
    where b.slug = lower(p_slug) and (p_brand_id is null or b.id <> p_brand_id)
  );
$$;

revoke all on function public.is_brand_slug_available(text, uuid) from public, anon;
grant execute on function public.is_brand_slug_available(text, uuid) to authenticated;

-- Is this collection address free within the collection's brand? Only for the owner's own collection.
create or replace function public.is_collection_slug_available(p_slug text, p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.owns_project(p_project_id) and not exists (
    select 1
    from public.published_sites s
    join public.projects pr on pr.id = p_project_id
    where s.brand_id = pr.brand_id and s.slug = lower(p_slug) and s.project_id <> p_project_id
  );
$$;

revoke all on function public.is_collection_slug_available(text, uuid) from public, anon;
grant execute on function public.is_collection_slug_available(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin: sites show the brand's address (unchanged otherwise)
-- ---------------------------------------------------------------------------
-- One account: profile, numbers, projects with their sites.
create or replace function public.admin_get_user(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  account public.profiles;
begin
  perform public.assert_admin();

  select * into account from public.profiles where id = p_user_id;
  if not found then
    return null;
  end if;

  return public.account_json(account)
    || jsonb_build_object(
      'stats', public.account_stats(p_user_id),
      'projects', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', pr.id,
          'name', pr.name,
          'status', pr.status,
          'createdAt', pr.created_at,
          'updatedAt', pr.updated_at,
          'products', (select count(*) from public.products pd where pd.project_id = pr.id),
          'arReady', (select count(*) from public.model_assets ma where ma.project_id = pr.id and ma.ar_path is not null),
          'site', (
            select jsonb_build_object(
              'id', s.id,
              'slug', s.slug,
              'brandSlug', b.slug,
              'isPublished', s.is_published,
              'version', s.version,
              'publishedAt', s.published_at,
              'products', public.snapshot_product_count(s.snapshot),
              'takenDownAt', s.taken_down_at,
              'takenDownReason', s.taken_down_reason
            )
            from public.published_sites s
            left join public.brands b on b.id = s.brand_id
            where s.project_id = pr.id
          )
        ) order by pr.updated_at desc), '[]'::jsonb)
        from public.projects pr
        where pr.user_id = p_user_id
      )
    );
end;
$$;

create or replace function public.admin_list_sites(
  p_search  text default null,
  p_status  text default null,
  p_limit   int default 50,
  p_offset  int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  pattern text;
  result  jsonb;
begin
  perform public.assert_admin();

  if nullif(trim(p_search), '') is not null then
    pattern := '%' || replace(replace(replace(trim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with matched as (
    select s.*, pr.name as project_name, b.slug as brand_slug, b.name as brand_name,
      owner.email as owner_email, owner.status as owner_status
    from public.published_sites s
    join public.projects pr on pr.id = s.project_id
    left join public.brands b on b.id = s.brand_id
    join public.profiles owner on owner.id = s.user_id
    where (pattern is null or s.slug ilike pattern or b.slug ilike pattern or b.name ilike pattern or pr.name ilike pattern or owner.email ilike pattern)
      and (
        nullif(p_status, '') is null
        or (p_status = 'live' and s.is_published and s.taken_down_at is null)
        or (p_status = 'unpublished' and not s.is_published and s.taken_down_at is null)
        or (p_status = 'taken_down' and s.taken_down_at is not null)
      )
  ),
  page as (
    select m.*, count(*) over () as total
    from matched m
    order by m.published_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', coalesce(max(page.total), 0),
    'sites', coalesce(jsonb_agg(jsonb_build_object(
      'id', page.id,
      'slug', page.slug,
      'brandSlug', page.brand_slug,
      'brandName', page.brand_name,
      'projectId', page.project_id,
      'projectName', page.project_name,
      'userId', page.user_id,
      'ownerEmail', page.owner_email,
      'ownerStatus', page.owner_status,
      'isPublished', page.is_published,
      'version', page.version,
      'publishedAt', page.published_at,
      'products', public.snapshot_product_count(page.snapshot),
      'takenDownAt', page.taken_down_at,
      'takenDownReason', page.taken_down_reason
    ) order by page.published_at desc), '[]'::jsonb)
  )
  into result
  from page;

  return result;
end;
$$;
