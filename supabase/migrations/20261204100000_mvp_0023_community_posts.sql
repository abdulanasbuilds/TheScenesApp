-- MVP 0023 — community posts and comments.
--
-- The creator workspace could publish a community, its courses and its lessons, but a community
-- had no way to carry a conversation: there is no posts or comments table. This adds the two
-- tables plus the caller-bound command functions the workspace needs, following the accepted
-- Phase 3A / MVP 0020 conventions:
--
--   * auth.uid() is derived inside every function; no actor id is accepted.
--   * A caller may read a community's posts when they manage it, belong to it, or the community is
--     published, listed and public — mirroring the existing community read policies.
--   * Only the author may edit a post or comment. A workspace manager may delete content for
--     moderation. Comments disappear with their post (ON DELETE CASCADE).
--   * No client insert/update/delete grant exists on either table; writes go through the functions.
--   * Timestamps are database-set, results are bounded, and a null request_id is rejected.
--
-- This migration is additive: it creates new tables and functions and changes no existing object.
-- Applying it to a hosted environment is a separate, explicitly approved action.

-- ------------------------------------------------------------------------------------------------
-- 1. Private readability helpers (policy-safe: granted to authenticated, empty search path).
-- ------------------------------------------------------------------------------------------------

create or replace function private.can_read_community(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.communities c
    where c.id = p_community_id
      and (
        private.is_workspace_member(c.workspace_id, array['owner', 'admin', 'editor'])
        or private.is_community_member(c.id, array['member', 'moderator', 'manager'])
        or (c.status = 'published' and c.discoverability = 'listed' and c.privacy = 'public')
      )
  );
$$;

create or replace function private.can_post_in_community(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.communities c
    where c.id = p_community_id
      and (
        private.is_workspace_member(c.workspace_id, array['owner', 'admin', 'editor'])
        or private.is_community_member(c.id, array['member', 'moderator', 'manager'])
      )
  );
$$;

create or replace function private.can_moderate_community(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.communities c
    where c.id = p_community_id
      and private.is_workspace_member(c.workspace_id, array['owner', 'admin', 'editor'])
  );
$$;

revoke all on function private.can_read_community(uuid) from public;
revoke all on function private.can_post_in_community(uuid) from public;
revoke all on function private.can_moderate_community(uuid) from public;

grant execute on function private.can_read_community(uuid) to authenticated;

-- ------------------------------------------------------------------------------------------------
-- 2. Tables.
-- ------------------------------------------------------------------------------------------------

create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_posts_title_len
    check (title is null or char_length(btrim(title)) between 1 and 180),
  constraint community_posts_body_len check (char_length(btrim(body)) between 1 and 8000)
);

create index community_posts_community_idx
  on public.community_posts (community_id, created_at desc);
create index community_posts_author_idx on public.community_posts (author_id);

create table public.community_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_post_comments_body_len
    check (char_length(btrim(body)) between 1 and 2000)
);

create index community_post_comments_post_idx
  on public.community_post_comments (post_id, created_at);
create index community_post_comments_author_idx on public.community_post_comments (author_id);

alter table public.community_posts enable row level security;
alter table public.community_post_comments enable row level security;

revoke all on table public.community_posts from anon, authenticated;
revoke all on table public.community_post_comments from anon, authenticated;

grant select on table public.community_posts to authenticated;
grant select on table public.community_post_comments to authenticated;

-- Reads follow the community read model. Writes have no client policy; they exist only as the
-- caller-bound functions below.
create policy community_posts_select on public.community_posts
  for select
  to authenticated
  using (private.can_read_community(community_id));

create policy community_post_comments_select on public.community_post_comments
  for select
  to authenticated
  using (
    exists (
      select 1 from public.community_posts p
      where p.id = community_post_comments.post_id
    )
  );

-- ------------------------------------------------------------------------------------------------
-- 3. Command functions.
-- ------------------------------------------------------------------------------------------------

