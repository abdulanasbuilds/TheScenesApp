-- MVP 0036 — direct messaging.
--
-- The community surface could post, comment and react, but there was no way for two members to hold
-- a private conversation: the member messaging workspace was a browser-only sandbox with no server
-- store. This adds the real store and the caller-bound functions the workspace needs, following the
-- accepted Phase 3A / MVP 0020 conventions:
--
--   * auth.uid() is derived inside every function; no actor id is accepted.
--   * A caller may read a conversation, its participants and its messages only while they are an
--     active participant of that conversation. Row visibility is decided by RLS on the tables and
--     re-derived inside the read functions, so a hidden row never reaches the client.
--   * A participant may send a message as themselves only. There is no way to write as someone else.
--   * A one-to-one conversation has a deterministic key (the two participant ids, sorted), so the
--     same pair can never accumulate duplicate threads; the unique index enforces it.
--   * No client insert/update/delete grant exists on any table; writes go through the functions.
--   * Timestamps are database-set, results are bounded, and a null request_id is rejected.
--
-- This migration is additive: it creates new tables and functions and changes no existing object.
-- Applying it to a hosted environment is a separate, explicitly approved action.

-- The helper below references the messaging tables, and the read functions reference the helper.
-- Body validation is deferred to first call (all objects exist by the end of the migration), matching
-- the accepted Phase 3A helper convention.
set check_function_bodies = off;

-- ------------------------------------------------------------------------------------------------
-- 1. Private readability helper (policy-safe: granted to authenticated, empty search path).
-- ------------------------------------------------------------------------------------------------

create or replace function private.is_conversation_participant(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = p_conversation_id
      and cp.user_id = auth.uid()
  );
$$;

revoke all on function private.is_conversation_participant(uuid) from public;
grant execute on function private.is_conversation_participant(uuid) to authenticated;

-- ------------------------------------------------------------------------------------------------
-- 2. Tables.
-- ------------------------------------------------------------------------------------------------

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  conversation_key text not null unique,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create index conversations_last_message_idx on public.conversations (last_message_at desc);

create table public.conversation_participants (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  is_muted boolean not null default false,
  primary key (conversation_id, user_id)
);

create index conversation_participants_user_idx
  on public.conversation_participants (user_id, conversation_id);

create table public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  constraint direct_messages_body_len check (char_length(btrim(body)) between 1 and 4000)
);

create index direct_messages_conversation_idx
  on public.direct_messages (conversation_id, created_at desc);
create index direct_messages_sender_idx on public.direct_messages (sender_id);

alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.direct_messages enable row level security;

revoke all on table public.conversations from anon, authenticated;
revoke all on table public.conversation_participants from anon, authenticated;
revoke all on table public.direct_messages from anon, authenticated;

grant select on table public.conversations to authenticated;
grant select on table public.conversation_participants to authenticated;
grant select on table public.direct_messages to authenticated;

create policy conversations_select on public.conversations
  for select
  to authenticated
  using (private.is_conversation_participant(id));

create policy conversation_participants_select on public.conversation_participants
  for select
  to authenticated
  using (private.is_conversation_participant(conversation_id));

create policy direct_messages_select on public.direct_messages
  for select
  to authenticated
  using (private.is_conversation_participant(conversation_id));

-- ------------------------------------------------------------------------------------------------
-- 3. Command and read functions.
-- ------------------------------------------------------------------------------------------------

create or replace function public.start_direct_conversation(
  p_participant_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_key text;
  v_existing public.conversations;
  v_created boolean := false;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_participant_id is null or p_participant_id = v_uid then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_participant_id and p.status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_key := least(v_uid::text, p_participant_id::text) || ':' || greatest(v_uid::text, p_participant_id::text);

  select * into v_existing from public.conversations where conversation_key = v_key;
  if not found then
    insert into public.conversations (conversation_key, created_by)
    values (v_key, v_uid)
    returning * into v_existing;

    insert into public.conversation_participants (conversation_id, user_id)
    values (v_existing.id, v_uid), (v_existing.id, p_participant_id);

    v_created := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'changed', v_created,
    'conversation', jsonb_build_object('id', v_existing.id)
  );
