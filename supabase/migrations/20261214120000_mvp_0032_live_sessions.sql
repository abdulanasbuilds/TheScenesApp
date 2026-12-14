-- MVP 0032 - external live sessions and community rules.
--
-- Two accepted gaps:
--   1. A community could schedule a generic event, but a "live session" had no notion of the external
--      provider it is hosted on (Zoom, Google Meet, YouTube Live, Microsoft Teams or another link),
--      no explicit visibility, no member-only attendance flag and no reminder schedule.
--   2. A published community had no place to publish its rules or guidelines.
--
-- This migration extends the existing `public.events` table in place (a session IS an event; it is
-- not a second calendar) and adds one community column. It follows the accepted conventions:
--   * auth.uid() is derived inside every function; no actor id is accepted.
--   * A caller may manage a session only when they manage its community.
--   * The meeting URL is never exposed through a table read: only members/managers receive it.
--   * No client insert/update/delete grant is added; writes go through caller-bound functions.
--   * Timestamps are database-set, results are bounded, and a null request_id is rejected.
--
-- Additive only: existing columns keep their defaults, so events created through the original
-- `create_event` path remain public and behave exactly as before. Applying this to a hosted
-- environment is a separate, explicitly approved action.

-- ------------------------------------------------------------------------------------------------
-- 1. Community rules / guidelines.
-- ------------------------------------------------------------------------------------------------

alter table public.communities
  add column if not exists rules text not null default '';

alter table public.communities
  add constraint communities_rules_len check (char_length(rules) <= 4000);

grant select (rules) on public.communities to anon, authenticated;

