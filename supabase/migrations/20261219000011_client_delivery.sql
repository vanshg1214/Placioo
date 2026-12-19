-- =============================================================================
-- 000011 — Client delivery pages
--
-- A brand can have a private delivery page, /kit/<code>, that the agency sends to
-- the brand's team: every product's link, QR code, embed code and files, and the
-- AR files pack. The code is long and random; replacing it makes the old address
-- stop working, removing it takes the page offline.
--
-- Everything on the page is public anyway (the same live collections as the
-- brand's website), so the page only adds a way to find it all in one place.
-- =============================================================================

alter table public.brands
  add column if not exists kit_token text;

alter table public.brands
  drop constraint if exists brands_kit_token_check;
alter table public.brands
  add constraint brands_kit_token_check check (kit_token is null or kit_token ~ '^[A-Za-z0-9]{20,64}$');

create unique index if not exists brands_kit_token_key on public.brands (kit_token) where kit_token is not null;

-- The delivery page by its code: the brand's website data plus who prepared it.
-- Null for an unknown code or an offline brand.
create or replace function public.get_brand_kit(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'brand', public.brand_public_json(b) || jsonb_build_object('site', b.site_config),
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
