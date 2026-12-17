-- =============================================================================
-- Phase 3 — 3D editor: saved appearance per product and reusable look presets
--
--   appearance_configs  one saved editor state per product (lights, environment,
--                       material overrides, transform, camera). The original
--                       model file is never modified; this is only data.
--   look_presets        user-saved lighting looks, reusable across the
--                       project's products. Built-in presets live in code.
--
-- Configuration is validated by the app (Zod, schema_version). The database
-- only guarantees ownership and a size cap.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- appearance_configs
-- ---------------------------------------------------------------------------
create table public.appearance_configs (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null,
  product_id     uuid not null unique,
  configuration  jsonb not null check (octet_length(configuration::text) <= 200000),
  schema_version int not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint appearance_configs_product_fk
    foreign key (product_id, project_id)
    references public.products (id, project_id)
    on delete cascade
);

create index appearance_configs_project_idx on public.appearance_configs (project_id);

create trigger appearance_configs_set_updated_at
  before update on public.appearance_configs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- look_presets
-- ---------------------------------------------------------------------------
create table public.look_presets (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 40),
  configuration  jsonb not null check (octet_length(configuration::text) <= 50000),
  created_at     timestamptz not null default now()
);

create unique index look_presets_project_name_idx on public.look_presets (project_id, lower(name));

-- ---------------------------------------------------------------------------
-- Row Level Security: owners only, through the project
-- ---------------------------------------------------------------------------
alter table public.appearance_configs enable row level security;
alter table public.look_presets       enable row level security;

create policy "appearance_configs: project owner"
  on public.appearance_configs for all to authenticated
  using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

create policy "look_presets: project owner"
  on public.look_presets for all to authenticated
  using (public.owns_project(project_id))
  with check (public.owns_project(project_id));

revoke all on public.appearance_configs, public.look_presets from anon;

-- ---------------------------------------------------------------------------
-- duplicate_project (v3): also copies saved appearances and look presets.
-- Same contract as v2: returns { project, copies } and the client copies files.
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

  insert into public.look_presets (project_id, name, configuration)
  select copy_row.id, name, configuration
  from public.look_presets
  where project_id = p_project_id;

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

    insert into public.appearance_configs (project_id, product_id, configuration, schema_version)
    select copy_row.id, new_product_id, configuration, schema_version
    from public.appearance_configs
    where product_id = prod.id;
  end loop;

  return jsonb_build_object('project', to_jsonb(copy_row), 'copies', copies);
end;
$$;

revoke all on function public.duplicate_project(uuid) from public, anon;
grant execute on function public.duplicate_project(uuid) to authenticated;
