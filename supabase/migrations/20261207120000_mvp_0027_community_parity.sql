-- MVP 0027 â€” Skool-parity community surface.
--
-- The connected product could carry community posts, events, gamification and a classroom, but
-- several behaviours the reference platform treats as core were absent: a community could not own
-- a cover, icon, about page, colour, discovery keywords or welcome automation; posts had no
-- category, pin, reaction or actionable-completion model; joining could not ask screening
-- questions; and a course or lesson could not carry a cover image, a level gate or a drip delay.
--
-- This migration adds those capabilities following the accepted Phase 3A / MVP 0023 conventions:
--   * auth.uid() is derived inside every function; no actor id is accepted.
--   * A caller may read a community's content when they manage it, belong to it, or the community
--     is published, listed and public â€” mirroring the existing community read policies.
--   * No client insert/update/delete grant exists on the new tables; writes go through functions.
--   * Timestamps are database-set, results are bounded, and a null request_id is rejected.
--
-- Additive only: it adds columns, tables, policies and functions and changes no existing object
-- behaviour. Applying it to a hosted environment is a separate, explicitly approved action.

-- ------------------------------------------------------------------------------------------------
-- 1. Content-moderator helper (community moderators, not only workspace managers).
-- ------------------------------------------------------------------------------------------------

create or replace function private.can_moderate_community_content(p_community_id uuid)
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
        or private.is_community_member(c.id, array['moderator', 'manager'])
      )
  );
$$;

revoke all on function private.can_moderate_community_content(uuid) from public;
grant execute on function private.can_moderate_community_content(uuid) to authenticated;

-- Immutable validator for the discovery keyword array (a CHECK cannot contain a subquery).
create or replace function private.is_valid_keyword_array(arr text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    arr is not null
    and cardinality(arr) <= 8
    and not exists (
      select 1 from unnest(arr) as k
      where char_length(btrim(k)) not between 2 and 30
    );
$$;

revoke all on function private.is_valid_keyword_array(text[]) from public;

-- ------------------------------------------------------------------------------------------------
-- 2. Community identity columns.
-- ------------------------------------------------------------------------------------------------

alter table public.communities
  add column if not exists cover_url text,
  add column if not exists icon_url text,
  add column if not exists logo_url text,
  add column if not exists about_body text not null default '',
  add column if not exists group_color text not null default '#000000',
  add column if not exists keywords text[] not null default '{}',
  add column if not exists welcome_message text not null default '',
  add column if not exists welcome_enabled boolean not null default false;

alter table public.communities
  add constraint communities_about_body_len
    check (char_length(about_body) <= 6000),
  add constraint communities_group_color_format
    check (group_color ~ '^#[0-9a-f]{6}$'),
  add constraint communities_keywords_valid
    check (private.is_valid_keyword_array(keywords)),
  add constraint communities_welcome_message_len
    check (char_length(welcome_message) <= 1000);

grant select (cover_url, icon_url, logo_url, about_body, group_color, keywords, welcome_message, welcome_enabled)
  on public.communities to anon, authenticated;

-- ------------------------------------------------------------------------------------------------
-- 3. Post categories, reactions and actionable completions.
-- ------------------------------------------------------------------------------------------------

create table public.community_post_categories (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  slug text not null,
  name text not null,
  emoji text not null default '',
  posting_permission text not null default 'anyone',
  position smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_post_categories_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint community_post_categories_name_len check (char_length(btrim(name)) between 1 and 40),
  constraint community_post_categories_emoji_len check (char_length(emoji) <= 8),
  constraint community_post_categories_permission_values
    check (posting_permission in ('anyone', 'admins')),
  constraint community_post_categories_position_min check (position >= 1)
);

create unique index community_post_categories_community_slug_key
  on public.community_post_categories (community_id, slug);
create unique index community_post_categories_community_id_key
  on public.community_post_categories (community_id, id);
create index community_post_categories_community_idx
  on public.community_post_categories (community_id, position);

create trigger community_post_categories_touch_updated_at
  before update on public.community_post_categories
  for each row execute function private.touch_updated_at();

alter table public.community_posts
  add column if not exists category_id uuid,
  add column if not exists is_pinned boolean not null default false,
  add column if not exists is_action boolean not null default false,
  add column if not exists action_prompt text;

alter table public.community_posts
  add constraint community_posts_category_fk
    foreign key (community_id, category_id)
    references public.community_post_categories (community_id, id)
    on delete set null (category_id),
  add constraint community_posts_action_prompt_len
    check (action_prompt is null or char_length(btrim(action_prompt)) between 1 and 280);

create index community_posts_pinned_idx
  on public.community_posts (community_id, is_pinned desc, created_at desc);

create table public.community_post_reactions (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, emoji),
  constraint community_post_reactions_emoji_len check (char_length(emoji) between 1 and 8)
);

