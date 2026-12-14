-- MVP 0035 - membership requests and decisions.
--
-- A private or invite-only community could not previously be entered at all: `join_community` only
-- admits an open, listed, public community. This adds a real request -> approve/reject workflow while
-- keeping the existing immediate-join path for open communities.
--
-- Conventions (Phase 3A / MVP): auth.uid() derived inside every function, no actor id accepted, a
-- null request_id rejected, no client insert/update/delete grant, bounded results, audit events for
-- every decision, and notifications raised through the shared `private.emit_notification` emitter.
-- A `pending` membership grants no access: every membership-gated helper requires `status = 'active'`.
-- Additive only.

-- ------------------------------------------------------------------------------------------------
-- 1. A request is a membership row in `pending`, with a bounded message and decision metadata.
-- ------------------------------------------------------------------------------------------------

alter table public.community_memberships drop constraint community_memberships_status_values;
alter table public.community_memberships add constraint community_memberships_status_values
  check (status in ('active', 'invited', 'pending', 'paused', 'banned', 'left'));

alter table public.community_memberships drop constraint community_memberships_joined_at_agrees;
alter table public.community_memberships add constraint community_memberships_joined_at_agrees
  check (status in ('invited', 'pending') or joined_at is not null);

alter table public.community_memberships
  add column if not exists request_message text,
  add column if not exists requested_at timestamptz,
  add column if not exists decided_at timestamptz,
  add column if not exists decided_by uuid references public.profiles (id) on delete set null;

alter table public.community_memberships
  add constraint community_memberships_request_message_len
    check (request_message is null or char_length(request_message) <= 1000);

grant select (request_message, requested_at, decided_at, decided_by)
  on public.community_memberships to authenticated;

create index community_memberships_pending_idx
  on public.community_memberships (community_id, requested_at)
  where status = 'pending';

-- ------------------------------------------------------------------------------------------------
-- 2. Request, list and decide.
-- ------------------------------------------------------------------------------------------------

create or replace function public.request_community_membership(
  p_community_id uuid,
  p_answers jsonb,
  p_message text,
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
  v_existing public.community_memberships;
  v_missing integer;
  v_message text := btrim(coalesce(p_message, ''));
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
  if char_length(v_message) > 1000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select * into v_comm from public.communities where id = p_community_id;
  if not found or v_comm.status <> 'published' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select * into v_existing
    from public.community_memberships
   where community_id = p_community_id and user_id = v_uid
   for update;

  if found and v_existing.status = 'active' then
    return jsonb_build_object('ok', true, 'changed', false, 'status', 'active');
  end if;
  if found and v_existing.status = 'pending' then
    return jsonb_build_object('ok', true, 'changed', false, 'status', 'pending');
  end if;
  if found and v_existing.status = 'banned' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  -- Every required screening question must be answered before the request is stored.
  select count(*) into v_missing
    from public.community_membership_questions q
   where q.community_id = p_community_id
     and q.required
     and char_length(btrim(coalesce(p_answers ->> q.id::text, ''))) = 0;
  if v_missing > 0 then
    return jsonb_build_object('ok', false, 'code', 'answers_required');
  end if;

  if found and v_existing.status = 'invited' then
    update public.community_memberships
       set status = 'active', joined_at = coalesce(joined_at, now()),
           requested_at = coalesce(requested_at, now()), updated_at = now()
     where id = v_existing.id
    returning * into v_existing;
    insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
    values (v_uid, 'community.joined', 'community', p_community_id, p_request_id, jsonb_build_object());
    return jsonb_build_object('ok', true, 'changed', true, 'status', 'active');
  end if;

  if found then
    update public.community_memberships
       set status = 'pending', request_message = nullif(v_message, ''),
           requested_at = now(), decided_at = null, decided_by = null, updated_at = now()
     where id = v_existing.id;
  else
    insert into public.community_memberships (
      community_id, user_id, role, status, request_message, requested_at
    )
    values (p_community_id, v_uid, 'member', 'pending', nullif(v_message, ''), now());
  end if;

  insert into public.community_membership_answers (question_id, community_id, user_id, answer)
  select q.id, q.community_id, v_uid, btrim(a.value)
    from jsonb_each_text(coalesce(p_answers, '{}'::jsonb)) as a(key, value)
    join public.community_membership_questions q
      on q.id::text = a.key and q.community_id = p_community_id
   where char_length(btrim(a.value)) between 1 and 1000
  on conflict (question_id, user_id)
  do update set answer = excluded.answer, updated_at = now();

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'community.membership_requested', 'community', p_community_id, p_request_id,
          jsonb_build_object());

  return jsonb_build_object('ok', true, 'changed', true, 'status', 'pending');
end;
$$;