-- A manager writes the rules text through a dedicated command so the existing community profile
-- command keeps its signature and its callers.
create or replace function public.creator_update_community_rules(
  p_community_id uuid,
  p_rules text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_comm public.communities;
  v_rules text := btrim(coalesce(p_rules, ''));
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_comm from public.communities where id = p_community_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.is_workspace_member(v_comm.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if char_length(v_rules) > 4000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.communities set rules = v_rules where id = p_community_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'community.rules_updated', 'community', p_community_id, p_request_id,
          jsonb_build_object());

  return jsonb_build_object('ok', true, 'changed', true, 'rules', v_rules);
end;
$$;

revoke all on function public.creator_update_community_rules(uuid, text, uuid) from public;
grant execute on function public.creator_update_community_rules(uuid, text, uuid) to authenticated;

-- ------------------------------------------------------------------------------------------------
-- 2. Live-session columns on the existing events table.
-- ------------------------------------------------------------------------------------------------

alter table public.events
  add column if not exists provider text not null default 'external',
  add column if not exists visibility text not null default 'public',
  add column if not exists duration_minutes integer,
  add column if not exists members_only boolean not null default false,
  add column if not exists registration_required boolean not null default false,
  add column if not exists reminder_offsets integer[] not null default '{1440,60,15}',
  add column if not exists recording_url text;

-- Immutable validator for the bounded reminder-offset array (a CHECK cannot contain a subquery).
create or replace function private.is_valid_reminder_offset_array(arr integer[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    arr is not null
    and cardinality(arr) <= 5
    and not exists (
      select 1 from unnest(arr) as o where o not between 1 and 20160
    );
$$;

revoke all on function private.is_valid_reminder_offset_array(integer[]) from public;

alter table public.events
  add constraint events_provider_values
    check (provider in ('native', 'zoom', 'google_meet', 'youtube_live', 'microsoft_teams', 'external')),
  add constraint events_visibility_values
    check (visibility in ('public', 'members')),
  add constraint events_duration_range
    check (duration_minutes is null or duration_minutes between 1 and 1440),
  add constraint events_reminder_offsets_valid
    check (private.is_valid_reminder_offset_array(reminder_offsets)),
  add constraint events_recording_url_format
    check (recording_url is null or recording_url ~ '^https://');

-- Draft and live are real lifecycle states for a session. Existing rows only use the original
-- three values, so widening the check changes no stored row.
alter table public.events drop constraint events_status_values;
alter table public.events add constraint events_status_values
  check (status in ('draft', 'scheduled', 'live', 'cancelled', 'completed'));

grant select (provider, visibility, duration_minutes, members_only, registration_required,
              reminder_offsets, recording_url)
  on public.events to anon, authenticated;

-- ------------------------------------------------------------------------------------------------
-- 3. Shared projection now carries the live-session fields.
-- ------------------------------------------------------------------------------------------------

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
    'provider', e.provider,
    'visibility', e.visibility,
    'durationMinutes', e.duration_minutes,
    'membersOnly', e.members_only,
    'registrationRequired', e.registration_required,
    'reminderOffsets', to_jsonb(e.reminder_offsets),
    'recordingUrl', e.recording_url,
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

-- The public projection now also respects session visibility: a members-only session is never
-- announced to an anonymous visitor even when its community is public.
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
      jsonb_agg(private.event_json(e, null, false) order by e.start_at asc),
      '[]'::jsonb
    ),
    count(*)::integer
    into v_events, v_returned
    from (
      select *
        from public.events
       where community_id = p_community_id
         and status in ('scheduled', 'live')
         and visibility = 'public'
         and coalesce(end_at, start_at) >= now()
       order by start_at asc
       limit greatest(1, least(coalesce(p_limit, 12), 50))
    ) e;

  return jsonb_build_object('ok', true, 'returned', v_returned, 'events', v_events);
end;
$$;

revoke all on function public.community_public_events(uuid, integer) from public;
grant execute on function public.community_public_events(uuid, integer) to anon, authenticated;

-- ------------------------------------------------------------------------------------------------
-- 4. Caller-bound live-session commands.
-- ------------------------------------------------------------------------------------------------

-- Create or update a live session. `p_session_id` is null on create. `p_status` is draft, scheduled,
-- live, completed or cancelled; a session that is published (scheduled/live) must carry a real
-- meeting link unless the host explicitly saved it as a draft.
create or replace function public.creator_save_live_session(
  p_session_id uuid,
  p_community_id uuid,
  p_title text,
  p_description text,
  p_kind text,
  p_provider text,
  p_meeting_url text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_duration_minutes integer,
  p_timezone text,
  p_visibility text,
  p_members_only boolean,
  p_registration_required boolean,
  p_capacity integer,
  p_status text,
  p_reminder_offsets integer[],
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
  v_comm public.communities;
  v_title text := btrim(coalesce(p_title, ''));
  v_description text := btrim(coalesce(p_description, ''));
  v_kind text := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'live');
  v_provider text := coalesce(nullif(btrim(coalesce(p_provider, '')), ''), 'external');
  v_meeting_url text := nullif(btrim(coalesce(p_meeting_url, '')), '');
  v_timezone text := coalesce(nullif(btrim(coalesce(p_timezone, '')), ''), 'UTC');
  v_visibility text := coalesce(nullif(btrim(coalesce(p_visibility, '')), ''), 'members');
  v_status text := coalesce(nullif(btrim(coalesce(p_status, '')), ''), 'draft');
  v_offsets integer[] := coalesce(p_reminder_offsets, '{1440,60,15}'::integer[]);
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

  select * into v_comm from public.communities where id = p_community_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_provider not in ('native', 'zoom', 'google_meet', 'youtube_live', 'microsoft_teams', 'external') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_kind not in ('live', 'workshop', 'office-hours', 'meetup') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_visibility not in ('public', 'members') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_status not in ('draft', 'scheduled', 'live', 'completed', 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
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
  if p_duration_minutes is not null and (p_duration_minutes < 1 or p_duration_minutes > 1440) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_capacity is not null and (p_capacity < 1 or p_capacity > 100000) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if cardinality(v_offsets) > 5 or exists (
       select 1 from unnest(v_offsets) as o where o not between 1 and 20160
     ) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_meeting_url is not null and (v_meeting_url !~ '^https://' or char_length(v_meeting_url) > 2048) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  -- A session that goes live for an audience needs a place to meet. A draft may omit it.
  if v_status <> 'draft' and v_meeting_url is null and v_comm.privacy = 'public' then
    return jsonb_build_object('ok', false, 'code', 'link_required');
  end if;

  if p_session_id is not null then
    select * into v_existing from public.events where id = p_session_id;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'not_found');
    end if;
    if v_existing.community_id <> p_community_id then
      return jsonb_build_object('ok', false, 'code', 'forbidden');
    end if;

    update public.events
       set title = v_title,
           description = v_description,
           kind = v_kind,
           provider = v_provider,
           meeting_url = v_meeting_url,
           start_at = p_start_at,
           end_at = p_end_at,
           duration_minutes = p_duration_minutes,
           timezone = v_timezone,
           visibility = v_visibility,
           members_only = coalesce(p_members_only, false),
           registration_required = coalesce(p_registration_required, false),
           capacity = p_capacity,
           reminder_offsets = v_offsets,
           reminder_enabled = cardinality(v_offsets) > 0,
           status = v_status,
           updated_at = now()
     where id = p_session_id
    returning * into v_row;

    insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
    values (
      v_uid,
      case when v_status = 'cancelled' then 'live_session.cancelled'
           when v_status = 'scheduled' then 'live_session.published'
           else 'live_session.saved' end,
      'community', v_row.community_id, p_request_id,
      jsonb_build_object('eventId', v_row.id, 'provider', v_provider, 'status', v_status)
    );

    return jsonb_build_object(
      'ok', true, 'changed', true,
      'event', jsonb_build_object('id', v_row.id, 'communityId', v_row.community_id, 'slug', v_row.slug)
    );
  end if;

  v_base := substr(private.slugify(v_title), 1, 80);
  if char_length(v_base) < 3 then
    v_base := 'session';
  end if;
  v_slug := v_base || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);

  insert into public.events (
    community_id, host_id, created_by, slug, title, description, meeting_url,
    start_at, end_at, duration_minutes, timezone, kind, provider, visibility,
    members_only, registration_required, capacity, reminder_offsets, reminder_enabled, status
  )
  values (
    p_community_id, v_uid, v_uid, v_slug, v_title, v_description, v_meeting_url,
    p_start_at, p_end_at, p_duration_minutes, v_timezone, v_kind, v_provider, v_visibility,
    coalesce(p_members_only, false), coalesce(p_registration_required, false), p_capacity,
    v_offsets, cardinality(v_offsets) > 0, v_status
  )
  returning * into v_row;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    v_uid,
    case when v_status = 'scheduled' then 'live_session.published' else 'live_session.saved' end,
    'community', v_row.community_id, p_request_id,
    jsonb_build_object('eventId', v_row.id, 'provider', v_provider, 'status', v_status)
  );

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'event', jsonb_build_object('id', v_row.id, 'communityId', v_row.community_id, 'slug', v_row.slug)
  );
