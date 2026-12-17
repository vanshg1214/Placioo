-- =============================================================================
-- Phase 1 — Foundation: profiles, projects, activity log
-- Every table has Row Level Security enabled. Ownership is enforced in the
-- database; client-side checks are for UX only.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text check (full_name is null or char_length(full_name) between 1 and 80),
  avatar_url  text,
  created_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles: owner can read"
  on public.profiles for select
  using (id = (select auth.uid()));

create policy "profiles: owner can update"
  on public.profiles for update
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Profiles are created by the trigger below, never by clients.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(left(new.raw_user_meta_data ->> 'full_name', 80), ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- projects
-- ---------------------------------------------------------------------------
create table public.projects (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 80),
  -- Defaults to '' so inserts may omit it; the BEFORE INSERT trigger below
  -- fills it in before NOT NULL / CHECK constraints are evaluated.
  slug            text not null default '' check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description     text not null default '' check (char_length(description) <= 500),
  thumbnail_path  text,
  status          text not null default 'draft' check (status in ('draft', 'published')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint projects_user_slug_key unique (user_id, slug)
);

create index projects_user_updated_idx on public.projects (user_id, updated_at desc);

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- Generates a per-user unique slug from the name when none is supplied.
-- Mirrors `uniqueSlug` in src/lib/utils/slug.ts (accents are not transliterated here).
create or replace function public.projects_assign_slug()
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
    base := 'project';
  end if;

  candidate := base;
  while exists (
    select 1 from public.projects p
    where p.user_id = new.user_id and p.slug = candidate
  ) loop
    suffix := suffix + 1;
    candidate := left(base, 60 - char_length(suffix::text) - 1) || '-' || suffix::text;
  end loop;

  new.slug := candidate;
  return new;
end;
$$;

create trigger projects_assign_slug
  before insert on public.projects
  for each row execute function public.projects_assign_slug();

alter table public.projects enable row level security;

create policy "projects: owner can read"
  on public.projects for select
  using (user_id = (select auth.uid()));

create policy "projects: owner can insert"
  on public.projects for insert
  with check (user_id = (select auth.uid()));

create policy "projects: owner can update"
  on public.projects for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "projects: owner can delete"
  on public.projects for delete
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Ownership helper reused by every child-table policy in later phases.
-- SECURITY DEFINER avoids RLS recursion; it only ever answers "does the
-- current user own this project?".
-- ---------------------------------------------------------------------------
create or replace function public.owns_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.user_id = (select auth.uid())
  );
$$;

revoke all on function public.owns_project(uuid) from public, anon;
grant execute on function public.owns_project(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- project_summaries: projects + derived counts.
-- model_count is 0 until Phase 2 introduces products; the view is then
-- replaced with a real count without any client change.
-- security_invoker => the caller's RLS applies.
-- ---------------------------------------------------------------------------
create view public.project_summaries
with (security_invoker = true) as
select
  p.id,
  p.user_id,
  p.name,
  p.slug,
  p.description,
  p.thumbnail_path,
  p.status,
  0::int as model_count,
  p.created_at,
  p.updated_at
from public.projects p;

-- ---------------------------------------------------------------------------
-- duplicate_project: atomic server-side copy. Runs as the caller, so RLS
-- guarantees users can only duplicate their own projects. Extended in later
-- phases to copy products, assets and configurations.
-- ---------------------------------------------------------------------------
create or replace function public.duplicate_project(p_project_id uuid)
returns public.projects
language plpgsql
security invoker
set search_path = ''
as $$
declare
  source_row  public.projects;
  copy_row    public.projects;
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

  return copy_row;
end;
$$;

revoke all on function public.duplicate_project(uuid) from public, anon;
grant execute on function public.duplicate_project(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- activity_log
-- ---------------------------------------------------------------------------
create table public.activity_log (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  project_id    uuid references public.projects (id) on delete set null,
  project_name  text not null check (char_length(project_name) <= 80),
  action        text not null check (
    action in ('project.created', 'project.renamed', 'project.duplicated', 'project.deleted')
  ),
  created_at    timestamptz not null default now()
);

create index activity_log_user_created_idx on public.activity_log (user_id, created_at desc);
create index activity_log_project_idx on public.activity_log (project_id);

alter table public.activity_log enable row level security;

create policy "activity_log: owner can read"
  on public.activity_log for select
  using (user_id = (select auth.uid()));

create policy "activity_log: owner can insert for own projects"
  on public.activity_log for insert
  with check (
    user_id = (select auth.uid())
    and (project_id is null or public.owns_project(project_id))
  );

-- The log is append-only for clients: no update or delete policies.

-- ---------------------------------------------------------------------------
-- Privilege hardening: anonymous visitors get nothing from these tables.
-- ---------------------------------------------------------------------------
revoke all on public.profiles, public.projects, public.activity_log, public.project_summaries
  from anon;