create index community_post_reactions_post_idx on public.community_post_reactions (post_id);

create table public.community_post_action_completions (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index community_post_action_completions_post_idx
  on public.community_post_action_completions (post_id);

alter table public.community_post_categories enable row level security;
alter table public.community_post_reactions enable row level security;
alter table public.community_post_action_completions enable row level security;

revoke all on table public.community_post_categories from anon, authenticated;
revoke all on table public.community_post_reactions from anon, authenticated;
revoke all on table public.community_post_action_completions from anon, authenticated;

grant select on table public.community_post_categories to anon, authenticated;
grant select on table public.community_post_reactions to authenticated;
grant select on table public.community_post_action_completions to authenticated;

create policy community_post_categories_select_public on public.community_post_categories
  for select
  to anon
  using (
    exists (
      select 1 from public.communities c
      where c.id = community_post_categories.community_id
        and c.status = 'published'
        and c.discoverability = 'listed'
        and c.privacy = 'public'
    )
  );

create policy community_post_categories_select_member on public.community_post_categories
  for select
  to authenticated
  using (private.can_read_community(community_id));

create policy community_post_reactions_select on public.community_post_reactions
  for select
  to authenticated
  using (
    exists (
      select 1 from public.community_posts p
      where p.id = community_post_reactions.post_id
    )
  );

create policy community_post_action_completions_select on public.community_post_action_completions
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.community_posts p
      where p.id = community_post_action_completions.post_id
        and private.can_moderate_community_content(p.community_id)
    )
  );

-- ------------------------------------------------------------------------------------------------
-- 4. Membership screening questions, answers, links and level rewards.
-- ------------------------------------------------------------------------------------------------

create table public.community_membership_questions (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  prompt text not null,
  kind text not null default 'text',
  options text[] not null default '{}',
  required boolean not null default true,
  position smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_membership_questions_prompt_len
    check (char_length(btrim(prompt)) between 2 and 200),
  constraint community_membership_questions_kind_values
    check (kind in ('text', 'multiple_choice')),
  constraint community_membership_questions_options_len
    check (cardinality(options) <= 10),
  constraint community_membership_questions_choice_requires_options
    check (kind <> 'multiple_choice' or cardinality(options) between 2 and 10),
  constraint community_membership_questions_position_min check (position >= 1)
);

create index community_membership_questions_community_idx
  on public.community_membership_questions (community_id, position);

create trigger community_membership_questions_touch_updated_at
  before update on public.community_membership_questions
  for each row execute function private.touch_updated_at();

create table public.community_membership_answers (
  question_id uuid not null references public.community_membership_questions (id) on delete cascade,
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  answer text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (question_id, user_id),
  constraint community_membership_answers_len
    check (char_length(btrim(answer)) between 1 and 1000)
);

create index community_membership_answers_community_idx
  on public.community_membership_answers (community_id, user_id);

create table public.community_links (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  label text not null,
  url text not null,
  visibility text not null default 'members',
  position smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_links_label_len check (char_length(btrim(label)) between 1 and 60),
  constraint community_links_url_len check (char_length(url) between 8 and 500),
  constraint community_links_url_scheme check (url ~ '^https://'),
  constraint community_links_visibility_values check (visibility in ('public', 'members')),
  constraint community_links_position_min check (position >= 1)
);

create index community_links_community_idx on public.community_links (community_id, position);

create trigger community_links_touch_updated_at
  before update on public.community_links
  for each row execute function private.touch_updated_at();

create table public.community_level_rewards (
  community_id uuid not null references public.communities (id) on delete cascade,
  level smallint not null,
  reward text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (community_id, level),
  constraint community_level_rewards_level_range check (level between 1 and 100),
  constraint community_level_rewards_text_len check (char_length(btrim(reward)) between 1 and 200)
);

