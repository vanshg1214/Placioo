-- AI usage: a monthly allowance per account, enforced in the database.
--
-- The AI routes run as the signed-in user and go through three functions:
--   1. reserve_ai_credit()  before calling the model: checks the allowance and
--      records an `ai.<feature>` event marked "reserved".
--   2. complete_ai_credit() after a successful call: marks it "done" and stores
--      the model and token counts (what the admin panel and billing read).
--   3. release_ai_credit()  after a failed call: removes the reservation, so a
--      failure never costs the user an AI use.
-- Every use is an audit event, so it shows in the admin activity feed per user.

alter table public.profiles
  add column if not exists ai_monthly_limit integer not null default 50
    check (ai_monthly_limit >= 0);

comment on column public.profiles.ai_monthly_limit is
  'AI requests allowed per calendar month (UTC). Admin-only: users cannot update it.';

create index if not exists audit_events_ai_usage_idx
  on public.audit_events (user_id, created_at)
  where action like 'ai.%';

-- Uses of one feature by the current user in the current calendar month (UTC).
create or replace function public.ai_usage_this_month(p_user_id uuid, p_action text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.audit_events e
  where e.user_id = p_user_id
    and e.action = p_action
    and e.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
$$;

revoke all on function public.ai_usage_this_month(uuid, text) from public, anon, authenticated;

create or replace function public.reserve_ai_credit(
  p_feature    text,
  p_project_id uuid default null,
  p_subject_id uuid default null,
  p_subject    text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user   uuid := (select auth.uid());
  v_action text;
  v_limit  integer;
  v_used   integer;
  v_id     bigint;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_account_active() then
    raise exception 'account_suspended' using errcode = '42501';
  end if;
  if p_feature is null or p_feature !~ '^[a-z_]+$' then
    raise exception 'invalid_feature' using errcode = '22023';
  end if;
  v_action := 'ai.' || p_feature;

  -- One reservation at a time per user, so parallel requests can't overshoot the limit.
  perform pg_advisory_xact_lock(hashtextextended('ai_credit:' || v_user::text, 0));

  select ai_monthly_limit into v_limit from public.profiles where id = v_user;
  if v_limit is null then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;

  v_used := public.ai_usage_this_month(v_user, v_action);
  if v_used >= v_limit then
    return jsonb_build_object('allowed', false, 'used', v_used, 'limit', v_limit, 'remaining', 0);
  end if;

  insert into public.audit_events (user_id, actor_id, action, project_id, subject_id, subject_name, metadata)
  values (v_user, v_user, v_action, p_project_id, p_subject_id, left(p_subject, 255), jsonb_build_object('status', 'reserved'))
  returning id into v_id;

  return jsonb_build_object(
    'allowed', true,
    'eventId', v_id,
    'used', v_used + 1,
    'limit', v_limit,
    'remaining', greatest(v_limit - v_used - 1, 0)
  );
end;
$$;

create or replace function public.complete_ai_credit(p_event_id bigint, p_metadata jsonb default '{}'::jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_meta jsonb := coalesce(p_metadata, '{}'::jsonb) - 'status' || jsonb_build_object('status', 'done');
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  update public.audit_events
     set metadata = metadata || v_meta
   where id = p_event_id
     and user_id = v_user
     and action like 'ai.%';
end;
$$;

-- Only a reservation that never completed can be released, and only by its owner.
create or replace function public.release_ai_credit(p_event_id bigint)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  delete from public.audit_events
   where id = p_event_id
     and user_id = v_user
     and action like 'ai.%'
     and metadata ->> 'status' = 'reserved'
     and created_at > now() - interval '15 minutes';
end;
$$;

-- What the signed-in user has left (for the editor's "N left this month").
create or replace function public.ai_allowance(p_feature text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_limit integer;
  v_used  integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select ai_monthly_limit into v_limit from public.profiles where id = v_user;
  v_used := public.ai_usage_this_month(v_user, 'ai.' || p_feature);
  return jsonb_build_object('used', v_used, 'limit', coalesce(v_limit, 0), 'remaining', greatest(coalesce(v_limit, 0) - v_used, 0));
end;
$$;

revoke all on function public.reserve_ai_credit(text, uuid, uuid, text) from public, anon;
revoke all on function public.complete_ai_credit(bigint, jsonb) from public, anon;
revoke all on function public.release_ai_credit(bigint) from public, anon;
revoke all on function public.ai_allowance(text) from public, anon;
grant execute on function public.reserve_ai_credit(text, uuid, uuid, text) to authenticated;
grant execute on function public.complete_ai_credit(bigint, jsonb) to authenticated;
grant execute on function public.release_ai_credit(bigint) to authenticated;
grant execute on function public.ai_allowance(text) to authenticated;

-- Admins can raise or lower one account's monthly allowance (logged like every admin action).
create or replace function public.admin_set_ai_limit(p_user_id uuid, p_limit integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if p_limit is null or p_limit < 0 or p_limit > 100000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update public.profiles set ai_monthly_limit = p_limit where id = p_user_id;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  perform public.log_admin_action(p_user_id, 'user.set_ai_limit', null, jsonb_build_object('limit', p_limit));
end;
$$;

revoke all on function public.admin_set_ai_limit(uuid, integer) from public, anon;
grant execute on function public.admin_set_ai_limit(uuid, integer) to authenticated;
