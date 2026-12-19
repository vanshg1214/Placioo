-- =============================================================================
-- 000010 — Brand websites
--
-- Each brand gets website settings (heading, intro, colours, contact details,
-- collection order…), edited with the AI chat on the brand's Website tab. The
-- website is the public page /p/<brand>: these settings plus the brand's live
-- collections. Saving the settings puts them live straight away.
--
-- The app validates and cleans the settings before saving and again when
-- reading them, so the database only bounds their size.
-- =============================================================================

alter table public.brands
  add column if not exists site_config jsonb not null default '{}'::jsonb;

alter table public.brands
  drop constraint if exists brands_site_config_check;
alter table public.brands
  add constraint brands_site_config_check
  check (jsonb_typeof(site_config) = 'object' and pg_column_size(site_config) <= 32768);

-- The brand page now also carries the website settings. (Product and collection
-- pages don't need them, so brand_public_json stays as it is.)
create or replace function public.get_brand_site(p_brand text)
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
    ), '[]'::jsonb)
  )
  from public.brands b
  join public.profiles owner on owner.id = b.user_id and owner.status = 'active'
  where b.slug = lower(p_brand);
$$;

revoke all on function public.get_brand_site(text) from public;
grant execute on function public.get_brand_site(text) to anon, authenticated;