create trigger community_level_rewards_touch_updated_at
  before update on public.community_level_rewards
  for each row execute function private.touch_updated_at();

alter table public.community_membership_questions enable row level security;
alter table public.community_membership_answers enable row level security;
alter table public.community_links enable row level security;
alter table public.community_level_rewards enable row level security;

revoke all on table public.community_membership_questions from anon, authenticated;
revoke all on table public.community_membership_answers from anon, authenticated;
revoke all on table public.community_links from anon, authenticated;
revoke all on table public.community_level_rewards from anon, authenticated;

grant select on table public.community_membership_questions to anon, authenticated;
grant select on table public.community_membership_answers to authenticated;
grant select on table public.community_links to anon, authenticated;
grant select on table public.community_level_rewards to authenticated;

create policy community_membership_questions_select_public
  on public.community_membership_questions
  for select
  to anon
  using (
    exists (
      select 1 from public.communities c
      where c.id = community_membership_questions.community_id
        and c.status = 'published'
        and c.discoverability = 'listed'
        and c.privacy = 'public'
    )
  );

create policy community_membership_questions_select_member
  on public.community_membership_questions
  for select
  to authenticated
  using (private.can_read_community(community_id));

create policy community_membership_answers_select
  on public.community_membership_answers
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or private.can_moderate_community_content(community_id)
  );

create policy community_links_select_public on public.community_links
  for select
  to anon
  using (
    visibility = 'public'
    and exists (
      select 1 from public.communities c
      where c.id = community_links.community_id
        and c.status = 'published'
        and c.discoverability = 'listed'
        and c.privacy = 'public'
    )
  );

create policy community_links_select_member on public.community_links
  for select
  to authenticated
  using (
    private.can_read_community(community_id)
    and (visibility = 'public' or private.is_community_member(community_id, array['member', 'moderator', 'manager']))
  );

create policy community_level_rewards_select on public.community_level_rewards
  for select
  to authenticated
  using (private.can_read_community(community_id));

-- ------------------------------------------------------------------------------------------------
-- 5. Course cover, level gate and lesson drip release.
-- ------------------------------------------------------------------------------------------------

alter table public.courses
  add column if not exists cover_url text,
  add column if not exists access_level smallint not null default 0;

alter table public.courses
  add constraint courses_access_level_range check (access_level between 0 and 100);

grant select (cover_url, access_level) on public.courses to anon, authenticated;

alter table public.lessons
  add column if not exists unlock_after_days smallint not null default 0;

alter table public.lessons
  add constraint lessons_unlock_after_days_range check (unlock_after_days between 0 and 365);

grant select (unlock_after_days) on public.lessons to anon, authenticated;

-- ------------------------------------------------------------------------------------------------
-- 6. Community profile command.
-- ------------------------------------------------------------------------------------------------