create or replace function public.get_my_community_membership(p_community_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_memberships;
begin
  if v_uid is null then
    return jsonb_build_object('ok', true, 'status', null);
  end if;
  select * into v_row
    from public.community_memberships
   where community_id = p_community_id and user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', true, 'status', null);
  end if;
  return jsonb_build_object('ok', true, 'status', v_row.status, 'role', v_row.role);
end;
$$;

create or replace function public.creator_list_membership_requests(p_community_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_requests jsonb;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if not private.can_moderate_community(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select coalesce(jsonb_agg(request_json order by requested_at asc), '[]'::jsonb)
    into v_requests
    from (
      select
        jsonb_build_object(
          'id', m.id,
          'userId', m.user_id,
          'displayName', p.display_name,
          'handle', p.handle,
          'avatarUrl', p.avatar_url,
          'message', m.request_message,
          'requestedAt', m.requested_at,
          'answers', coalesce((
            select jsonb_agg(jsonb_build_object(
              'questionId', q.id, 'prompt', q.prompt, 'answer', a.answer
            ) order by q.position)
              from public.community_membership_answers a
              join public.community_membership_questions q on q.id = a.question_id
             where a.user_id = m.user_id and a.community_id = m.community_id
          ), '[]'::jsonb)
        ) as request_json,
        m.requested_at
        from public.community_memberships m
        join public.profiles p on p.id = m.user_id
       where m.community_id = p_community_id
         and m.status = 'pending'
       order by m.requested_at asc
       limit 200
    ) rows;

  return jsonb_build_object('ok', true, 'requests', coalesce(v_requests, '[]'::jsonb));
end;
$$;

create or replace function public.creator_decide_membership_request(
  p_membership_id uuid,
  p_approve boolean,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_memberships;
  v_slug text;
  v_name text;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_row from public.community_memberships where id = p_membership_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_moderate_community(v_row.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_row.status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  if v_row.user_id = v_uid then
    -- A moderator cannot decide their own request.
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select c.slug, c.name into v_slug, v_name from public.communities c where c.id = v_row.community_id;

  if coalesce(p_approve, false) then
    update public.community_memberships
       set status = 'active', joined_at = coalesce(joined_at, now()),
           decided_at = now(), decided_by = v_uid, updated_at = now()
     where id = p_membership_id
    returning * into v_row;

    insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
    values (v_uid, 'community.membership_approved', 'community', v_row.community_id, p_request_id,
            jsonb_build_object('membershipId', v_row.id, 'userId', v_row.user_id));

    perform private.emit_notification(
      v_row.user_id, 'membership_approved',
      left('You are in: ' || coalesce(v_name, 'the community'), 120),
      'Your membership request was approved. Open the community to get started.',
      case when v_slug is null then '/home' else '/c/' || v_slug end,
      'membership-approved:' || v_row.id::text, 'community');

    return jsonb_build_object('ok', true, 'changed', true, 'status', 'active');
  end if;

  update public.community_memberships
     set status = 'left', decided_at = now(), decided_by = v_uid, updated_at = now()
   where id = p_membership_id
  returning * into v_row;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'community.membership_rejected', 'community', v_row.community_id, p_request_id,
          jsonb_build_object('membershipId', v_row.id, 'userId', v_row.user_id));

  perform private.emit_notification(
    v_row.user_id, 'membership_rejected',
    left('Request update: ' || coalesce(v_name, 'the community'), 120),
    'Your membership request was not approved this time.',
    case when v_slug is null then '/explore' else '/c/' || v_slug end,
    'membership-rejected:' || v_row.id::text, 'community');

  return jsonb_build_object('ok', true, 'changed', true, 'status', 'left');
end;
$$;

-- A new pending request tells the community's managers.
create or replace function private.notify_membership_request()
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
  if new.status <> 'pending' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'pending' then
      return new;
    end if;
  end if;

  select c.name, c.slug into v_name, v_slug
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
      v_manager, 'membership_request',
      left('New membership request in ' || v_name, 120),
      'Someone asked to join your community. Review the request.',
      '/dashboard/community',
      'membership-request:' || new.community_id::text || ':' || new.user_id::text, 'community');
  end loop;

  return new;
exception when others then
  return new;
end;
$$;

revoke all on function private.notify_membership_request() from public;

drop trigger if exists community_memberships_notify_request on public.community_memberships;
create trigger community_memberships_notify_request
  after insert or update of status on public.community_memberships
  for each row execute function private.notify_membership_request();

revoke all on function public.request_community_membership(uuid, jsonb, text, uuid) from public;
revoke all on function public.get_my_community_membership(uuid) from public;
revoke all on function public.creator_list_membership_requests(uuid) from public;
revoke all on function public.creator_decide_membership_request(uuid, boolean, uuid) from public;

grant execute on function public.request_community_membership(uuid, jsonb, text, uuid) to authenticated;
grant execute on function public.get_my_community_membership(uuid) to authenticated;
grant execute on function public.creator_list_membership_requests(uuid) to authenticated;
grant execute on function public.creator_decide_membership_request(uuid, boolean, uuid) to authenticated;
