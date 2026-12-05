-- MVP 0026 — real events: a persisted events table, RSVPs, RLS and caller-bound commands.
--
-- Phase 2 shipped a fixture calendar and event pages with no persistence, and in a connected
-- deployment the `/c/*` member surfaces simply redirected. This migration makes events real:
-- a community-scoped `events` table, a per-member `event_rsvps` table, RLS that follows the
-- existing community read model, and caller-bound command functions for create/update/status/delete
-- and RSVP. RSVPing awards gamification points through the ledger added in 0025.
--
-- Conventions follow Phase 3A / MVP 0023:
--   * auth.uid() is derived inside every function; no actor id is accepted.
--   * A caller may read a community's events when they manage it, belong to it, or the community is
--     published, listed and public — mirroring the existing community read policies.
--   * A caller may create/update/cancel events only when they manage the community
--     (owner/admin/editor workspace role).
--   * No client insert/update/delete grant exists on either table; writes go through the functions.
--   * The meeting URL is never exposed through a table read: only members/managers receive it, via
--     `get_event`.
--   * Timestamps are database-set, results are bounded, and a null request_id is rejected.
--
-- This migration is additive: it creates new tables and functions and changes no existing object.
-- Applying it to a hosted environment is a separate, explicitly approved action.

-- ------------------------------------------------------------------------------------------------
-- 1. Slug helper (immutable; used to build a readable event slug).
-- ------------------------------------------------------------------------------------------------

create or replace function private.slugify(p_input text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(trim(both '-' from regexp_replace(lower(coalesce(p_input, '')), '[^a-z0-9]+', '-', 'g')), ''),
    'event'
  );
$$;

revoke all on function private.slugify(text) from public;

-- ------------------------------------------------------------------------------------------------
-- 2. Tables.
-- ------------------------------------------------------------------------------------------------

create table public.events (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  host_id uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  slug text not null,
  title text not null,
  description text not null default '',
  location text,
  meeting_url text,
  start_at timestamptz not null,
  end_at timestamptz,
  timezone text not null default 'UTC',
  kind text not null default 'live',
  capacity integer,
  recurrence text,
  reminder_enabled boolean not null default false,
  status text not null default 'scheduled',
  accent_hue smallint not null default 232,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint events_slug_len check (char_length(slug) between 3 and 120),
  constraint events_title_len check (char_length(btrim(title)) between 2 and 140),
  constraint events_description_len check (char_length(description) <= 5000),
  constraint events_end_after_start check (end_at is null or end_at > start_at),
  constraint events_timezone_len check (char_length(btrim(timezone)) between 1 and 60),
  constraint events_kind_values check (kind in ('live', 'workshop', 'office-hours', 'meetup')),
  constraint events_capacity_range check (capacity is null or capacity between 1 and 100000),
  constraint events_recurrence_len check (recurrence is null or char_length(btrim(recurrence)) <= 120),
  constraint events_status_values check (status in ('scheduled', 'cancelled', 'completed')),
  constraint events_accent_hue_range check (accent_hue between 0 and 359)
);

create unique index events_community_slug_key on public.events (community_id, slug);
create index events_community_start_idx on public.events (community_id, start_at);
create index events_public_upcoming_idx
  on public.events (community_id, start_at)
  where status = 'scheduled';

create trigger events_touch_updated_at
  before update on public.events
  for each row execute function private.touch_updated_at();

create table public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'going',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_rsvps_status_values check (status in ('going', 'interested', 'waitlist', 'cancelled'))
);

create unique index event_rsvps_event_user_key on public.event_rsvps (event_id, user_id);
create index event_rsvps_event_status_idx on public.event_rsvps (event_id, status);

alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;

-- meeting_url is deliberately absent from every client grant: it is readable only through get_event.
revoke all on table public.events from anon, authenticated;
grant select (
  id, community_id, host_id, created_by, slug, title, description, location, start_at, end_at,
  timezone, kind, capacity, recurrence, reminder_enabled, status, accent_hue, created_at, updated_at
) on public.events to anon, authenticated;

