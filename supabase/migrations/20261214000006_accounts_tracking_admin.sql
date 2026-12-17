-- =============================================================================
-- Phase 6 — Accounts, tracking and the admin panel
--
--   profiles          gains email, company, role (user | admin), status
--                     (active | suspended), sign-up provider, terms acceptance
--                     and last sign-in. Users can edit ONLY their name, avatar
--                     and company; role and status are admin-controlled.
--   audit_events      append-only log of what happens on the platform, written
--                     by database triggers (never by the browser), so it cannot
--                     be skipped or forged.
--   admin_actions     every action an admin takes, with the reason.
--   Suspension        enforced in the database: a suspended account can read its
--                     own profile (to see why) and nothing else, and its public
--                     sites stop serving.
--   Takedowns         an admin can take a published site offline; the owner
--                     cannot undo it by republishing.
--   admin_* functions the only way to read across accounts. Each one checks
--                     that the caller is an active admin.
--
-- Admins can see account details, counts and activity. They cannot read users'
-- private files or edit their content.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- profiles: tracked fields
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column email             text,
  add column company_name      text check (company_name is null or char_length(company_name) between 1 and 100),
  add column role              text not null default 'user' check (role in ('user', 'admin')),
  add column status            text not null default 'active' check (status in ('active', 'suspended')),
  add column suspended_at      timestamptz,
  add column suspended_reason  text check (suspended_reason is null or char_length(suspended_reason) <= 500),
  add column signup_provider   text not null default 'email',
  add column terms_accepted_at timestamptz,
  add column last_sign_in_at   timestamptz,
  add column updated_at        timestamptz not null default now();

create index profiles_email_idx on public.profiles (lower(email));
create index profiles_created_idx on public.profiles (created_at desc);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Existing accounts: copy what Supabase Auth already knows.
update public.profiles p
set email           = u.email,
    last_sign_in_at = u.last_sign_in_at,
    signup_provider = coalesce(u.raw_app_meta_data ->> 'provider', 'email')
from auth.users u
where u.id = p.id;

-- Users may change only these columns of their own profile. Role, status,
-- email and the tracking fields are written by triggers and admin functions.
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, avatar_url, company_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Role and status helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.status = 'active' from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role = 'admin' and p.status = 'active' from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

revoke all on function public.is_account_active() from public, anon;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_account_active() to authenticated;
grant execute on function public.is_admin() to authenticated;

create or replace function public.assert_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.assert_admin() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- audit_events: what happened, to which account, done by whom
-- ---------------------------------------------------------------------------
create table public.audit_events (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  -- The account the event belongs to. Events go when the account is deleted.
  user_id       uuid not null references public.profiles (id) on delete cascade,
  -- Who did it: the user, an admin, or null for the system.
  actor_id      uuid,
  action        text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  -- No foreign keys: events must outlive the projects and products they mention.
  project_id    uuid,
  subject_id    uuid,
  subject_name  text check (subject_name is null or char_length(subject_name) <= 255),
  metadata      jsonb not null default '{}'::jsonb
);

create index audit_events_user_idx on public.audit_events (user_id, id desc);
create index audit_events_action_idx on public.audit_events (action, id desc);

-- Readable only through the admin functions below.
alter table public.audit_events enable row level security;
revoke all on public.audit_events from anon, authenticated;

