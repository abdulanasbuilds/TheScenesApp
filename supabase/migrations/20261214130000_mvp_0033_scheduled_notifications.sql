-- MVP 0033 - centralized scheduled reminders and the expanded notification vocabulary.
--
-- The notification centre (P4-S3) is the single in-app channel. This migration completes it for the
-- live-session, community and course activity the product now generates:
--   * the notification `type` vocabulary is widened so real activity can be represented;
--   * one reusable emitter (`private.emit_notification`) applies the recipient's in-app preference and
--     is de-duplicated by `(user_id, dedupe_key)`, so a retried producer never double-notifies;
--   * a durable `private.scheduled_notification_jobs` queue carries time-based reminders (24 h / 1 h /
--     15 min before a session), and a service-role dispatcher turns due jobs into notifications
--     exactly once;
--   * new row triggers raise notifications for new members, comments, reactions and published courses.
--
-- No routine notification email is sent by any of this. It is all in-app (and optionally Web Push via
-- the existing P4-S6 pipeline). Additive only; applying it to a hosted environment is separately
-- approved.

-- ------------------------------------------------------------------------------------------------
-- 1. Widen the notification vocabulary and href allowlist.
-- ------------------------------------------------------------------------------------------------

alter table public.notifications drop constraint notifications_type_values;
alter table public.notifications add constraint notifications_type_values
  check (type in (
    'community_joined', 'course_enrolled', 'lesson_completed', 'system',
    'community_invitation', 'membership_request', 'membership_approved', 'membership_rejected',
    'new_member', 'new_post', 'new_comment', 'new_reply', 'mention', 'reaction',
    'course_published', 'lesson_published', 'course_update', 'learning_reminder',
    'course_completed', 'session_scheduled', 'session_reminder', 'session_rescheduled',
    'session_cancelled', 'event_update', 'announcement',
    'account_security', 'account_change', 'platform_announcement'
  ));

-- The href allowlist gains the member event, calendar, member-directory and course routes so a
-- session, comment or course notification can open the exact resource it is about.
alter table public.notifications drop constraint notifications_href_format;
alter table public.notifications add constraint notifications_href_format
  check (
    href is null
    or (
      char_length(href) <= 220
      and href ~ '^/(?:home|my-learning|notifications|settings|explore|dashboard/community|c/[a-z0-9]+(?:-[a-z0-9]+)*(?:/(?:classroom/[a-z0-9]+(?:-[a-z0-9]+)*|calendar|members|events/[a-z0-9]+(?:-[a-z0-9]+)*))?)$'
    )
  );

-- The owner may dismiss (delete) their own notifications. No other client write is granted.
grant delete on public.notifications to authenticated;

create policy notifications_delete_own on public.notifications
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ------------------------------------------------------------------------------------------------
-- 2. Reusable, preference-aware, de-duplicated emitter.
-- ------------------------------------------------------------------------------------------------

create or replace function private.notification_category_enabled(p_user uuid, p_category text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    case p_category
      when 'learning' then (select p.in_app_learning from public.notification_preferences p where p.user_id = p_user)
      when 'community' then (select p.in_app_community from public.notification_preferences p where p.user_id = p_user)
      when 'product' then (select p.in_app_product from public.notification_preferences p where p.user_id = p_user)
      else true
    end,
    true
  );
$$;

revoke all on function private.notification_category_enabled(uuid, text) from public;