revoke all on table public.event_rsvps from anon, authenticated;
grant select (id, event_id, user_id, status, created_at, updated_at)
  on public.event_rsvps to authenticated;

-- Public read: events of a published, listed, public community.
create policy events_select_public on public.events
  for select
  to anon
  using (
    exists (
      select 1 from public.communities c
      where c.id = events.community_id
        and c.status = 'published'
        and c.discoverability = 'listed'
        and c.privacy = 'public'
    )
  );

-- Members and named workspace managers read a readable community's events.
create policy events_select_member on public.events
  for select
  to authenticated
  using (private.can_read_community(community_id));

-- A member reads only their own RSVP rows; aggregate counts are served by the functions below.
create policy event_rsvps_select_own on public.event_rsvps
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- ------------------------------------------------------------------------------------------------
-- 3. RSVP award trigger (never block the primary write; de-duplicated by the ledger).
-- ------------------------------------------------------------------------------------------------

create or replace function private.award_event_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_community_id uuid;
begin
  begin
    if new.status = 'going' then
      select e.community_id into v_community_id from public.events e where e.id = new.event_id;
      if v_community_id is not null then
        perform private.award_points(
          v_community_id, new.user_id, 'event.rsvp', 15, 'event', new.event_id);
      end if;
    end if;
  exception when others then
    null; -- gamification must never fail an RSVP write
  end;
  return null;
end;
$$;

revoke all on function private.award_event_points() from public;

create trigger event_rsvps_award_points
  after insert or update on public.event_rsvps
  for each row execute function private.award_event_points();

-- ------------------------------------------------------------------------------------------------
-- 4. Command functions.
-- ------------------------------------------------------------------------------------------------

create or replace function public.create_event(
  p_community_id uuid,
  p_title text,
  p_description text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_timezone text,
  p_location text,
  p_meeting_url text,
  p_kind text,
  p_capacity integer,
  p_recurrence text,
  p_reminder_enabled boolean,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_description text := btrim(coalesce(p_description, ''));
  v_timezone text := nullif(btrim(coalesce(p_timezone, '')), '');
  v_kind text := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'live');
  v_recurrence text := nullif(btrim(coalesce(p_recurrence, '')), '');
  v_base text;
  v_slug text;
  v_row public.events;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_community_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_moderate_community(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if char_length(v_title) < 2 or char_length(v_title) > 140 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_description) > 5000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_start_at is null then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_end_at is not null and p_end_at <= p_start_at then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_kind not in ('live', 'workshop', 'office-hours', 'meetup') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_capacity is not null and (p_capacity < 1 or p_capacity > 100000) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  v_base := substr(private.slugify(v_title), 1, 80);
  v_slug := v_base || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);

  insert into public.events (
    community_id, host_id, created_by, slug, title, description, location, meeting_url,
    start_at, end_at, timezone, kind, capacity, recurrence, reminder_enabled
  )
  values (
    p_community_id, v_uid, v_uid, v_slug, v_title, v_description,
    nullif(btrim(coalesce(p_location, '')), ''), nullif(btrim(coalesce(p_meeting_url, '')), ''),
    p_start_at, p_end_at, coalesce(v_timezone, 'UTC'), v_kind, p_capacity, v_recurrence,
    coalesce(p_reminder_enabled, false)
  )
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'event', jsonb_build_object('id', v_row.id, 'communityId', v_row.community_id, 'slug', v_row.slug)
  );
end;
$$;