-- Records an event for an account. Does nothing if the account no longer exists
-- (for example while it is being deleted), so tracking can never block a change.
create or replace function public.record_event(
  p_user_id     uuid,
  p_action      text,
  p_project_id  uuid default null,
  p_subject_id  uuid default null,
  p_subject     text default null,
  p_metadata    jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or not exists (select 1 from public.profiles where id = p_user_id) then
    return;
  end if;
  insert into public.audit_events (user_id, actor_id, action, project_id, subject_id, subject_name, metadata)
  values (p_user_id, (select auth.uid()), p_action, p_project_id, p_subject_id, left(p_subject, 255), coalesce(p_metadata, '{}'::jsonb));
end;
$$;

revoke all on function public.record_event(uuid, text, uuid, uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- admin_actions: every admin action, kept even if either account is deleted
-- ---------------------------------------------------------------------------
create table public.admin_actions (
  id              bigint generated always as identity primary key,
  created_at      timestamptz not null default now(),
  admin_id        uuid references public.profiles (id) on delete set null,
  admin_email     text,
  target_user_id  uuid references public.profiles (id) on delete set null,
  target_email    text,
  action          text not null,
  reason          text check (reason is null or char_length(reason) <= 500),
  details         jsonb not null default '{}'::jsonb
);

create index admin_actions_created_idx on public.admin_actions (id desc);
create index admin_actions_target_idx on public.admin_actions (target_user_id, id desc);

alter table public.admin_actions enable row level security;
revoke all on public.admin_actions from anon, authenticated;

create or replace function public.log_admin_action(
  p_target_user_id uuid,
  p_action         text,
  p_reason         text default null,
  p_details        jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_actions (admin_id, admin_email, target_user_id, target_email, action, reason, details)
  values (
    (select auth.uid()),
    (select email from public.profiles where id = (select auth.uid())),
    p_target_user_id,
    (select email from public.profiles where id = p_target_user_id),
    p_action,
    p_reason,
    coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.log_admin_action(uuid, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- New accounts and sign-ins (triggers on Supabase Auth's own table)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta      jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  provider  text := coalesce(new.raw_app_meta_data ->> 'provider', 'email');
begin
  insert into public.profiles (
    id, full_name, avatar_url, email, company_name, signup_provider, terms_accepted_at, last_sign_in_at
  )
  values (
    new.id,
    -- Email sign-ups send full_name; Google sends full_name and name.
    nullif(left(trim(coalesce(meta ->> 'full_name', meta ->> 'name', '')), 80), ''),
    nullif(left(coalesce(meta ->> 'avatar_url', meta ->> 'picture', ''), 1000), ''),
    new.email,
    nullif(left(trim(coalesce(meta ->> 'company_name', '')), 100), ''),
    provider,
    -- The sign-up form requires ticking the terms box; Google sign-in shows the
    -- terms next to its button, so continuing is acceptance.
    case when provider <> 'email' or (meta ->> 'terms_accepted') = 'true' then now() end,
    new.last_sign_in_at
  );

  perform public.record_event(new.id, 'user.signed_up', null, null, new.email, jsonb_build_object('provider', provider));
  return new;
end;
$$;

create or replace function public.handle_user_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email or new.last_sign_in_at is distinct from old.last_sign_in_at then
    update public.profiles
    set email = new.email, last_sign_in_at = new.last_sign_in_at
    where id = new.id;
  end if;

  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    perform public.record_event(new.id, 'user.email_confirmed', null, null, new.email);
  end if;
  if new.last_sign_in_at is not null and new.last_sign_in_at is distinct from old.last_sign_in_at then
    perform public.record_event(new.id, 'user.signed_in', null, null, new.email);
  end if;
  if new.email is distinct from old.email then
    perform public.record_event(new.id, 'user.email_changed', null, null, new.email, jsonb_build_object('from', old.email));
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update on auth.users
  for each row execute function public.handle_user_updated();

-- ---------------------------------------------------------------------------
-- Tracking triggers on the content tables
-- ---------------------------------------------------------------------------
create or replace function public.project_owner(p_project_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select user_id from public.projects where id = p_project_id;
$$;

revoke all on function public.project_owner(uuid) from public, anon, authenticated;

create or replace function public.track_projects()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.record_event(new.user_id, 'project.created', new.id, new.id, new.name);
  elsif tg_op = 'DELETE' then
    perform public.record_event(old.user_id, 'project.deleted', old.id, old.id, old.name);
  elsif new.name is distinct from old.name then
    perform public.record_event(new.user_id, 'project.renamed', new.id, new.id, new.name, jsonb_build_object('from', old.name));
  end if;
  return null;
end;
$$;

create trigger projects_track
  after insert or update or delete on public.projects
  for each row execute function public.track_projects();

-- Children of a deleted project are not logged one by one: their project is
-- already gone, so record_event finds no owner and the project.deleted event
-- stands for all of them.
create or replace function public.track_products()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.record_event(public.project_owner(new.project_id), 'product.created', new.project_id, new.id, new.name);
  elsif tg_op = 'DELETE' then
    perform public.record_event(public.project_owner(old.project_id), 'product.deleted', old.project_id, old.id, old.name);
  elsif new.status is distinct from old.status then
    perform public.record_event(
      public.project_owner(new.project_id), 'product.status_changed', new.project_id, new.id, new.name,
      jsonb_build_object('from', old.status, 'to', new.status)
    );
  end if;
  return null;
end;
$$;

create trigger products_track
  after insert or update or delete on public.products
  for each row execute function public.track_products();

create or replace function public.track_model_assets()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := public.project_owner(coalesce(new.project_id, old.project_id));
begin
  if tg_op = 'INSERT' then
    perform public.record_event(owner, 'model.uploaded', new.project_id, new.product_id, new.file_name,
      jsonb_build_object('file_size', new.file_size, 'format', new.format));
  elsif tg_op = 'UPDATE' then
    if new.original_path is distinct from old.original_path then
      perform public.record_event(owner, 'model.replaced', new.project_id, new.product_id, new.file_name,
        jsonb_build_object('file_size', new.file_size, 'format', new.format));
    end if;
    if new.ar_path is not null and new.ar_path is distinct from old.ar_path then
      perform public.record_event(owner, 'ar.generated', new.project_id, new.product_id, new.file_name);
    elsif new.ar_path is null and old.ar_path is not null then
      perform public.record_event(owner, 'ar.removed', new.project_id, new.product_id, new.file_name);
    end if;
  end if;
  return null;
end;
$$;

create trigger model_assets_track
  after insert or update on public.model_assets
  for each row execute function public.track_model_assets();

create or replace function public.track_published_sites()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  product_count int;
begin
  if tg_op = 'DELETE' then
    return null;
  end if;

  product_count := coalesce(jsonb_array_length(case when jsonb_typeof(new.snapshot -> 'products') = 'array' then new.snapshot -> 'products' end), 0);

  if new.is_published and (tg_op = 'INSERT' or not old.is_published or new.version is distinct from old.version) then
    perform public.record_event(new.user_id, 'site.published', new.project_id, new.id, new.slug,
      jsonb_build_object('version', new.version, 'products', product_count));
  elsif tg_op = 'UPDATE' and old.is_published and not new.is_published then
    perform public.record_event(new.user_id, 'site.unpublished', new.project_id, new.id, new.slug);
  end if;
  return null;
end;
$$;

create trigger published_sites_track
  after insert or update on public.published_sites
  for each row execute function public.track_published_sites();

-- ---------------------------------------------------------------------------
-- Suspension: restrictive policies are ANDed with the existing owner policies,
-- so a suspended account loses access to all of its data at once.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'projects', 'activity_log', 'categories', 'products', 'model_assets', 'product_images',
    'appearance_configs', 'look_presets', 'ar_configs', 'catalog_configs', 'published_sites'
  ] loop
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated
         using ((select public.is_account_active()))
         with check ((select public.is_account_active()))',
      t || ': account must be active', t
    );
  end loop;
end;
$$;

-- A suspended user may still read their profile (to see why), but not change it.
create policy "profiles: account must be active to update"
  on public.profiles as restrictive for update to authenticated
  using ((select public.is_account_active()))
  with check ((select public.is_account_active()));

create policy "storage: account must be active"
  on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('originals', 'derived', 'published') or (select public.is_account_active()))
  with check (bucket_id not in ('originals', 'derived', 'published') or (select public.is_account_active()));

-- ---------------------------------------------------------------------------
-- Takedowns
-- ---------------------------------------------------------------------------
alter table public.published_sites
  add column taken_down_at     timestamptz,
  add column taken_down_reason text check (taken_down_reason is null or char_length(taken_down_reason) <= 500);

-- Only an admin can set or clear a takedown; owners' writes keep the current value.
create or replace function public.published_sites_keep_takedown()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then
      new.taken_down_at := null;
      new.taken_down_reason := null;
    else
      new.taken_down_at := old.taken_down_at;
      new.taken_down_reason := old.taken_down_reason;
    end if;
  end if;
  return new;
end;
$$;

create trigger published_sites_keep_takedown
  before insert or update on public.published_sites
  for each row execute function public.published_sites_keep_takedown();

-- An owner cannot delete a taken-down site to free its address and start over.
create policy "published_sites: taken-down sites cannot be deleted"
  on public.published_sites as restrictive for delete to authenticated
  using (taken_down_at is null);

-- Public pages serve a site only if it is published, not taken down, and its owner is active.
create or replace function public.get_published_site(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select s.snapshot
  from public.published_sites s
  join public.profiles p on p.id = s.user_id
  where s.slug = lower(p_slug)
    and s.is_published
    and s.taken_down_at is null
    and p.status = 'active';
$$;

revoke all on function public.get_published_site(text) from public;
grant execute on function public.get_published_site(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin: reading
-- ---------------------------------------------------------------------------

-- Bytes stored per account across the private buckets and its public folders.
create or replace function public.storage_usage_by_user()
returns table (user_id uuid, bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select u.user_id, sum(u.bytes)::bigint
  from (
    select p.id as user_id, coalesce((o.metadata ->> 'size')::bigint, 0) as bytes
    from storage.objects o
    join public.profiles p on p.id::text = (storage.foldername(o.name))[1]
    where o.bucket_id in ('originals', 'derived')
    union all
    select pr.user_id, coalesce((o.metadata ->> 'size')::bigint, 0)
    from storage.objects o
    join public.catalog_configs c on c.public_id::text = (storage.foldername(o.name))[1]
    join public.projects pr on pr.id = c.project_id
    where o.bucket_id = 'published'
  ) u
  group by u.user_id;
$$;

revoke all on function public.storage_usage_by_user() from public, anon, authenticated;

-- Number of products in a site's live snapshot.
create or replace function public.snapshot_product_count(p_snapshot jsonb)
returns int
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_array_length(case when jsonb_typeof(p_snapshot -> 'products') = 'array' then p_snapshot -> 'products' end), 0);
$$;

-- Content counts for one account.
create or replace function public.account_stats(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'projects', (select count(*) from public.projects where user_id = p_user_id),
    'products', (select count(*) from public.products pd join public.projects pr on pr.id = pd.project_id where pr.user_id = p_user_id),
    'activeProducts', (select count(*) from public.products pd join public.projects pr on pr.id = pd.project_id
                       where pr.user_id = p_user_id and pd.status = 'active'),
    'arReady', (select count(*) from public.model_assets ma join public.projects pr on pr.id = ma.project_id
                where pr.user_id = p_user_id and ma.ar_path is not null),
    'liveSites', (select count(*) from public.published_sites s
                  where s.user_id = p_user_id and s.is_published and s.taken_down_at is null),
    'publishedProducts', (select coalesce(sum(public.snapshot_product_count(s.snapshot)), 0) from public.published_sites s
                          where s.user_id = p_user_id and s.is_published and s.taken_down_at is null),
    'storageBytes', coalesce((select bytes from public.storage_usage_by_user() where user_id = p_user_id), 0)
  );
$$;

revoke all on function public.account_stats(uuid) from public, anon, authenticated;

create or replace function public.account_json(p public.profiles)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'email', p.email,
    'fullName', p.full_name,
    'companyName', p.company_name,
    'avatarUrl', p.avatar_url,
    'role', p.role,
    'status', p.status,
    'suspendedAt', p.suspended_at,
    'suspendedReason', p.suspended_reason,
    'signupProvider', p.signup_provider,
    'termsAcceptedAt', p.terms_accepted_at,
    'emailConfirmedAt', (select u.email_confirmed_at from auth.users u where u.id = p.id),
    'createdAt', p.created_at,
    'lastSignInAt', p.last_sign_in_at
  );
$$;

revoke all on function public.account_json(public.profiles) from public, anon, authenticated;

-- Platform totals and sign-ups per day (last 30 days).
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'users', jsonb_build_object(
      'total', (select count(*) from public.profiles),
      'active', (select count(*) from public.profiles where status = 'active'),
      'suspended', (select count(*) from public.profiles where status = 'suspended'),
      'admins', (select count(*) from public.profiles where role = 'admin'),
      'new7d', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
      'new30d', (select count(*) from public.profiles where created_at >= now() - interval '30 days'),
      'activeLast7d', (select count(*) from public.profiles where last_sign_in_at >= now() - interval '7 days')
    ),
    'content', jsonb_build_object(
      'projects', (select count(*) from public.projects),
      'products', (select count(*) from public.products),
      'arReady', (select count(*) from public.model_assets where ar_path is not null),
      'liveSites', (select count(*) from public.published_sites where is_published and taken_down_at is null),
      'takenDownSites', (select count(*) from public.published_sites where taken_down_at is not null),
      'publishedProducts', (select coalesce(sum(public.snapshot_product_count(snapshot)), 0)
                            from public.published_sites where is_published and taken_down_at is null),
      'storageBytes', (select coalesce(sum(bytes), 0) from public.storage_usage_by_user())
    ),
    'signupsByDay', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'count', d.n) order by d.day), '[]'::jsonb)
      from (
        select g.day::date as day,
               (select count(*) from public.profiles p where p.created_at >= g.day and p.created_at < g.day + interval '1 day') as n
        from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') as g(day)
      ) d
    )
  );