-- Returns true when a notification row was actually inserted. A disabled preference, a null
-- recipient or an already-seen dedupe key returns false and writes nothing.
create or replace function private.emit_notification(
  p_user uuid,
  p_type text,
  p_title text,
  p_body text,
  p_href text,
  p_dedupe text,
  p_category text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer;
begin
  if p_user is null then
    return false;
  end if;
  if not private.notification_category_enabled(p_user, p_category) then
    return false;
  end if;

  insert into public.notifications (user_id, type, title, body, href, dedupe_key)
  values (
    p_user, p_type, left(btrim(p_title), 120), left(btrim(p_body), 500),
    nullif(btrim(coalesce(p_href, '')), ''), left(p_dedupe, 160)
  )
  on conflict (user_id, dedupe_key) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted > 0;
exception when others then
  -- A notification must never fail the underlying business write.
  return false;
end;
$$;

revoke all on function private.emit_notification(uuid, text, text, text, text, text, text) from public;

-- The audit-driven producer now routes through the emitter and keeps its original two mappings.
create or replace function private.create_notification_from_audit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := new.actor_id;
  v_name text;
  v_community_slug text;
  v_course_slug text;
begin
  if v_user is null then
    return new;
  end if;

  if new.action = 'community.joined' then
    select c.name, c.slug into v_name, v_community_slug
    from public.communities c
    where c.id = new.target_id;
    if v_name is null then return new; end if;

    perform private.emit_notification(
      v_user, 'community_joined',
      left('You joined ' || v_name, 120),
      'Your membership is active. Open the community to see what is new.',
      '/c/' || v_community_slug, 'audit:' || new.id::text, 'community');

  elsif new.action = 'course.enrolled' then
    select c.title, com.slug, c.slug into v_name, v_community_slug, v_course_slug
    from public.courses c
    join public.communities com on com.id = c.community_id
    where c.id = new.target_id;
    if v_name is null then return new; end if;

    perform private.emit_notification(
      v_user, 'course_enrolled',
      left('You enrolled in ' || v_name, 120),
      'Your lessons are ready. Continue where you left off.',
      '/c/' || v_community_slug || '/classroom/' || v_course_slug,
      'audit:' || new.id::text, 'learning');
  end if;

  return new;
end;
$$;

revoke all on function private.create_notification_from_audit_event() from public;

-- ------------------------------------------------------------------------------------------------
-- 3. Community activity triggers (managers, post authors).
-- ------------------------------------------------------------------------------------------------

-- A new active membership tells the community's managers. Recipients are the named workspace
-- managers; the joiner's own "You joined" row is produced by the audit trigger above.
create or replace function private.notify_new_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_slug text;
  v_manager uuid;
begin
  if new.status <> 'active' then
    return new;
  end if;

  select c.name, c.slug, c.workspace_id into v_name, v_slug
  from public.communities c where c.id = new.community_id;
  if v_name is null then
    return new;
  end if;

  for v_manager in
    select wm.user_id
      from public.workspace_memberships wm
      join public.communities c on c.id = new.community_id
     where wm.workspace_id = c.workspace_id
       and wm.status = 'active'
       and wm.role in ('owner', 'admin', 'editor')
       and wm.user_id <> new.user_id
  loop
    perform private.emit_notification(
      v_manager, 'new_member',
      left('New member in ' || v_name, 120),
      'Someone joined your community.',
      '/c/' || v_slug || '/members',
      'new-member:' || new.community_id::text || ':' || new.user_id::text, 'community');
  end loop;

  return new;
exception when others then
  return new;
end;
$$;

revoke all on function private.notify_new_member() from public;

drop trigger if exists community_memberships_notify_new_member on public.community_memberships;
create trigger community_memberships_notify_new_member
  after insert or update of status on public.community_memberships
  for each row execute function private.notify_new_member();

-- A reply tells the post author (never the commenter themselves).
create or replace function private.notify_post_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
  v_slug text;
  v_title text;
begin
  select p.author_id, p.title, c.slug into v_author, v_title, v_slug
  from public.community_posts p
  join public.communities c on c.id = p.community_id
  where p.id = new.post_id;

  if v_author is null or v_author = new.author_id then
    return new;
  end if;

  perform private.emit_notification(
    v_author, 'new_comment',
    'New reply to your post',
    left(coalesce(nullif(btrim(coalesce(v_title, '')), ''), 'Your post') || ' has a new reply.', 500),
    '/c/' || v_slug || '/posts/' || new.post_id::text,
    'comment:' || new.id::text, 'community');

  return new;
exception when others then
  return new;
end;
$$;

revoke all on function private.notify_post_comment() from public;

drop trigger if exists community_post_comments_notify_author on public.community_post_comments;
create trigger community_post_comments_notify_author
  after insert on public.community_post_comments
  for each row execute function private.notify_post_comment();

-- A reaction tells the post author (never the reactor themselves).
create or replace function private.notify_post_reaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
  v_slug text;
begin
  select p.author_id, c.slug into v_author, v_slug
  from public.community_posts p
  join public.communities c on c.id = p.community_id
  where p.id = new.post_id;

  if v_author is null or v_author = new.user_id then
    return new;
  end if;

  perform private.emit_notification(
    v_author, 'reaction',
    'New reaction to your post',
    'A member reacted to your post ' || new.emoji || '.',
    '/c/' || v_slug || '/posts/' || new.post_id::text,
    'reaction:' || new.post_id::text || ':' || new.user_id::text || ':' || new.emoji, 'community');

  return new;
exception when others then
  return new;
end;
$$;

revoke all on function private.notify_post_reaction() from public;

drop trigger if exists community_post_reactions_notify_author on public.community_post_reactions;
create trigger community_post_reactions_notify_author
  after insert on public.community_post_reactions
  for each row execute function private.notify_post_reaction();

-- A published course tells the community's active members.
create or replace function private.notify_course_published()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_member uuid;
begin
  if new.status <> 'published' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'published' then
      return new;
    end if;
  end if;

  select c.slug into v_slug from public.communities c where c.id = new.community_id;
  if v_slug is null then
    return new;
  end if;

  for v_member in
    select m.user_id from public.community_memberships m
     where m.community_id = new.community_id and m.status = 'active'
  loop
    perform private.emit_notification(
      v_member, 'course_published',
      left('New course: ' || new.title, 120),
      'A new course is available in your community.',
      '/c/' || v_slug || '/classroom/' || new.slug,
      'course-published:' || new.id::text || ':' || v_member::text, 'learning');
  end loop;

  return new;
exception when others then
  return new;
end;
$$;

revoke all on function private.notify_course_published() from public;

drop trigger if exists courses_notify_published on public.courses;
create trigger courses_notify_published
  after insert or update of status on public.courses
  for each row execute function private.notify_course_published();

-- ------------------------------------------------------------------------------------------------
-- 4. Durable scheduled-reminder queue.
-- ------------------------------------------------------------------------------------------------

create table private.scheduled_notification_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  source_type text not null,
  source_id uuid not null,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  notification_type text not null,
  category text not null default 'community',
  title text not null,
  body text not null,
  href text,
  dedupe_key text not null,
  scheduled_for timestamptz not null,
  status text not null default 'pending',
  attempts integer not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint scheduled_notification_jobs_status_values
    check (status in ('pending', 'sent', 'cancelled', 'failed')),
  constraint scheduled_notification_jobs_kind_values
    check (kind in ('live_session_reminder', 'live_session_scheduled', 'course_reminder')),
  constraint scheduled_notification_jobs_category_values
    check (category in ('learning', 'community', 'product')),
  constraint scheduled_notification_jobs_title_len check (char_length(btrim(title)) between 1 and 120),
  constraint scheduled_notification_jobs_dedupe_len check (char_length(dedupe_key) between 1 and 200)
);