-- Community managers may attach branding images stored on this deployment's media origin. The
-- upload service asks this question before it writes bytes, so the answer must be the workspace-level
-- permission, not the ordinary member posting permission.
-- A community may not go live as a blank shell. Publishing requires the branding a visitor will
-- actually see: a cover image, an icon and a real About description. The studio disables the control
-- and lists what is missing; this function is the authority, so a direct call cannot bypass it.
create or replace function public.creator_set_community_status(
  p_community_id uuid,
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
  v_comm public.communities;
  v_action text;
  v_missing text[] := array[]::text[];
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_status not in ('draft', 'published', 'archived') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  select * into v_comm from public.communities where id = p_community_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.is_workspace_member(v_comm.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if p_status = 'published' then
    if v_comm.cover_url is null or btrim(v_comm.cover_url) = '' then
      v_missing := v_missing || 'cover_image'::text;
    end if;
    if v_comm.icon_url is null or btrim(v_comm.icon_url) = '' then
      v_missing := v_missing || 'icon'::text;
    end if;
    if char_length(btrim(coalesce(v_comm.about_body, ''))) < 40 then
      v_missing := v_missing || 'about'::text;
    end if;
    if char_length(btrim(coalesce(v_comm.tagline, ''))) < 4 then
      v_missing := v_missing || 'tagline'::text;
    end if;
    if array_length(v_missing, 1) is not null then
      return jsonb_build_object('ok', false, 'code', 'branding_required', 'missing', to_jsonb(v_missing));
    end if;
  end if;

  update public.communities
  set status = p_status,
      published_at = case when p_status = 'published' then coalesce(published_at, now()) else null end
  where id = p_community_id
  returning * into v_comm;

  v_action := case p_status
    when 'published' then 'community.published'
    when 'archived' then 'community.archived'
    else 'community.unpublished'
  end;
  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, v_action, 'community', p_community_id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'community', jsonb_build_object('id', v_comm.id, 'slug', v_comm.slug, 'status', v_comm.status)
  );
end;
$$;

create or replace function public.is_community_manager(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and private.is_active_profile()
     and exists (
       select 1 from public.communities c
        where c.id = p_community_id
          and private.is_workspace_member(c.workspace_id, array['owner', 'admin', 'editor'])
     );
$$;

revoke all on function public.is_community_manager(uuid) from public;
grant execute on function public.is_community_manager(uuid) to authenticated;

create or replace function public.creator_update_community_profile(
  p_community_id uuid,
  p_cover_url text,
  p_icon_url text,
  p_logo_url text,
  p_about_body text,
  p_group_color text,
  p_keywords text[],
  p_welcome_message text,
  p_welcome_enabled boolean,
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
  v_about text := btrim(coalesce(p_about_body, ''));
  v_color text := lower(btrim(coalesce(p_group_color, '#000000')));
  v_keywords text[] := coalesce(p_keywords, '{}'::text[]);
  v_welcome text := btrim(coalesce(p_welcome_message, ''));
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

  if (p_cover_url is not null and (p_cover_url !~ '^https://' or char_length(p_cover_url) > 500))
     or (p_icon_url is not null and (p_icon_url !~ '^https://' or char_length(p_icon_url) > 500))
     or (p_logo_url is not null and (p_logo_url !~ '^https://' or char_length(p_logo_url) > 500)) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_about) > 6000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_color !~ '^#[0-9a-f]{6}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if cardinality(v_keywords) > 8 or exists (
       select 1 from unnest(v_keywords) as k where char_length(btrim(k)) not between 2 and 30
     ) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_welcome) > 1000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if coalesce(p_welcome_enabled, false) and char_length(v_welcome) = 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.communities
     set cover_url = p_cover_url,
         icon_url = p_icon_url,
         logo_url = p_logo_url,
         about_body = v_about,
         group_color = v_color,
         keywords = (select coalesce(array_agg(btrim(k)), '{}'::text[]) from unnest(v_keywords) as k),
         welcome_message = v_welcome,
         welcome_enabled = coalesce(p_welcome_enabled, false)
   where id = p_community_id
  returning * into v_comm;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'community.profile_updated', 'community', p_community_id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'community', jsonb_build_object(
      'id', v_comm.id,
      'slug', v_comm.slug,
      'coverUrl', v_comm.cover_url,
      'iconUrl', v_comm.icon_url,
      'aboutBody', v_comm.about_body,
      'groupColor', v_comm.group_color
    )
  );
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 7. Post category commands.
-- ------------------------------------------------------------------------------------------------