end;
$$;

-- Accounts with their numbers. Filters: search (email, name, company), status
-- ('active' | 'suspended' | 'admin'). Sort: newest | oldest | last_active |
-- most_products | most_published | most_storage.
create or replace function public.admin_list_users(
  p_search  text default null,
  p_status  text default null,
  p_sort    text default 'newest',
  p_limit   int default 25,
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
    select p as account, p.created_at, p.last_sign_in_at, public.account_stats(p.id) as stats
    from public.profiles p
    where (pattern is null or p.email ilike pattern or p.full_name ilike pattern or p.company_name ilike pattern)
      and (
        nullif(p_status, '') is null
        or (p_status in ('active', 'suspended') and p.status = p_status)
        or (p_status = 'admin' and p.role = 'admin')
      )
  ),
  page as (
    select m.*, count(*) over () as total,
           row_number() over (
             order by
               case when p_sort = 'oldest' then m.created_at end asc,
               case when p_sort = 'last_active' then m.last_sign_in_at end desc nulls last,
               case when p_sort = 'most_products' then (m.stats ->> 'products')::int end desc,
               case when p_sort = 'most_published' then (m.stats ->> 'publishedProducts')::int end desc,
               case when p_sort = 'most_storage' then (m.stats ->> 'storageBytes')::bigint end desc,
               m.created_at desc
           ) as position
    from matched m
  )
  select jsonb_build_object(
    'total', coalesce((select max(total) from page), 0),
    'users', coalesce((
      select jsonb_agg(public.account_json(pg.account) || jsonb_build_object('stats', pg.stats) order by pg.position)
      from page pg
      where pg.position > greatest(coalesce(p_offset, 0), 0)
        and pg.position <= greatest(coalesce(p_offset, 0), 0) + least(greatest(coalesce(p_limit, 25), 1), 500)
    ), '[]'::jsonb)
  )
  into result;

  return result;