end;
$$;

create or replace function public.creator_set_live_session_status(
  p_session_id uuid,
  p_status text,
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
  v_status text := btrim(coalesce(p_status, ''));
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if v_status not in ('draft', 'scheduled', 'live', 'completed', 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select * into v_existing from public.events where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_moderate_community(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  update public.events
     set status = v_status, updated_at = now()
   where id = p_session_id and status <> v_status
  returning * into v_existing;

  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    v_uid,
    case when v_status = 'cancelled' then 'live_session.cancelled'
         when v_status = 'scheduled' then 'live_session.published'
         else 'live_session.saved' end,
    'community', v_existing.community_id, p_request_id,
    jsonb_build_object('eventId', p_session_id, 'status', v_status)
  );

  return jsonb_build_object('ok', true, 'changed', true, 'status', v_status);
end;
$$;

create or replace function public.creator_delete_live_session(p_session_id uuid, p_request_id uuid)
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

  select * into v_existing from public.events where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  if not private.can_moderate_community(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  delete from public.events where id = p_session_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'live_session.deleted', 'community', v_existing.community_id, p_request_id,
          jsonb_build_object('eventId', p_session_id));

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

revoke all on function public.creator_save_live_session(
  uuid, uuid, text, text, text, text, text, timestamptz, timestamptz, integer, text, text, boolean, boolean,
  integer, text, integer[], uuid) from public;
revoke all on function public.creator_set_live_session_status(uuid, text, uuid) from public;
revoke all on function public.creator_delete_live_session(uuid, uuid) from public;

grant execute on function public.creator_save_live_session(
  uuid, uuid, text, text, text, text, text, timestamptz, timestamptz, integer, text, text, boolean, boolean,
  integer, text, integer[], uuid) to authenticated;
grant execute on function public.creator_set_live_session_status(uuid, text, uuid) to authenticated;
grant execute on function public.creator_delete_live_session(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------------------------------------
-- 5. Extend the audit vocabulary for the new transitions.
-- ------------------------------------------------------------------------------------------------

alter table private.audit_events drop constraint audit_events_action_values;
alter table private.audit_events add constraint audit_events_action_values
  check (action in (
    'community.joined', 'community.left', 'course.enrolled', 'lesson.completed',
    'workspace.created',
    'community.created', 'community.updated', 'community.published', 'community.unpublished',
    'community.archived', 'community.profile_updated', 'community.rules_updated',
    'community.membership_requested', 'community.membership_approved', 'community.membership_rejected',
    'course.created', 'course.updated', 'course.published', 'course.unpublished', 'course.archived',
    'module.created', 'module.updated', 'module.deleted',
    'lesson.created', 'lesson.updated', 'lesson.deleted',
    'course.outcomes_updated', 'lesson.resource_added', 'lesson.resource_removed',
    'onboarding.saved',
    'live_session.saved', 'live_session.published', 'live_session.cancelled', 'live_session.deleted'
  ));
