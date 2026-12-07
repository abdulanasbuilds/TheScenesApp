-- Phase 4 slice P4-S6: consented Web Push delivery.
--
-- This migration is additive and authored for code/local verification only. It is not permission to
-- apply it to a hosted database. Subscription material is application-encrypted before insertion;
-- the private schema and caller-bound RPCs keep it out of the Supabase Data API.

create table private.push_subscriptions (
  endpoint_hash text primary key check (endpoint_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  subscription_ciphertext text not null
    check (char_length(subscription_ciphertext) between 32 and 8192),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index push_subscriptions_user_active_idx
  on private.push_subscriptions (user_id, created_at desc)
  where revoked_at is null;
create index push_subscriptions_revoked_idx
  on private.push_subscriptions (revoked_at)
  where revoked_at is not null;
create index push_subscriptions_expiry_idx
  on private.push_subscriptions (expires_at)
  where expires_at is not null;

alter table private.push_subscriptions enable row level security;
revoke all on table private.push_subscriptions from public, anon, authenticated, service_role;

create table private.push_delivery_jobs (
  notification_id uuid primary key references public.notifications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'accepted', 'skipped', 'failed')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 5),
  available_at timestamptz not null default now(),
  locked_until timestamptz,
  accepted_at timestamptz,
  last_failure_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index push_delivery_jobs_due_idx
  on private.push_delivery_jobs (available_at, created_at)
  where status in ('queued', 'processing');
create index push_delivery_jobs_retention_idx
  on private.push_delivery_jobs (updated_at)
  where status in ('accepted', 'skipped', 'failed');

alter table private.push_delivery_jobs enable row level security;
revoke all on table private.push_delivery_jobs from public, anon, authenticated, service_role;

create table private.push_delivery_attempts (
  notification_id uuid not null references private.push_delivery_jobs (notification_id) on delete cascade,
  endpoint_hash text not null references private.push_subscriptions (endpoint_hash) on delete cascade,
  status text not null check (status in ('accepted', 'expired', 'retryable', 'permanent')),
  response_status smallint check (response_status between 100 and 599),
  attempt_count integer not null default 1 check (attempt_count between 1 and 5),
  last_attempt_at timestamptz not null default now(),
  accepted_at timestamptz,
  opened_at timestamptz,
  primary key (notification_id, endpoint_hash)
);

create index push_delivery_attempts_opened_idx
  on private.push_delivery_attempts (notification_id, opened_at)
  where opened_at is not null;

alter table private.push_delivery_attempts enable row level security;
revoke all on table private.push_delivery_attempts from public, anon, authenticated, service_role;

create or replace function public.register_push_subscription(
  p_endpoint_hash text,
  p_subscription_ciphertext text,
  p_expires_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_active_count integer;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'not_authenticated';
  end if;
  if p_endpoint_hash is null or p_endpoint_hash !~ '^[a-f0-9]{64}$'
     or p_subscription_ciphertext is null
     or char_length(p_subscription_ciphertext) not between 32 and 8192
     or (p_expires_at is not null and
       (p_expires_at <= now() or p_expires_at > now() + interval '5 years')) then
    raise exception using errcode = '22023', message = 'invalid_subscription';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  select count(*) into v_active_count
  from private.push_subscriptions s
  where s.user_id = v_user_id
    and s.endpoint_hash <> p_endpoint_hash
    and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now());
  if v_active_count >= 5 then
    raise exception using errcode = '22023', message = 'subscription_limit';
  end if;

  insert into private.push_subscriptions (
    endpoint_hash, user_id, subscription_ciphertext, expires_at,
    created_at, updated_at, last_seen_at, revoked_at
  ) values (
    p_endpoint_hash, v_user_id, p_subscription_ciphertext, p_expires_at,
    now(), now(), now(), null
  )
  on conflict (endpoint_hash) do update set
    user_id = excluded.user_id,
    subscription_ciphertext = excluded.subscription_ciphertext,
    expires_at = excluded.expires_at,
    updated_at = now(),
    last_seen_at = now(),
    revoked_at = null
  where private.push_subscriptions.user_id = v_user_id
     or private.push_subscriptions.revoked_at is not null;

  if not found then
    raise exception using errcode = '42501', message = 'subscription_conflict';
  end if;
end;
$$;

revoke all on function public.register_push_subscription(text, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.register_push_subscription(text, text, timestamptz)
  to authenticated;

create or replace function public.revoke_my_push_subscription(p_endpoint_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_rows integer := 0;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'not_authenticated';
  end if;
  if p_endpoint_hash is null or p_endpoint_hash !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '22023', message = 'invalid_subscription';
  end if;
  update private.push_subscriptions s
  set revoked_at = coalesce(s.revoked_at, now()), updated_at = now()
  where s.user_id = v_user_id and s.endpoint_hash = p_endpoint_hash and s.revoked_at is null;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

revoke all on function public.revoke_my_push_subscription(text)
  from public, anon, authenticated, service_role;
grant execute on function public.revoke_my_push_subscription(text) to authenticated;

create or replace function public.get_my_push_subscription_status(p_endpoint_hash text default null)
returns table (active_count integer, active_for_this_browser boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'not_authenticated';
  end if;
  if p_endpoint_hash is not null and p_endpoint_hash !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '22023', message = 'invalid_subscription';
  end if;

  return query
  select
    count(*)::integer,
    coalesce(bool_or(s.endpoint_hash = p_endpoint_hash), false)
  from private.push_subscriptions s
  where s.user_id = v_user_id
    and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now());
end;
$$;

revoke all on function public.get_my_push_subscription_status(text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_push_subscription_status(text) to authenticated;

create or replace function public.record_push_notification_opened(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_rows integer := 0;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'not_authenticated';
  end if;
  update private.push_delivery_attempts d
  set opened_at = coalesce(d.opened_at, now())
  from private.push_delivery_jobs j
  where d.notification_id = p_notification_id
    and j.notification_id = d.notification_id
    and j.user_id = v_user_id
    and d.status = 'accepted'
    and d.opened_at is null;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

revoke all on function public.record_push_notification_opened(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.record_push_notification_opened(uuid) to authenticated;

create or replace function private.enqueue_notification_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enabled boolean := false;
begin
  if new.type = 'community_joined' then
    select coalesce(p.push_community, false) into v_enabled
    from public.notification_preferences p where p.user_id = new.user_id;
  elsif new.type in ('course_enrolled', 'lesson_completed') then
    select coalesce(p.push_learning, false) into v_enabled
    from public.notification_preferences p where p.user_id = new.user_id;
  else
    return new;
  end if;

  if coalesce(v_enabled, false) then
    insert into private.push_delivery_jobs (notification_id, user_id)
    values (new.id, new.user_id)
    on conflict (notification_id) do nothing;
  end if;
  return new;
exception when others then
  -- Push is optional; an enqueue failure must never roll back the persistent in-app notification.
  raise warning 'push enqueue failed; SQLSTATE=%', SQLSTATE;
  return new;
end;
$$;

revoke all on function private.enqueue_notification_push() from public, anon, authenticated, service_role;
create trigger notifications_enqueue_push
  after insert on public.notifications
  for each row execute function private.enqueue_notification_push();

create or replace function public.push_worker_claim_jobs(p_limit integer default 10)
returns table (notification_id uuid, user_id uuid, attempt_count integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  update private.push_delivery_jobs j
  set status = 'failed', locked_until = null, last_failure_code = 'retry_exhausted', updated_at = now()
  where j.status = 'processing' and j.attempt_count >= 5 and j.locked_until <= now();
  delete from private.push_subscriptions s
  where (s.expires_at is not null and s.expires_at <= now())
     or (s.revoked_at is not null and s.revoked_at < now() - interval '90 days');
  update private.push_delivery_jobs j
  set status = 'skipped', last_failure_code = 'stale_notification', updated_at = now()
  where j.status = 'queued' and j.created_at < now() - interval '7 days';
  delete from private.push_delivery_jobs j
  where j.status in ('accepted', 'skipped', 'failed')
    and j.updated_at < now() - interval '180 days';
  return query
  with due as (
    select j.notification_id
    from private.push_delivery_jobs j
    where ((j.status = 'queued' and j.available_at <= now())
       or (j.status = 'processing' and j.locked_until <= now()))
      and j.attempt_count < 5
    order by j.available_at, j.created_at
    limit least(greatest(coalesce(p_limit, 10), 1), 10)
    for update skip locked
  ), claimed as (
    update private.push_delivery_jobs j
    set status = 'processing', locked_until = now() + interval '10 minutes',
        attempt_count = j.attempt_count + 1, updated_at = now()
    from due d
    where j.notification_id = d.notification_id
    returning j.notification_id, j.user_id, j.attempt_count
  )
  select c.notification_id, c.user_id, c.attempt_count from claimed c;
end;
$$;

create or replace function public.push_worker_list_subscriptions(p_notification_id uuid)
returns table (endpoint_hash text, subscription_ciphertext text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  return query
  select s.endpoint_hash, s.subscription_ciphertext
  from private.push_delivery_jobs j
  join public.notifications n on n.id = j.notification_id and n.user_id = j.user_id
  join private.push_subscriptions s on s.user_id = j.user_id
  left join public.notification_preferences p on p.user_id = j.user_id
  where j.notification_id = p_notification_id
    and j.status = 'processing'
    and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now())
    and case n.type
      when 'community_joined' then coalesce(p.push_community, false)
      when 'course_enrolled' then coalesce(p.push_learning, false)
      when 'lesson_completed' then coalesce(p.push_learning, false)
      else false
    end
    and not exists (
      select 1 from private.push_delivery_attempts d
      where d.notification_id = j.notification_id
        and d.endpoint_hash = s.endpoint_hash
        and d.status in ('accepted', 'expired', 'permanent')
    )
  order by s.created_at;
end;
$$;

create or replace function public.push_worker_record_delivery(
  p_notification_id uuid,
  p_endpoint_hash text,
  p_outcome text,
  p_response_status smallint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_outcome is null or p_outcome not in ('accepted', 'expired', 'retryable', 'permanent')
     or p_endpoint_hash is null or p_endpoint_hash !~ '^[a-f0-9]{64}$'
     or (p_response_status is not null and p_response_status not between 100 and 599) then
    raise exception using errcode = '22023', message = 'invalid_delivery';
  end if;
  select j.user_id into v_user_id
  from private.push_delivery_jobs j
  where j.notification_id = p_notification_id and j.status = 'processing';
  if v_user_id is null or not exists (
    select 1 from private.push_subscriptions s
    where s.user_id = v_user_id and s.endpoint_hash = p_endpoint_hash
  ) then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;

  insert into private.push_delivery_attempts (
    notification_id, endpoint_hash, status, response_status, attempt_count,
    last_attempt_at, accepted_at
  ) values (
    p_notification_id, p_endpoint_hash, p_outcome, p_response_status, 1,
    now(), case when p_outcome = 'accepted' then now() else null end
  )
  on conflict (notification_id, endpoint_hash) do update set
    status = excluded.status,
    response_status = excluded.response_status,
    attempt_count = least(private.push_delivery_attempts.attempt_count + 1, 5),
    last_attempt_at = now(),
    accepted_at = case when excluded.status = 'accepted'
      then coalesce(private.push_delivery_attempts.accepted_at, now())
      else private.push_delivery_attempts.accepted_at end;

  if p_outcome = 'expired' then
    update private.push_subscriptions s
    set revoked_at = coalesce(s.revoked_at, now()), updated_at = now()
    where s.user_id = v_user_id and s.endpoint_hash = p_endpoint_hash;
  end if;
end;
$$;

create or replace function public.push_worker_finish_job(
  p_notification_id uuid,
  p_outcome text,
  p_failure_code text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_outcome is null or p_outcome not in ('accepted', 'skipped', 'failed') then
    raise exception using errcode = '22023', message = 'invalid_job_outcome';
  end if;
  update private.push_delivery_jobs j
  set status = p_outcome,
      accepted_at = case when p_outcome = 'accepted' then coalesce(j.accepted_at, now()) else j.accepted_at end,
      locked_until = null,
      last_failure_code = case when p_outcome = 'failed' then left(coalesce(p_failure_code, 'provider_error'), 40) else null end,
      updated_at = now()
  where j.notification_id = p_notification_id and j.status = 'processing';
end;
$$;

create or replace function public.push_worker_retry_job(
  p_notification_id uuid,
  p_failure_code text,
  p_delay_seconds integer default 60
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  update private.push_delivery_jobs j
  set status = case when j.attempt_count >= 5 then 'failed' else 'queued' end,
      available_at = now() + make_interval(secs => least(greatest(coalesce(p_delay_seconds, 60), 15), 3600)),
      locked_until = null,
      last_failure_code = left(coalesce(p_failure_code, 'transient_error'), 40),
      updated_at = now()
  where j.notification_id = p_notification_id and j.status = 'processing';
end;
$$;

revoke all on function public.push_worker_claim_jobs(integer) from public, anon, authenticated, service_role;
revoke all on function public.push_worker_list_subscriptions(uuid) from public, anon, authenticated, service_role;
revoke all on function public.push_worker_record_delivery(uuid, text, text, smallint) from public, anon, authenticated, service_role;
revoke all on function public.push_worker_finish_job(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.push_worker_retry_job(uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.push_worker_claim_jobs(integer) to service_role;
grant execute on function public.push_worker_list_subscriptions(uuid) to service_role;
grant execute on function public.push_worker_record_delivery(uuid, text, text, smallint) to service_role;
grant execute on function public.push_worker_finish_job(uuid, text, text) to service_role;
grant execute on function public.push_worker_retry_job(uuid, text, integer) to service_role;