end;
$$;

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
              'isPublished', s.is_published,
              'version', s.version,
              'publishedAt', s.published_at,
              'products', public.snapshot_product_count(s.snapshot),
              'takenDownAt', s.taken_down_at,
              'takenDownReason', s.taken_down_reason
            )
            from public.published_sites s where s.project_id = pr.id
          )
        ) order by pr.updated_at desc), '[]'::jsonb)
        from public.projects pr
        where pr.user_id = p_user_id
      )
    );
end;
$$;

-- Activity feed, newest first. Optional filters: one account, an action or an
-- action group ('site' matches every 'site.*'). Paged with p_before (an event id).
create or replace function public.admin_list_events(
  p_user_id  uuid default null,
  p_action   text default null,
  p_before   bigint default null,
  p_limit    int default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  page_size int := least(greatest(coalesce(p_limit, 50), 1), 200);
  rows      jsonb;
begin
  perform public.assert_admin();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'createdAt', e.created_at,
    'action', e.action,
    'userId', e.user_id,
    'userEmail', owner.email,
    'actorId', e.actor_id,
    'actorEmail', actor.email,
    'projectId', e.project_id,
    'subjectId', e.subject_id,
    'subjectName', e.subject_name,
    'metadata', e.metadata
  ) order by e.id desc), '[]'::jsonb)
  into rows
  from (
    select * from public.audit_events ev
    where (p_user_id is null or ev.user_id = p_user_id)
      and (
        nullif(p_action, '') is null
        or ev.action = p_action
        or (position('.' in p_action) = 0 and ev.action like p_action || '.%')
      )
      and (p_before is null or ev.id < p_before)
    order by ev.id desc
    limit page_size
  ) e
  left join public.profiles owner on owner.id = e.user_id
  left join public.profiles actor on actor.id = e.actor_id;

  return jsonb_build_object(
    'events', rows,
    'nextBefore', case when jsonb_array_length(rows) = page_size then (rows -> -1 ->> 'id')::bigint end
  );
