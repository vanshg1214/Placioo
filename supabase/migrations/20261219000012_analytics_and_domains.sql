-- =============================================================================
-- 000012 — Product analytics and custom domains
--
-- Analytics: daily totals per live product and source (link, QR code, 3D viewer
-- embed, collection widget, AR button). Only counts are stored: no cookies,
-- visitor IDs, IP addresses or user agents. Visitors can't write the table;
-- record_product_event() is the only way in, and it only counts live products.
--
-- Custom domains: a brand's website on its own address (ar.example.com). The
-- app's proxy asks brand_for_domain() which brand a host belongs to.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Analytics
-- -----------------------------------------------------------------------------

create table if not exists public.product_stats (
  brand_id      uuid not null references public.brands (id) on delete cascade,
  -- The product's id as published (products can be deleted while their numbers stay).
  product_id    text not null check (char_length(product_id) <= 64),
  product_slug  text not null check (product_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(product_slug) <= 120),
  day           date not null,
  source        text not null check (source in ('link', 'qr', 'embed', 'widget', 'button')),
  views         integer not null default 0 check (views >= 0),
  interactions  integer not null default 0 check (interactions >= 0),
  ar_starts     integer not null default 0 check (ar_starts >= 0),
  primary key (brand_id, product_id, day, source)
);

create index if not exists product_stats_brand_day_idx on public.product_stats (brand_id, day);

alter table public.product_stats enable row level security;

drop policy if exists "Owners read their brands' numbers" on public.product_stats;
create policy "Owners read their brands' numbers" on public.product_stats
  for select to authenticated
  using (public.owns_brand(brand_id));

-- No insert, update or delete policies: only record_product_event() writes.
revoke insert, update, delete on public.product_stats from anon, authenticated;

-- Counts one event for a live product. Unknown, offline or malformed input is ignored silently.
create or replace function public.record_product_event(p_brand text, p_product text, p_kind text, p_source text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_brand_id uuid;
  v_product_id text;
begin
  if p_kind is null or p_kind not in ('view', 'interact', 'ar') then return; end if;
  if p_source is null or p_source not in ('link', 'qr', 'embed', 'widget', 'button') then return; end if;
  if p_brand is null or p_brand !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_brand) > 40 then return; end if;
  if p_product is null or p_product !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_product) > 120 then return; end if;

  select b.id, item ->> 'id'
    into v_brand_id, v_product_id
  from public.brands b
  join public.profiles owner on owner.id = b.user_id and owner.status = 'active'
  join public.published_sites s on s.brand_id = b.id and s.is_published and s.taken_down_at is null
  cross join lateral jsonb_array_elements(s.snapshot -> 'products') item
  where b.slug = p_brand and item ->> 'slug' = p_product
  order by s.published_at desc
  limit 1;

  if v_brand_id is null or v_product_id is null or char_length(v_product_id) > 64 then return; end if;

  insert into public.product_stats as ps (brand_id, product_id, product_slug, day, source, views, interactions, ar_starts)
  values (
    v_brand_id, v_product_id, p_product, (now() at time zone 'utc')::date, p_source,
    (p_kind = 'view')::int, (p_kind = 'interact')::int, (p_kind = 'ar')::int
  )
  on conflict (brand_id, product_id, day, source) do update set
    views        = ps.views + excluded.views,
    interactions = ps.interactions + excluded.interactions,
    ar_starts    = ps.ar_starts + excluded.ar_starts,
    product_slug = excluded.product_slug;
end;
$$;

revoke all on function public.record_product_event(text, text, text, text) from public;
grant execute on function public.record_product_event(text, text, text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Custom domains
-- -----------------------------------------------------------------------------

alter table public.brands
  add column if not exists custom_domain text;

alter table public.brands
  drop constraint if exists brands_custom_domain_check;
-- Mirrors normalizeDomain() in src/lib/domains.ts: lower-case host names only.
alter table public.brands
  add constraint brands_custom_domain_check check (
    custom_domain is null or (
      char_length(custom_domain) between 4 and 253
      and custom_domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
    )
  );

create unique index if not exists brands_custom_domain_key on public.brands (custom_domain) where custom_domain is not null;

-- Which brand's website a host shows: its address, or null for an unknown host or an offline brand.
create or replace function public.brand_for_domain(p_domain text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select b.slug
  from public.brands b
  join public.profiles owner on owner.id = b.user_id and owner.status = 'active'
  where b.custom_domain = lower(p_domain);
$$;

revoke all on function public.brand_for_domain(text) from public;
grant execute on function public.brand_for_domain(text) to anon, authenticated;

-- The delivery page also shows the brand's own domain.
create or replace function public.get_brand_kit(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'brand', public.brand_public_json(b) || jsonb_build_object('site', b.site_config, 'domain', b.custom_domain),
    'collections', coalesce((
      select jsonb_agg(s.snapshot order by s.published_at)
      from public.published_sites s
      where s.brand_id = b.id and s.is_published and s.taken_down_at is null
    ), '[]'::jsonb),
    'preparedBy', owner.company_name
  )
  from public.brands b
  join public.profiles owner on owner.id = b.user_id and owner.status = 'active'
  where p_token ~ '^[A-Za-z0-9]{20,64}$' and b.kit_token = p_token;
$$;

revoke all on function public.get_brand_kit(text) from public;
grant execute on function public.get_brand_kit(text) to anon, authenticated;