create or replace function public.update_event(
  p_event_id uuid,
  p_title text,
  p_description text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_timezone text,
  p_location text,
  p_meeting_url text,
  p_kind text,
  p_capacity integer,
  p_recurrence text,
  p_reminder_enabled boolean,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.events;
  v_title text := btrim(coalesce(p_title, ''));
  v_description text := btrim(coalesce(p_description, ''));
  v_timezone text := nullif(btrim(coalesce(p_timezone, '')), '');
  v_kind text := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'live');
  v_recurrence text := nullif(btrim(coalesce(p_recurrence, '')), '');
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_existing from public.events where id = p_event_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_moderate_community(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if char_length(v_title) < 2 or char_length(v_title) > 140 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_description) > 5000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_start_at is null then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_end_at is not null and p_end_at <= p_start_at then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_kind not in ('live', 'workshop', 'office-hours', 'meetup') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_capacity is not null and (p_capacity < 1 or p_capacity > 100000) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.events
     set title = v_title,
         description = v_description,
         start_at = p_start_at,
         end_at = p_end_at,
         timezone = coalesce(v_timezone, 'UTC'),
         location = nullif(btrim(coalesce(p_location, '')), ''),
         meeting_url = nullif(btrim(coalesce(p_meeting_url, '')), ''),
         kind = v_kind,
         capacity = p_capacity,
         recurrence = v_recurrence,
         reminder_enabled = coalesce(p_reminder_enabled, false),
         updated_at = now()
   where id = p_event_id
  returning * into v_existing;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'event', jsonb_build_object('id', v_existing.id, 'communityId', v_existing.community_id, 'slug', v_existing.slug)
  );
end;
$$;