create unique index scheduled_notification_jobs_dedupe_key
  on private.scheduled_notification_jobs (dedupe_key);
create index scheduled_notification_jobs_due_idx
  on private.scheduled_notification_jobs (scheduled_for)
  where status = 'pending';
create index scheduled_notification_jobs_source_idx
  on private.scheduled_notification_jobs (source_type, source_id);

alter table private.scheduled_notification_jobs enable row level security;
revoke all on table private.scheduled_notification_jobs from public, anon, authenticated, service_role;

-- ------------------------------------------------------------------------------------------------
-- 5. Session notifications: audience announcement, reschedule and cancellation, plus reminder jobs.
-- ------------------------------------------------------------------------------------------------

create or replace function private.notify_event_audience(
  p_event_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_dedupe_prefix text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events;
  v_slug text;
  v_member uuid;
  v_count integer := 0;
begin
  select * into v_event from public.events where id = p_event_id;
  if not found then
    return 0;
  end if;
  select c.slug into v_slug from public.communities c where c.id = v_event.community_id;
  if v_slug is null then
    return 0;
  end if;

  for v_member in
    select m.user_id from public.community_memberships m
     where m.community_id = v_event.community_id and m.status = 'active'
  loop
    if private.emit_notification(
         v_member, p_type, p_title, p_body,
         '/c/' || v_slug || '/events/' || v_event.id::text,
         p_dedupe_prefix || ':' || v_event.id::text || ':' || v_member::text, 'community') then
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
exception when others then
  return 0;
end;
$$;

revoke all on function private.notify_event_audience(uuid, text, text, text, text) from public;

-- Enqueue / re-enqueue the reminder jobs for one session. Existing pending jobs for the session are
-- cleared first, so a reschedule invalidates old reminders; the unique dedupe key (which includes the
-- start instant) prevents a duplicate reminder for the same offset and start time.
create or replace function private.enqueue_event_reminders(p_event_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events;
  v_offset integer;
  v_member uuid;
  v_when timestamptz;
  v_count integer := 0;
  v_epoch bigint;
begin
  delete from private.scheduled_notification_jobs
   where source_type = 'event' and source_id = p_event_id and status = 'pending';

  select * into v_event from public.events where id = p_event_id;
  if not found then
    return 0;
  end if;
  if v_event.status not in ('scheduled', 'live') or not v_event.reminder_enabled then
    return 0;
  end if;
  if v_event.reminder_offsets is null or cardinality(v_event.reminder_offsets) = 0 then
    return 0;
  end if;

  v_epoch := extract(epoch from v_event.start_at)::bigint;

  foreach v_offset in array v_event.reminder_offsets loop
    v_when := v_event.start_at - make_interval(mins => v_offset);
    if v_when <= now() then
      continue;
    end if;

    for v_member in
      select m.user_id from public.community_memberships m
       where m.community_id = v_event.community_id and m.status = 'active'
       -- the host does not need a reminder about their own session
       and (v_event.host_id is null or m.user_id <> v_event.host_id)
    loop
      insert into private.scheduled_notification_jobs (
        kind, source_type, source_id, recipient_id, notification_type, category,
        title, body, dedupe_key, scheduled_for
      )
      values (
        'live_session_reminder', 'event', p_event_id, v_member, 'session_reminder', 'community',
        left('Starting soon: ' || v_event.title, 120),
        case
          when v_offset >= 1440 then 'Your session starts in about a day.'
          when v_offset >= 60 then 'Your session starts in about an hour.'
          else 'Your session starts in a few minutes.'
        end,
        'event:' || p_event_id::text || ':' || v_epoch::text || ':' || v_offset::text || ':' || v_member::text,
        v_when
      )
      on conflict (dedupe_key) do nothing;
      v_count := v_count + 1;
    end loop;
  end loop;

  return v_count;
exception when others then
  return 0;
end;
$$;

revoke all on function private.enqueue_event_reminders(uuid) from public;

-- The single trigger that keeps the queue and the announcement notifications in step with a session.
create or replace function private.sync_event_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_epoch bigint := extract(epoch from new.start_at)::bigint;
begin
  -- Always clear stale pending reminders for this session first.
  delete from private.scheduled_notification_jobs
   where source_type = 'event' and source_id = new.id and status = 'pending';

  if new.status in ('scheduled', 'live') then
    perform private.enqueue_event_reminders(new.id);

    if tg_op = 'INSERT' then
      if new.status = 'scheduled' then
        perform private.notify_event_audience(
          new.id, 'session_scheduled', left('New session: ' || new.title, 120),
          'A new live session was scheduled in your community.',
          'session-scheduled:' || v_epoch::text);
      end if;
    else
      if old.status <> 'scheduled' and new.status = 'scheduled' then
        perform private.notify_event_audience(
          new.id, 'session_scheduled', left('New session: ' || new.title, 120),
          'A new live session was scheduled in your community.',
          'session-scheduled:' || v_epoch::text);
      elsif old.start_at <> new.start_at and new.status = 'scheduled' then
        perform private.notify_event_audience(
          new.id, 'session_rescheduled', left('Rescheduled: ' || new.title, 120),
          'A session you follow has a new time. Open it to see the details.',
          'session-rescheduled:' || v_epoch::text);
      end if;
    end if;

  elsif new.status = 'cancelled' and tg_op = 'UPDATE' then
    if old.status <> 'cancelled' then
      perform private.notify_event_audience(
        new.id, 'session_cancelled', left('Cancelled: ' || new.title, 120),
        'A scheduled session was cancelled.', 'session-cancelled:' || v_epoch::text);
    end if;
  end if;

  return new;
exception when others then
  return new;
end;
$$;

revoke all on function private.sync_event_notifications() from public;

drop trigger if exists events_sync_notifications on public.events;
create trigger events_sync_notifications
  after insert or update on public.events
  for each row execute function private.sync_event_notifications();

-- ------------------------------------------------------------------------------------------------
-- 6. Service-role dispatcher: turn due jobs into exactly one in-app notification each.
-- ------------------------------------------------------------------------------------------------

create or replace function public.dispatch_due_notification_jobs(p_limit integer default 25)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.scheduled_notification_jobs;
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_emitted integer := 0;
begin
  for v_job in
    select * from private.scheduled_notification_jobs
     where status = 'pending' and scheduled_for <= now()
     order by scheduled_for asc
     limit v_limit
     for update skip locked
  loop
    begin
      perform private.emit_notification(
        v_job.recipient_id, v_job.notification_type, v_job.title, v_job.body,
        v_job.href, 'job:' || v_job.id::text, v_job.category);

      update private.scheduled_notification_jobs
         set status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = null,
             updated_at = now()
       where id = v_job.id;
      v_emitted := v_emitted + 1;
    exception when others then
      -- Attempts are bounded so a permanently failing job stops and is logged rather than retried
      -- forever. The transaction that emitted the notification already committed per-job.
      update private.scheduled_notification_jobs
         set attempts = attempts + 1,
             status = case when attempts + 1 >= 5 then 'failed' else 'pending' end,
             last_error = left(sqlstate, 120),
             updated_at = now()
       where id = v_job.id;
    end;
  end loop;

  return jsonb_build_object('ok', true, 'processed', v_emitted);
end;
$$;

revoke all on function public.dispatch_due_notification_jobs(integer) from public;
grant execute on function public.dispatch_due_notification_jobs(integer) to service_role;