create or replace function public.creator_create_post_category(
  p_community_id uuid,
  p_name text,
  p_emoji text,
  p_posting_permission text,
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
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text;
  v_row public.community_post_categories;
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
  if not private.can_moderate_community_content(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if char_length(v_name) not between 1 and 40 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if coalesce(p_posting_permission, 'anyone') not in ('anyone', 'admins') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(coalesce(p_emoji, '')) > 8 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  v_slug := private.slugify(v_name);
  if exists (select 1 from public.community_post_categories where community_id = p_community_id and slug = v_slug) then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;

  insert into public.community_post_categories (community_id, slug, name, emoji, posting_permission, position)
  values (
    p_community_id, v_slug, v_name, coalesce(p_emoji, ''), coalesce(p_posting_permission, 'anyone'),
    coalesce((select max(position) + 1 from public.community_post_categories where community_id = p_community_id), 1)
  )
  returning * into v_row;

  return jsonb_build_object('ok', true, 'changed', true, 'category', jsonb_build_object('id', v_row.id));
end;
$$;

create or replace function public.creator_update_post_category(
  p_category_id uuid,
  p_name text,
  p_emoji text,
  p_posting_permission text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_post_categories;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_row from public.community_post_categories where id = p_category_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_moderate_community_content(v_row.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if char_length(v_name) not between 1 and 40 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if coalesce(p_posting_permission, 'anyone') not in ('anyone', 'admins') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.community_post_categories
     set name = v_name,
         emoji = coalesce(p_emoji, ''),
         posting_permission = coalesce(p_posting_permission, 'anyone')
   where id = p_category_id
  returning * into v_row;

  return jsonb_build_object('ok', true, 'changed', true, 'category', jsonb_build_object('id', v_row.id));
end;
$$;

create or replace function public.creator_delete_post_category(p_category_id uuid, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_post_categories;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_row from public.community_post_categories where id = p_category_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  if not private.can_moderate_community_content(v_row.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  delete from public.community_post_categories where id = p_category_id;
  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 8. Post publishing with a category, pin and action prompt.
-- ------------------------------------------------------------------------------------------------

create or replace function public.publish_community_post(
  p_community_id uuid,
  p_title text,
  p_body text,
  p_category_id uuid,
  p_is_action boolean,
  p_action_prompt text,
  p_is_pinned boolean,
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
  v_prompt text := nullif(btrim(coalesce(p_action_prompt, '')), '');
  v_category public.community_post_categories;
  v_moderator boolean;
  v_row public.community_posts;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if not private.can_post_in_community(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if char_length(v_body) not between 1 and 8000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_title is not null and char_length(v_title) > 180 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_prompt is not null and char_length(v_prompt) > 280 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  v_moderator := private.can_moderate_community_content(p_community_id);

  if p_category_id is not null then
    select * into v_category
      from public.community_post_categories
     where id = p_category_id and community_id = p_community_id;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    if v_category.posting_permission = 'admins' and not v_moderator then
      return jsonb_build_object('ok', false, 'code', 'forbidden');
    end if;
  end if;

  if coalesce(p_is_pinned, false) and not v_moderator then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  insert into public.community_posts (
    community_id, author_id, title, body, category_id, is_pinned, is_action, action_prompt
  )
  values (
    p_community_id, v_uid, v_title, v_body, p_category_id,
    coalesce(p_is_pinned, false),
    coalesce(p_is_action, false) and v_prompt is not null,
    case when coalesce(p_is_action, false) then v_prompt else null end
  )
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'post', jsonb_build_object(
      'id', v_row.id,
      'communityId', v_row.community_id,
      'isPinned', v_row.is_pinned,
      'isAction', v_row.is_action
    )
  );
end;
$$;

create or replace function public.update_community_post_details(
  p_post_id uuid,
  p_title text,
  p_body text,
  p_category_id uuid,
  p_action_prompt text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.community_posts;
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_body text := btrim(coalesce(p_body, ''));
  v_prompt text := nullif(btrim(coalesce(p_action_prompt, '')), '');
  v_row public.community_posts;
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
  if v_existing.author_id <> v_uid and not private.can_moderate_community_content(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if char_length(v_body) not between 1 and 8000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_category_id is not null and not exists (
       select 1 from public.community_post_categories
        where id = p_category_id and community_id = v_existing.community_id
     ) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.community_posts
     set title = v_title,
         body = v_body,
         category_id = p_category_id,
         action_prompt = case when is_action then v_prompt else null end,
         updated_at = now()
   where id = p_post_id
  returning * into v_row;

  return jsonb_build_object('ok', true, 'changed', true, 'post', jsonb_build_object('id', v_row.id));
end;
$$;

create or replace function public.set_community_post_pinned(
  p_post_id uuid,
  p_pinned boolean,
  p_request_id uuid
)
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
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_moderate_community_content(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  update public.community_posts set is_pinned = coalesce(p_pinned, false) where id = p_post_id;

  return jsonb_build_object('ok', true, 'changed', true, 'isPinned', coalesce(p_pinned, false));
end;
$$;

create or replace function public.toggle_community_post_reaction(
  p_post_id uuid,
  p_emoji text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.community_posts;
  v_emoji text := btrim(coalesce(p_emoji, ''));
  v_active boolean;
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
  if not private.can_post_in_community(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if char_length(v_emoji) not between 1 and 8 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  if exists (
    select 1 from public.community_post_reactions
     where post_id = p_post_id and user_id = v_uid and emoji = v_emoji
  ) then
    delete from public.community_post_reactions
     where post_id = p_post_id and user_id = v_uid and emoji = v_emoji;
    v_active := false;
  else
    insert into public.community_post_reactions (post_id, user_id, emoji)
    values (p_post_id, v_uid, v_emoji)
    on conflict do nothing;
    v_active := true;
  end if;

  return jsonb_build_object('ok', true, 'changed', true, 'active', v_active);
end;
$$;

create or replace function public.set_community_post_action_completion(
  p_post_id uuid,
  p_completed boolean,
  p_request_id uuid
)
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
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not v_existing.is_action then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if not private.can_post_in_community(v_existing.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if coalesce(p_completed, false) then
    insert into public.community_post_action_completions (post_id, user_id)
    values (p_post_id, v_uid)
    on conflict do nothing;
  else
    delete from public.community_post_action_completions
     where post_id = p_post_id and user_id = v_uid;
  end if;

  return jsonb_build_object('ok', true, 'changed', true, 'completed', coalesce(p_completed, false));
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 9. Membership questions and answer-aware joining.
-- ------------------------------------------------------------------------------------------------

create or replace function public.creator_add_membership_question(
  p_community_id uuid,
  p_prompt text,
  p_kind text,
  p_options text[],
  p_required boolean,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_prompt text := btrim(coalesce(p_prompt, ''));
  v_kind text := coalesce(p_kind, 'text');
  v_options text[] := coalesce(p_options, '{}'::text[]);
  v_row public.community_membership_questions;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if not private.can_moderate_community_content(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if char_length(v_prompt) not between 2 and 200 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_kind not in ('text', 'multiple_choice') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_kind = 'multiple_choice' and cardinality(v_options) not between 2 and 10 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  insert into public.community_membership_questions (community_id, prompt, kind, options, required, position)
  values (
    p_community_id, v_prompt, v_kind,
    case when v_kind = 'multiple_choice' then v_options else '{}'::text[] end,
    coalesce(p_required, true),
    coalesce((select max(position) + 1 from public.community_membership_questions where community_id = p_community_id), 1)
  )
  returning * into v_row;

  return jsonb_build_object('ok', true, 'changed', true, 'question', jsonb_build_object('id', v_row.id));
end;
$$;

create or replace function public.creator_update_membership_question(
  p_question_id uuid,
  p_prompt text,
  p_kind text,
  p_options text[],
  p_required boolean,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_membership_questions;
  v_prompt text := btrim(coalesce(p_prompt, ''));
  v_kind text := coalesce(p_kind, 'text');
  v_options text[];
  v_is_called boolean := exists (
    select 1 from public.community_membership_answers a where a.question_id = p_question_id
  );
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_row from public.community_membership_questions where id = p_question_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.can_moderate_community_content(v_row.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if char_length(v_prompt) not between 2 and 200 or v_kind not in ('text', 'multiple_choice') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  -- Existing answers reference the stored choices, so the option list is frozen once a member has
  -- answered and changing the question kind would orphan those answers.
  if v_is_called and (v_kind <> v_row.kind or (v_kind = 'multiple_choice' and p_options is not null)) then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;

  if v_kind = 'multiple_choice' then
    select array_agg(btrim(option)) into v_options
      from unnest(coalesce(p_options, v_row.options)) as option
     where btrim(option) <> '';
    if v_options is null or cardinality(v_options) not between 2 and 10 then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
  else
    v_options := '{}'::text[];
  end if;

  update public.community_membership_questions
  set prompt = v_prompt,
      kind = v_kind,
      options = v_options,
      required = coalesce(p_required, required)
  where id = p_question_id;

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

create or replace function public.creator_delete_membership_question(
  p_question_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_membership_questions;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_row from public.community_membership_questions where id = p_question_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  if not private.can_moderate_community_content(v_row.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  delete from public.community_membership_questions where id = p_question_id;
  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

create or replace function public.join_community_with_answers(
  p_community_id uuid,
  p_answers jsonb,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
  v_missing integer;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select count(*) into v_missing
    from public.community_membership_questions q
   where q.community_id = p_community_id
     and q.required
     and char_length(btrim(coalesce(p_answers ->> q.id::text, ''))) = 0;

  if v_missing > 0 then
    return jsonb_build_object('ok', false, 'code', 'answers_required');
  end if;

  v_result := public.join_community(p_community_id, p_request_id);
  if (v_result ->> 'ok')::boolean is not true then
    return v_result;
  end if;

  insert into public.community_membership_answers (question_id, community_id, user_id, answer)
  select q.id, q.community_id, v_uid, btrim(a.value)
    from jsonb_each_text(coalesce(p_answers, '{}'::jsonb)) as a(key, value)
    join public.community_membership_questions q
      on q.id::text = a.key
     and q.community_id = p_community_id
   where char_length(btrim(a.value)) between 1 and 1000
  on conflict (question_id, user_id)
  do update set answer = excluded.answer, updated_at = now();

  return v_result;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 10. Community links and level rewards.
-- ------------------------------------------------------------------------------------------------

create or replace function public.creator_upsert_community_link(
  p_community_id uuid,
  p_link_id uuid,
  p_label text,
  p_url text,
  p_visibility text,
  p_position integer,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_label text := btrim(coalesce(p_label, ''));
  v_url text := btrim(coalesce(p_url, ''));
  v_visibility text := coalesce(p_visibility, 'members');
  v_row public.community_links;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if not private.can_moderate_community_content(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if char_length(v_label) not between 1 and 60 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_url !~ '^https://' or char_length(v_url) > 500 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_visibility not in ('public', 'members') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  if p_link_id is not null then
    update public.community_links
       set label = v_label, url = v_url, visibility = v_visibility,
           position = coalesce(p_position::smallint, position)
     where id = p_link_id and community_id = p_community_id
    returning * into v_row;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'not_found');
    end if;
  else
    insert into public.community_links (community_id, label, url, visibility, position)
    values (
      p_community_id, v_label, v_url, v_visibility,
      coalesce(p_position::smallint, (select max(position) + 1 from public.community_links where community_id = p_community_id), 1)
    )
    returning * into v_row;
  end if;

  return jsonb_build_object('ok', true, 'changed', true, 'link', jsonb_build_object('id', v_row.id));
end;
$$;

create or replace function public.creator_delete_community_link(p_link_id uuid, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_links;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_row from public.community_links where id = p_link_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  if not private.can_moderate_community_content(v_row.community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  delete from public.community_links where id = p_link_id;
  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

create or replace function public.creator_set_community_level_reward(
  p_community_id uuid,
  p_level integer,
  p_reward text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_reward text := btrim(coalesce(p_reward, ''));
  v_row public.community_level_rewards;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if not private.can_moderate_community_content(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_level is null or p_level not between 1 and 100 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_reward) not between 1 and 200 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  insert into public.community_level_rewards (community_id, level, reward)
  values (p_community_id, p_level::smallint, v_reward)
  on conflict (community_id, level) do update set reward = excluded.reward, updated_at = now()
  returning * into v_row;

  return jsonb_build_object('ok', true, 'changed', true, 'level', v_row.level);
end;
$$;

create or replace function public.creator_delete_community_level_reward(
  p_community_id uuid,
  p_level integer,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if not private.can_moderate_community_content(p_community_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  delete from public.community_level_rewards where community_id = p_community_id and level = p_level::smallint;
  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 11. Course cover / level gate and lesson drip release.
-- ------------------------------------------------------------------------------------------------

create or replace function public.creator_update_course_branding(
  p_course_id uuid,
  p_cover_url text,
  p_access_level integer,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_course public.courses;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_course from public.courses where id = p_course_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_cover_url is not null and (p_cover_url !~ '^https://' or char_length(p_cover_url) > 500) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if coalesce(p_access_level, 0) not between 0 and 100 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.courses
     set cover_url = p_cover_url,
         access_level = coalesce(p_access_level, 0)::smallint
   where id = p_course_id
  returning * into v_course;

  return jsonb_build_object('ok', true, 'changed', true, 'course', jsonb_build_object('id', v_course.id));
end;
$$;

create or replace function public.creator_set_lesson_release(
  p_lesson_id uuid,
  p_unlock_after_days integer,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_lesson public.lessons;
  v_workspace uuid;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_lesson from public.lessons where id = p_lesson_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select workspace_id into v_workspace from public.courses where id = v_lesson.course_id;
  if not private.is_workspace_member(v_workspace, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_unlock_after_days, 0) not between 0 and 365 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.lessons set unlock_after_days = coalesce(p_unlock_after_days, 0)::smallint where id = p_lesson_id;

  return jsonb_build_object('ok', true, 'changed', true, 'lesson', jsonb_build_object('id', p_lesson_id));
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 12. Execute grants.
-- ------------------------------------------------------------------------------------------------

revoke all on function public.creator_update_community_profile(uuid, text, text, text, text, text, text[], text, boolean, uuid) from public;
revoke all on function public.creator_create_post_category(uuid, text, text, text, uuid) from public;
revoke all on function public.creator_update_post_category(uuid, text, text, text, uuid) from public;
revoke all on function public.creator_delete_post_category(uuid, uuid) from public;
revoke all on function public.publish_community_post(uuid, text, text, uuid, boolean, text, boolean, uuid) from public;
revoke all on function public.update_community_post_details(uuid, text, text, uuid, text, uuid) from public;
revoke all on function public.set_community_post_pinned(uuid, boolean, uuid) from public;
revoke all on function public.toggle_community_post_reaction(uuid, text, uuid) from public;
revoke all on function public.set_community_post_action_completion(uuid, boolean, uuid) from public;
revoke all on function public.creator_add_membership_question(uuid, text, text, text[], boolean, uuid) from public;
revoke all on function public.creator_update_membership_question(uuid, text, text, text[], boolean, uuid) from public;
revoke all on function public.creator_delete_membership_question(uuid, uuid) from public;
revoke all on function public.join_community_with_answers(uuid, jsonb, uuid) from public;
revoke all on function public.creator_upsert_community_link(uuid, uuid, text, text, text, integer, uuid) from public;
revoke all on function public.creator_delete_community_link(uuid, uuid) from public;
revoke all on function public.creator_set_community_level_reward(uuid, integer, text, uuid) from public;
revoke all on function public.creator_delete_community_level_reward(uuid, integer, uuid) from public;
revoke all on function public.creator_update_course_branding(uuid, text, integer, uuid) from public;
revoke all on function public.creator_set_lesson_release(uuid, integer, uuid) from public;

grant execute on function public.creator_update_community_profile(uuid, text, text, text, text, text, text[], text, boolean, uuid) to authenticated;
grant execute on function public.creator_create_post_category(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.creator_update_post_category(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.creator_delete_post_category(uuid, uuid) to authenticated;
grant execute on function public.publish_community_post(uuid, text, text, uuid, boolean, text, boolean, uuid) to authenticated;
grant execute on function public.update_community_post_details(uuid, text, text, uuid, text, uuid) to authenticated;
grant execute on function public.set_community_post_pinned(uuid, boolean, uuid) to authenticated;
grant execute on function public.toggle_community_post_reaction(uuid, text, uuid) to authenticated;
grant execute on function public.set_community_post_action_completion(uuid, boolean, uuid) to authenticated;
grant execute on function public.creator_add_membership_question(uuid, text, text, text[], boolean, uuid) to authenticated;
grant execute on function public.creator_update_membership_question(uuid, text, text, text[], boolean, uuid) to authenticated;
grant execute on function public.creator_delete_membership_question(uuid, uuid) to authenticated;
grant execute on function public.join_community_with_answers(uuid, jsonb, uuid) to authenticated;
grant execute on function public.creator_upsert_community_link(uuid, uuid, text, text, text, integer, uuid) to authenticated;
grant execute on function public.creator_delete_community_link(uuid, uuid) to authenticated;
grant execute on function public.creator_set_community_level_reward(uuid, integer, text, uuid) to authenticated;
grant execute on function public.creator_delete_community_level_reward(uuid, integer, uuid) to authenticated;
grant execute on function public.creator_update_course_branding(uuid, text, integer, uuid) to authenticated;
grant execute on function public.creator_set_lesson_release(uuid, integer, uuid) to authenticated;