create or replace function public.set_event_status(p_event_id uuid, p_status text, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.events;
  v_status text := btrim(coalesce(p_status, ''));
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  if v_status not in ('scheduled', 'cancelled', 'completed') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select * into v_existing from public.events where id = p_event_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_moderate_community(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  update public.events
     set status = v_status, updated_at = now()
   where id = p_event_id and status <> v_status
  returning * into v_existing;

  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;

  return jsonb_build_object('ok', true, 'changed', true, 'status', v_status);
end;
$$;

create or replace function public.delete_event(p_event_id uuid, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.events;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_existing from public.events where id = p_event_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  if not private.can_moderate_community(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  delete from public.events where id = p_event_id;

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

create or replace function public.set_event_rsvp(p_event_id uuid, p_status text, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.events;
  v_status text := btrim(coalesce(p_status, ''));
  v_going integer;
  v_row public.event_rsvps;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  if v_status not in ('going', 'interested', 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select * into v_existing from public.events where id = p_event_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_post_in_community(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_existing.status <> 'scheduled' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  if v_status = 'going' and v_existing.capacity is not null then
    select count(*) into v_going
      from public.event_rsvps r
     where r.event_id = p_event_id and r.status = 'going' and r.user_id <> v_uid;
    if v_going >= v_existing.capacity then
      v_status := 'waitlist';
    end if;
  end if;

  insert into public.event_rsvps (event_id, user_id, status)
  values (p_event_id, v_uid, v_status)
  on conflict (event_id, user_id) do update
    set status = excluded.status, updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'rsvp', jsonb_build_object('eventId', p_event_id, 'status', v_row.status)
  );
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 5. Reads.
-- ------------------------------------------------------------------------------------------------

-- Shared projection used by the member list/detail reads. v_uid scopes the caller's own RSVP.
create or replace function private.event_json(p_event public.events, p_uid uuid, p_include_meeting boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id,
    'communityId', e.community_id,
    'slug', e.slug,
    'title', e.title,
    'description', e.description,
    'location', e.location,
    'meetingUrl', case when p_include_meeting then e.meeting_url else null end,
    'startAt', e.start_at,
    'endAt', e.end_at,
    'timezone', e.timezone,
    'kind', e.kind,
    'capacity', e.capacity,
    'recurrence', e.recurrence,
    'reminderEnabled', e.reminder_enabled,
    'status', e.status,
    'accentHue', e.accent_hue,
    'hostId', e.host_id,
    'hostName', hp.display_name,
    'hostHandle', hp.handle,
    'going', (select count(*)::int from public.event_rsvps r where r.event_id = e.id and r.status = 'going'),
    'interested', (select count(*)::int from public.event_rsvps r where r.event_id = e.id and r.status = 'interested'),
    'me', (select r.status from public.event_rsvps r where r.event_id = e.id and r.user_id = p_uid)
  )
  from public.events e
  left join public.profiles hp on hp.id = e.host_id
  where e.id = p_event.id;
$$;

revoke all on function private.event_json(public.events, uuid, boolean) from public;

create or replace function public.list_community_events(p_community_id uuid, p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_events jsonb;
  v_returned integer;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_community_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_read_community(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select
    coalesce(
      jsonb_agg(
        private.event_json(e, v_uid, private.can_post_in_community(e.community_id))
        order by e.start_at asc
      ),
      '[]'::jsonb
    ),
    count(*)::integer
    into v_events, v_returned
    from (
      select *
        from public.events
       where community_id = p_community_id
       order by start_at asc
       limit greatest(1, least(coalesce(p_limit, 100), 200))
    ) e;

  return jsonb_build_object('ok', true, 'returned', v_returned, 'events', v_events);
end;
$$;

create or replace function public.get_event(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_event_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_read_community(v_event.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  return jsonb_build_object(
    'ok', true,
    'event', private.event_json(v_event, v_uid, private.can_post_in_community(v_event.community_id))
  );
end;
$$;

-- Public, anon-readable upcoming events for a published, listed, public community. No meeting URL.
create or replace function public.community_public_events(p_community_id uuid, p_limit integer default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_events jsonb;
  v_returned integer;
begin
  if p_community_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if not exists (
    select 1 from public.communities c
    where c.id = p_community_id
      and c.status = 'published'
      and c.discoverability = 'listed'
      and c.privacy = 'public'
  ) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select
    coalesce(
      jsonb_agg(
        private.event_json(e, null, false) order by e.start_at asc
      ),
      '[]'::jsonb
    ),
    count(*)::integer
    into v_events, v_returned
    from (
      select *
        from public.events
       where community_id = p_community_id
         and status = 'scheduled'
         and coalesce(end_at, start_at) >= now()
       order by start_at asc
       limit greatest(1, least(coalesce(p_limit, 12), 50))
    ) e;

  return jsonb_build_object('ok', true, 'returned', v_returned, 'events', v_events);
end;
$$;

revoke all on function public.list_community_events(uuid, integer) from public;
revoke all on function public.get_event(uuid) from public;
revoke all on function public.community_public_events(uuid, integer) from public;

grant execute on function public.list_community_events(uuid, integer) to authenticated;
grant execute on function public.get_event(uuid) to authenticated;
grant execute on function public.community_public_events(uuid, integer) to anon, authenticated;

revoke all on function public.create_event(
  uuid, text, text, timestamptz, timestamptz, text, text, text, text, integer, text, boolean, uuid) from public;
revoke all on function public.update_event(
  uuid, text, text, timestamptz, timestamptz, text, text, text, text, integer, text, boolean, uuid) from public;
revoke all on function public.set_event_status(uuid, text, uuid) from public;
revoke all on function public.delete_event(uuid, uuid) from public;
revoke all on function public.set_event_rsvp(uuid, text, uuid) from public;

grant execute on function public.create_event(
  uuid, text, text, timestamptz, timestamptz, text, text, text, text, integer, text, boolean, uuid) to authenticated;
grant execute on function public.update_event(
  uuid, text, text, timestamptz, timestamptz, text, text, text, text, integer, text, boolean, uuid) to authenticated;
grant execute on function public.set_event_status(uuid, text, uuid) to authenticated;
grant execute on function public.delete_event(uuid, uuid) to authenticated;
grant execute on function public.set_event_rsvp(uuid, text, uuid) to authenticated;