create or replace function public.create_community_post(
  p_community_id uuid,
  p_title text,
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
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_body text := btrim(coalesce(p_body, ''));
  v_row public.community_posts;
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

  if not private.can_post_in_community(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if char_length(v_body) < 1 or char_length(v_body) > 8000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_title is not null and char_length(v_title) > 180 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  insert into public.community_posts (community_id, author_id, title, body)
  values (p_community_id, v_uid, v_title, v_body)
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'post', jsonb_build_object('id', v_row.id, 'communityId', v_row.community_id)
  );
end;
$$;

create or replace function public.update_community_post(
  p_post_id uuid,
  p_title text,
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
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_body text := btrim(coalesce(p_body, ''));
  v_existing public.community_posts;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_existing from public.community_posts where id = p_post_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_existing.author_id <> v_uid then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if char_length(v_body) < 1 or char_length(v_body) > 8000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_title is not null and char_length(v_title) > 180 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.community_posts
     set title = v_title,
         body = v_body,
         updated_at = now()
   where id = p_post_id
  returning * into v_existing;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'post', jsonb_build_object('id', v_existing.id, 'communityId', v_existing.community_id)
  );
end;
$$;

create or replace function public.delete_community_post(p_post_id uuid, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.community_posts;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_existing from public.community_posts where id = p_post_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;

  if v_existing.author_id <> v_uid
     and not private.can_moderate_community(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  delete from public.community_posts where id = p_post_id;

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

create or replace function public.create_post_comment(
  p_post_id uuid,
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
  v_post public.community_posts;
  v_row public.community_post_comments;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_post from public.community_posts where id = p_post_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_post_in_community(v_post.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if char_length(v_body) < 1 or char_length(v_body) > 2000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  insert into public.community_post_comments (post_id, author_id, body)
  values (p_post_id, v_uid, v_body)
  returning * into v_row;

  return jsonb_build_object('ok', true, 'changed', true, 'comment', jsonb_build_object('id', v_row.id));
end;
$$;

create or replace function public.update_post_comment(
  p_comment_id uuid,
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
  v_existing public.community_post_comments;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_existing from public.community_post_comments where id = p_comment_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_existing.author_id <> v_uid then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if char_length(v_body) < 1 or char_length(v_body) > 2000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.community_post_comments
     set body = v_body,
         updated_at = now()
   where id = p_comment_id
  returning * into v_existing;

  return jsonb_build_object('ok', true, 'changed', true, 'comment', jsonb_build_object('id', v_existing.id));
end;
$$;

create or replace function public.delete_post_comment(p_comment_id uuid, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.community_post_comments;
  v_community_id uuid;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_existing from public.community_post_comments where id = p_comment_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;

  select community_id into v_community_id
    from public.community_posts
   where id = v_existing.post_id;

  if v_existing.author_id <> v_uid
     and not private.can_moderate_community(v_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  delete from public.community_post_comments where id = p_comment_id;

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

revoke all on function public.create_community_post(uuid, text, text, uuid) from public;
revoke all on function public.update_community_post(uuid, text, text, uuid) from public;
revoke all on function public.delete_community_post(uuid, uuid) from public;
revoke all on function public.create_post_comment(uuid, text, uuid) from public;
revoke all on function public.update_post_comment(uuid, text, uuid) from public;
revoke all on function public.delete_post_comment(uuid, uuid) from public;

grant execute on function public.create_community_post(uuid, text, text, uuid) to authenticated;
grant execute on function public.update_community_post(uuid, text, text, uuid) to authenticated;
grant execute on function public.delete_community_post(uuid, uuid) to authenticated;
grant execute on function public.create_post_comment(uuid, text, uuid) to authenticated;
grant execute on function public.update_post_comment(uuid, text, uuid) to authenticated;
grant execute on function public.delete_post_comment(uuid, uuid) to authenticated;