end;
$$;

create or replace function public.send_direct_message(
  p_conversation_id uuid,
  p_body text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_row public.direct_messages;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_conversation_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.is_conversation_participant(p_conversation_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if char_length(v_body) < 1 or char_length(v_body) > 4000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  insert into public.direct_messages (conversation_id, sender_id, body)
  values (p_conversation_id, v_uid, v_body)
  returning * into v_row;

  update public.conversations
     set last_message_at = v_row.created_at
   where id = p_conversation_id;

  update public.conversation_participants
     set last_read_at = v_row.created_at
   where conversation_id = p_conversation_id and user_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'message', jsonb_build_object('id', v_row.id, 'createdAt', v_row.created_at)
  );
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if not private.is_conversation_participant(p_conversation_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  update public.conversation_participants
     set last_read_at = now()
   where conversation_id = p_conversation_id and user_id = v_uid;

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

create or replace function public.list_my_conversations()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select coalesce(
           jsonb_agg(conv order by conv ->> 'lastMessageAt' desc nulls last),
           '[]'::jsonb
         )
    into v_items
    from (
      select jsonb_build_object(
        'id', c.id,
        'createdAt', c.created_at,
        'lastMessageAt', c.last_message_at,
        'unread', (
          select count(*)
            from public.direct_messages m
           where m.conversation_id = c.id
             and m.sender_id <> v_uid
             and m.created_at > coalesce(cp.last_read_at, to_timestamp(0))
        ),
        'participants', (
          select coalesce(
                   jsonb_agg(
                     jsonb_build_object(
                       'id', p.id,
                       'displayName', p.display_name,
                       'handle', p.handle,
                       'avatarUrl', p.avatar_url
                     )
                     order by p.display_name
                   ),
                   '[]'::jsonb
                 )
            from public.conversation_participants cp2
            join public.profiles p on p.id = cp2.user_id
           where cp2.conversation_id = c.id
             and cp2.user_id <> v_uid
        ),
        'lastMessage', (
          select jsonb_build_object(
                   'id', m.id,
                   'senderId', m.sender_id,
                   'body', m.body,
                   'createdAt', m.created_at
                 )
            from public.direct_messages m
           where m.conversation_id = c.id
           order by m.created_at desc
           limit 1
        )
      ) as conv
        from public.conversations c
        join public.conversation_participants cp on cp.conversation_id = c.id
       where cp.user_id = v_uid
    ) sub;

  return jsonb_build_object('ok', true, 'conversations', v_items);
end;
$$;

create or replace function public.get_conversation_messages(
  p_conversation_id uuid,
  p_limit int default 50,
  p_before timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_limit int := greatest(1, least(coalesce(p_limit, 50), 100));
  v_messages jsonb;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_conversation_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.is_conversation_participant(p_conversation_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', t.id,
               'senderId', t.sender_id,
               'body', t.body,
               'createdAt', t.created_at,
               'editedAt', t.edited_at
             )
             order by t.created_at asc
           ),
           '[]'::jsonb
         )
    into v_messages
    from (
      select m.id, m.sender_id, m.body, m.created_at, m.edited_at
        from public.direct_messages m
       where m.conversation_id = p_conversation_id
         and (p_before is null or m.created_at < p_before)
       order by m.created_at desc
       limit v_limit
    ) t;

  return jsonb_build_object('ok', true, 'messages', v_messages);
end;
$$;

revoke all on function public.start_direct_conversation(uuid, uuid) from public;
revoke all on function public.send_direct_message(uuid, text, uuid) from public;
revoke all on function public.mark_conversation_read(uuid) from public;
revoke all on function public.list_my_conversations() from public;
revoke all on function public.get_conversation_messages(uuid, int, timestamptz) from public;

grant execute on function public.start_direct_conversation(uuid, uuid) to authenticated;
grant execute on function public.send_direct_message(uuid, text, uuid) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.list_my_conversations() to authenticated;
grant execute on function public.get_conversation_messages(uuid, int, timestamptz) to authenticated;

-- Restore reset-time body validation.
set check_function_bodies = on;