end;
$$;

-- Every site on the platform. Status filter: 'live' | 'unpublished' | 'taken_down'.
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
    select s.*, pr.name as project_name, owner.email as owner_email, owner.status as owner_status
    from public.published_sites s
    join public.projects pr on pr.id = s.project_id
    join public.profiles owner on owner.id = s.user_id
    where (pattern is null or s.slug ilike pattern or pr.name ilike pattern or owner.email ilike pattern)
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

-- What admins did, newest first.
create or replace function public.admin_list_actions(
  p_user_id  uuid default null,
  p_before   bigint default null,
  p_limit    int default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  page_size int := least(greatest(coalesce(p_limit, 50), 1), 200);
  rows      jsonb;
begin
  perform public.assert_admin();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'createdAt', a.created_at,
    'adminId', a.admin_id,
    'adminEmail', a.admin_email,
    'targetUserId', a.target_user_id,
    'targetEmail', a.target_email,
    'action', a.action,
    'reason', a.reason,
    'details', a.details
  ) order by a.id desc), '[]'::jsonb)
  into rows
  from (
    select * from public.admin_actions x
    where (p_user_id is null or x.target_user_id = p_user_id)
      and (p_before is null or x.id < p_before)
    order by x.id desc
    limit page_size
  ) a;

  return jsonb_build_object(
    'actions', rows,
    'nextBefore', case when jsonb_array_length(rows) = page_size then (rows -> -1 ->> 'id')::bigint end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: actions. Each one is limited, explained and logged.
-- ---------------------------------------------------------------------------

-- Suspend or reactivate an account. Admins cannot change their own status, and
-- an admin must be demoted before being suspended.
create or replace function public.admin_set_user_status(p_user_id uuid, p_status text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  account public.profiles;
  reason  text := nullif(trim(p_reason), '');
begin
  perform public.assert_admin();

  if p_status not in ('active', 'suspended') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'cannot_change_self' using errcode = 'P0001';
  end if;

  select * into account from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  if p_status = 'suspended' and account.role = 'admin' then
    raise exception 'admin_must_be_demoted' using errcode = 'P0001';
  end if;
  if p_status = 'suspended' and (reason is null or char_length(reason) > 500) then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if account.status = p_status then
    return public.account_json(account);
  end if;

  update public.profiles
  set status = p_status,
      suspended_at = case when p_status = 'suspended' then now() end,
      suspended_reason = case when p_status = 'suspended' then reason end
  where id = p_user_id
  returning * into account;

  perform public.log_admin_action(p_user_id, case when p_status = 'suspended' then 'user.suspend' else 'user.reactivate' end, reason);
  perform public.record_event(p_user_id, case when p_status = 'suspended' then 'user.suspended' else 'user.reactivated' end,
    null, null, account.email, case when reason is null then '{}'::jsonb else jsonb_build_object('reason', reason) end);

  return public.account_json(account);
end;
$$;

-- Make an account an admin, or a regular user again. Admins cannot change their
-- own role, so the platform always keeps at least the admin doing the change.
create or replace function public.admin_set_user_role(p_user_id uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  account public.profiles;
begin
  perform public.assert_admin();

  if p_role not in ('user', 'admin') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'cannot_change_self' using errcode = 'P0001';
  end if;

  select * into account from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  if p_role = 'admin' and account.status <> 'active' then
    raise exception 'account_suspended' using errcode = 'P0001';
  end if;
  if account.role = p_role then
    return public.account_json(account);
  end if;

  update public.profiles set role = p_role where id = p_user_id returning * into account;

  perform public.log_admin_action(p_user_id, case when p_role = 'admin' then 'user.make_admin' else 'user.remove_admin' end, null,
    jsonb_build_object('role', p_role));
  perform public.record_event(p_user_id, 'user.role_changed', null, null, account.email, jsonb_build_object('role', p_role));

  return public.account_json(account);
end;
$$;

-- Take a published site offline (e.g. a policy violation). The owner sees the
-- reason and cannot republish it until an admin restores it.
create or replace function public.admin_take_down_site(p_site_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  site    public.published_sites;
  reason  text := nullif(trim(p_reason), '');
begin
  perform public.assert_admin();

  if reason is null or char_length(reason) > 500 then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  update public.published_sites
  set taken_down_at = now(), taken_down_reason = reason
  where id = p_site_id and taken_down_at is null
  returning * into site;
  if not found then
    if not exists (select 1 from public.published_sites where id = p_site_id) then
      raise exception 'site_not_found' using errcode = 'P0002';
    end if;
    return;
  end if;

  perform public.log_admin_action(site.user_id, 'site.take_down', reason, jsonb_build_object('siteId', site.id, 'slug', site.slug));
  perform public.record_event(site.user_id, 'site.taken_down', site.project_id, site.id, site.slug, jsonb_build_object('reason', reason));
end;
$$;

create or replace function public.admin_restore_site(p_site_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  site public.published_sites;
begin
  perform public.assert_admin();

  update public.published_sites
  set taken_down_at = null, taken_down_reason = null
  where id = p_site_id and taken_down_at is not null
  returning * into site;
  if not found then
    if not exists (select 1 from public.published_sites where id = p_site_id) then
      raise exception 'site_not_found' using errcode = 'P0002';
    end if;
    return;
  end if;

  perform public.log_admin_action(site.user_id, 'site.restore', null, jsonb_build_object('siteId', site.id, 'slug', site.slug));
  perform public.record_event(site.user_id, 'site.restored', site.project_id, site.id, site.slug);
end;
$$;

-- Signed-in users may call the admin functions; each one refuses non-admins.
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_overview()',
    'public.admin_list_users(text, text, text, int, int)',
    'public.admin_get_user(uuid)',
    'public.admin_list_events(uuid, text, bigint, int)',
    'public.admin_list_sites(text, text, int, int)',
    'public.admin_list_actions(uuid, bigint, int)',
    'public.admin_set_user_status(uuid, text, text)',
    'public.admin_set_user_role(uuid, text)',
    'public.admin_take_down_site(uuid, text)',
    'public.admin_restore_site(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- After running this migration, make yourself the first admin (SQL editor):
--   update public.profiles set role = 'admin' where email = 'you@example.com';
-- ---------------------------------------------------------------------------
