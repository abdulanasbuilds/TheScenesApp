-- MVP 0020 — real creator publishing.
--
-- Adds the caller-bound command functions the constrained MVP needs so a creator can create and
-- publish a community, a course, modules, lessons and outcomes without any client-side write grant.
-- Everything follows the Phase 3A conventions: auth.uid() is derived inside the function, the caller
-- must own the target workspace, timestamps are database-set, and the JSON result is bounded.
--
-- These functions are additive. They do not change the accepted learner commands or the existing
-- read policies; they only add manager-scoped read access to protected lesson bodies/resources so a
-- creator can edit their own drafts.

-- ------------------------------------------------------------------------------------------------
-- 1. Real product taxonomy (not demo content).
--
-- The launch categories are product configuration, not fictional customer data. They are inserted
-- idempotently so a fresh production database has usable discovery and onboarding interests without
-- any seeded user, community or course. Existing rows are never overwritten.
-- ------------------------------------------------------------------------------------------------
insert into public.categories (slug, name, blurb, accent_hue, sort_order, status)
values
  ('ai-automation', 'AI', 'Agents, evals and practical automation.', 250, 10, 'active'),
  ('web-product', 'Web & Mobile', 'Build and ship software products.', 196, 20, 'active'),
  ('design', 'Design', 'Product, brand and interface craft.', 320, 30, 'active'),
  ('business-freelancing', 'Freelancing', 'Clients, pricing and independent income.', 28, 40, 'active'),
  ('content-media', 'Content Creation', 'Video, writing and audio.', 168, 50, 'active')
on conflict (slug) do nothing;

-- ------------------------------------------------------------------------------------------------
-- 2. Shared slug helper.
-- ------------------------------------------------------------------------------------------------
create or replace function private.creator_slugify(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', '-', 'g'));
$$;

revoke all on function private.creator_slugify(text) from public;

-- Bounded validator for a lesson body. The CASE expression guarantees the array-length call is only
-- reached for an array, so a scalar or object body cannot raise a raw "cannot get array length"
-- error from an authenticated RPC call. A null body means "leave unchanged"/"no body yet"; an empty
-- array is a valid, explicit "no paragraphs" value.
create or replace function private.is_valid_lesson_body(p_body jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_body is null then true
    when jsonb_typeof(p_body) <> 'array' then false
    else jsonb_array_length(p_body) <= 100
  end;
$$;

revoke all on function private.is_valid_lesson_body(jsonb) from public;

-- ------------------------------------------------------------------------------------------------
-- 3. Manager read access to protected lesson content.
--
-- The existing content policies expose previews to everyone and full bodies to enrolled members. A
-- workspace owner/editor also needs to read what they authored in order to edit it.
-- ------------------------------------------------------------------------------------------------
create policy lesson_contents_select_manager on public.lesson_contents
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.lessons l
      join public.courses c on c.id = l.course_id
      where l.id = lesson_contents.lesson_id
        and private.is_workspace_member(c.workspace_id, array['owner', 'admin', 'editor'])
    )
  );

create policy lesson_resources_select_manager on public.lesson_resources
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.lessons l
      join public.courses c on c.id = l.course_id
      where l.id = lesson_resources.lesson_id
        and private.is_workspace_member(c.workspace_id, array['owner', 'admin', 'editor'])
    )
  );

-- ------------------------------------------------------------------------------------------------
-- 3b. Column grants the creator studio reads directly.
--
-- The base table grants expose every column an anonymous/public reader needs but deliberately omit
-- `status`, because only a manager may see a draft or archived row. The studio must read the status
-- of its own rows, so the column is granted to authenticated callers; the existing RLS policies still
-- limit which rows they can see.
-- ------------------------------------------------------------------------------------------------
grant select (status) on public.communities to anon, authenticated;
grant select (status) on public.courses to anon, authenticated;

-- ------------------------------------------------------------------------------------------------
-- 4. Extend the private audit vocabulary for creator transitions.
-- ------------------------------------------------------------------------------------------------
alter table private.audit_events drop constraint audit_events_action_values;
alter table private.audit_events add constraint audit_events_action_values
  check (action in (
    'community.joined', 'community.left', 'course.enrolled', 'lesson.completed',
    'workspace.created',
    'community.created', 'community.updated', 'community.published', 'community.unpublished',
    'community.archived',
    'course.created', 'course.updated', 'course.published', 'course.unpublished', 'course.archived',
    'module.created', 'module.updated', 'module.deleted',
    'lesson.created', 'lesson.updated', 'lesson.deleted',
    'course.outcomes_updated', 'lesson.resource_added', 'lesson.resource_removed',
    'onboarding.saved'
  ));

alter table private.audit_events drop constraint audit_events_target_type_values;
alter table private.audit_events add constraint audit_events_target_type_values
  check (target_type in (
    'community', 'course', 'lesson',
    'workspace', 'module', 'resource', 'profile'
  ));

-- ------------------------------------------------------------------------------------------------
-- 5. Creator workspace.
-- ------------------------------------------------------------------------------------------------
create or replace function public.creator_ensure_workspace(
  p_name text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.workspaces;
  v_base text;
  v_slug text;
  v_attempt integer := 0;
  v_ws public.workspaces;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_name is null or char_length(btrim(p_name)) < 2 or char_length(btrim(p_name)) > 100 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select w.* into v_existing
  from public.workspaces w
  join public.workspace_memberships m on m.workspace_id = w.id
  where m.user_id = v_uid
    and m.role = 'owner'
    and m.status = 'active'
    and w.kind = 'creator'
  order by w.created_at
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true, 'changed', false,
      'workspace', jsonb_build_object('id', v_existing.id, 'name', v_existing.name, 'slug', v_existing.slug)
    );
  end if;

  v_base := private.creator_slugify(p_name);
  if char_length(v_base) < 3 then
    v_base := 'creator-' || substr(gen_random_uuid()::text, 1, 8);
  end if;
  v_base := left(v_base, 50);
  v_slug := v_base;
  loop
    exit when not exists (select 1 from public.workspaces where slug = v_slug);
    v_attempt := v_attempt + 1;
    if v_attempt > 50 then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    v_slug := left(v_base, 45) || '-' || v_attempt::text;
  end loop;

  -- The slug-check loop above is advisory: a concurrent caller can insert the same slug between that
  -- check and this insert. Retry on the unique violation so a double-submit cannot surface a raw
  -- constraint error to the caller.
  loop
    begin
      insert into public.workspaces (kind, name, slug, status, created_by)
      values ('creator', btrim(p_name), v_slug, 'active', v_uid)
      returning * into v_ws;
      exit;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      if v_attempt > 50 then
        return jsonb_build_object('ok', false, 'code', 'conflict');
      end if;
      v_slug := left(v_base, 45) || '-' || v_attempt::text;
    end;
  end loop;

  insert into public.workspace_memberships (workspace_id, user_id, role, status)
  values (v_ws.id, v_uid, 'owner', 'active');

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'workspace.created', 'workspace', v_ws.id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'workspace', jsonb_build_object('id', v_ws.id, 'name', v_ws.name, 'slug', v_ws.slug)
  );
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 6. Communities.
-- ------------------------------------------------------------------------------------------------
create or replace function public.creator_create_community(
  p_workspace_id uuid,
  p_name text,
  p_tagline text,
  p_description text,
  p_privacy text,
  p_join_policy text,
  p_accent_hue integer,
  p_languages text[],
  p_category_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_base text;
  v_slug text;
  v_attempt integer := 0;
  v_comm public.communities;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if not exists (
    select 1 from public.workspaces w
    where w.id = p_workspace_id and w.kind = 'creator' and w.status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.is_workspace_member(p_workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_privacy not in ('public', 'private') or p_join_policy not in ('open', 'invite') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_privacy = 'private' and p_join_policy <> 'invite' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_languages is null or cardinality(p_languages) not between 1 and 8 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  v_base := private.creator_slugify(p_name);
  if char_length(v_base) < 3 then
    v_base := 'community-' || substr(gen_random_uuid()::text, 1, 8);
  end if;
  v_base := left(v_base, 70);
  v_slug := v_base;
  loop
    exit when not exists (select 1 from public.communities where slug = v_slug);
    v_attempt := v_attempt + 1;
    if v_attempt > 50 then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    v_slug := left(v_base, 65) || '-' || v_attempt::text;
  end loop;

  insert into public.communities (
    workspace_id, slug, name, tagline, description, privacy, join_policy,
    discoverability, status, accent_hue, languages, published_at
  )
  values (
    p_workspace_id, v_slug, btrim(p_name), btrim(p_tagline), btrim(p_description),
    p_privacy, p_join_policy, 'listed', 'draft',
    coalesce(p_accent_hue, 246), coalesce(p_languages, array['en']), null
  )
  returning * into v_comm;

  if p_category_id is not null then
    insert into public.community_categories (community_id, category_id, is_primary)
    values (v_comm.id, p_category_id, true)
    on conflict do nothing;
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'community.created', 'community', v_comm.id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'community', jsonb_build_object('id', v_comm.id, 'slug', v_comm.slug, 'name', v_comm.name, 'status', v_comm.status)
  );
end;
$$;

create or replace function public.creator_update_community(
  p_community_id uuid,
  p_tagline text,
  p_description text,
  p_privacy text,
  p_join_policy text,
  p_accent_hue integer,
  p_languages text[],
  p_category_id uuid,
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
  if p_privacy not in ('public', 'private') or p_join_policy not in ('open', 'invite') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_privacy = 'private' and p_join_policy <> 'invite' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_languages is null or cardinality(p_languages) not between 1 and 8 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.communities
  set tagline = btrim(p_tagline),
      description = btrim(p_description),
      privacy = p_privacy,
      join_policy = p_join_policy,
      accent_hue = coalesce(p_accent_hue, accent_hue),
      languages = coalesce(p_languages, languages)
  where id = p_community_id
  returning * into v_comm;

  -- Replace the primary category. A null category clears the selection instead of being ignored.
  delete from public.community_categories where community_id = p_community_id;
  if p_category_id is not null then
    insert into public.community_categories (community_id, category_id, is_primary)
    values (p_community_id, p_category_id, true)
    on conflict do nothing;
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'community.updated', 'community', p_community_id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'community', jsonb_build_object('id', v_comm.id, 'slug', v_comm.slug, 'status', v_comm.status)
  );
end;
$$;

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

-- ------------------------------------------------------------------------------------------------
-- 7. Courses.
-- ------------------------------------------------------------------------------------------------
create or replace function public.creator_create_course(
  p_community_id uuid,
  p_title text,
  p_subtitle text,
  p_description text,
  p_level text,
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
  v_category_id uuid;
  v_base text;
  v_slug text;
  v_attempt integer := 0;
  v_course public.courses;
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
  if p_level not in ('beginner', 'intermediate', 'advanced') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select category_id into v_category_id
  from public.community_categories
  where community_id = p_community_id and is_primary
  limit 1;

  v_base := private.creator_slugify(p_title);
  if char_length(v_base) < 3 then
    v_base := 'course-' || substr(gen_random_uuid()::text, 1, 8);
  end if;
  v_base := left(v_base, 80);
  v_slug := v_base;
  loop
    exit when not exists (
      select 1 from public.courses
      where workspace_id = v_comm.workspace_id and slug = v_slug
    );
    v_attempt := v_attempt + 1;
    if v_attempt > 50 then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    v_slug := left(v_base, 75) || '-' || v_attempt::text;
  end loop;

  insert into public.courses (
    workspace_id, community_id, category_id, instructor_id, slug, title, subtitle,
    description, level, access, status, published_at
  )
  values (
    v_comm.workspace_id, p_community_id, v_category_id, v_uid, v_slug, btrim(p_title),
    btrim(p_subtitle), btrim(p_description), p_level, 'included', 'draft', null
  )
  returning * into v_course;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'course.created', 'course', v_course.id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'course', jsonb_build_object('id', v_course.id, 'slug', v_course.slug, 'status', v_course.status)
  );
end;
$$;

create or replace function public.creator_update_course(
  p_course_id uuid,
  p_title text,
  p_subtitle text,
  p_description text,
  p_level text,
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
  if p_level not in ('beginner', 'intermediate', 'advanced') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.courses
  set title = btrim(p_title),
      subtitle = btrim(p_subtitle),
      description = btrim(p_description),
      level = p_level
  where id = p_course_id
  returning * into v_course;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'course.updated', 'course', p_course_id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'course', jsonb_build_object('id', v_course.id, 'slug', v_course.slug, 'status', v_course.status)
  );
end;
$$;

create or replace function public.creator_set_course_status(
  p_course_id uuid,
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
  v_course public.courses;
  v_action text;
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
  select * into v_course from public.courses where id = p_course_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_status = 'published' and not exists (
    select 1 from public.lessons where course_id = p_course_id
  ) then
    return jsonb_build_object('ok', false, 'code', 'empty');
  end if;

  update public.courses
  set status = p_status,
      published_at = case when p_status = 'published' then coalesce(published_at, now()) else null end
  where id = p_course_id
  returning * into v_course;

  v_action := case p_status
    when 'published' then 'course.published'
    when 'archived' then 'course.archived'
    else 'course.unpublished'
  end;
  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, v_action, 'course', p_course_id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'course', jsonb_build_object('id', v_course.id, 'slug', v_course.slug, 'status', v_course.status)
  );
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 8. Modules.
-- ------------------------------------------------------------------------------------------------
create or replace function public.creator_create_module(
  p_course_id uuid,
  p_title text,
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
  v_position smallint;
  v_module public.course_modules;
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

  select coalesce(max(position), 0) + 1 into v_position
  from public.course_modules where course_id = p_course_id;

  insert into public.course_modules (course_id, title, position)
  values (p_course_id, btrim(p_title), v_position)
  returning * into v_module;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'module.created', 'module', v_module.id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'module', jsonb_build_object('id', v_module.id, 'position', v_module.position)
  );
end;
$$;

create or replace function public.creator_update_module(
  p_module_id uuid,
  p_title text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_module public.course_modules;
  v_course public.courses;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_module from public.course_modules where id = p_module_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into v_course from public.courses where id = v_module.course_id;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  update public.course_modules set title = btrim(p_title) where id = p_module_id
  returning * into v_module;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'module.updated', 'module', p_module_id, p_request_id, jsonb_build_object());

  return jsonb_build_object('ok', true, 'changed', true, 'module', jsonb_build_object('id', v_module.id));
end;
$$;

create or replace function public.creator_delete_module(
  p_module_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_module public.course_modules;
  v_course public.courses;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_module from public.course_modules where id = p_module_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  select * into v_course from public.courses where id = v_module.course_id;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  -- Deleting a module cascades to its lessons and their contents/resources. Learner completions are
  -- protected by ON DELETE RESTRICT, so refuse with a bounded code when any lesson has completions
  -- rather than surfacing a raw constraint violation to the creator.
  if exists (
    select 1
    from public.lesson_completions lc
    join public.lessons l on l.id = lc.lesson_id
    where l.module_id = p_module_id
  ) then
    return jsonb_build_object('ok', false, 'code', 'in_use');
  end if;

  delete from public.course_modules where id = p_module_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'module.deleted', 'module', p_module_id, p_request_id, jsonb_build_object());

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 9. Lessons and lesson content.
-- ------------------------------------------------------------------------------------------------
create or replace function public.creator_create_lesson(
  p_module_id uuid,
  p_title text,
  p_summary text,
  p_kind text,
  p_duration_minutes integer,
  p_is_preview boolean,
  p_body jsonb,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_module public.course_modules;
  v_course public.courses;
  v_base text;
  v_slug text;
  v_attempt integer := 0;
  v_position smallint;
  v_lesson public.lessons;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_module from public.course_modules where id = p_module_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into v_course from public.courses where id = v_module.course_id;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_kind not in ('video', 'reading', 'exercise') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_duration_minutes is null or p_duration_minutes < 1 or p_duration_minutes > 600 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  -- A malformed body is rejected before the lesson is created; an empty array means "no body yet".
  if not private.is_valid_lesson_body(p_body) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  v_base := private.creator_slugify(p_title);
  if char_length(v_base) < 3 then
    v_base := 'lesson-' || substr(gen_random_uuid()::text, 1, 8);
  end if;
  v_base := left(v_base, 80);
  v_slug := v_base;
  loop
    exit when not exists (
      select 1 from public.lessons
      where course_id = v_module.course_id and slug = v_slug
    );
    v_attempt := v_attempt + 1;
    if v_attempt > 50 then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    v_slug := left(v_base, 75) || '-' || v_attempt::text;
  end loop;

  select coalesce(max(position), 0) + 1 into v_position
  from public.lessons where module_id = p_module_id;

  insert into public.lessons (
    course_id, module_id, slug, title, summary, kind, duration_minutes, is_preview, position
  )
  values (
    v_module.course_id, p_module_id, v_slug, btrim(p_title), btrim(p_summary), p_kind,
    p_duration_minutes, coalesce(p_is_preview, false), v_position
  )
  returning * into v_lesson;

  if p_body is not null and jsonb_array_length(p_body) > 0 then
    insert into public.lesson_contents (lesson_id, body_version, body)
    values (v_lesson.id, 1, p_body);
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'lesson.created', 'lesson', v_lesson.id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'lesson', jsonb_build_object('id', v_lesson.id, 'slug', v_lesson.slug, 'position', v_lesson.position)
  );
end;
$$;

create or replace function public.creator_update_lesson(
  p_lesson_id uuid,
  p_title text,
  p_summary text,
  p_kind text,
  p_duration_minutes integer,
  p_is_preview boolean,
  p_body jsonb,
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
  v_course public.courses;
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
  select * into v_course from public.courses where id = v_lesson.course_id;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_kind not in ('video', 'reading', 'exercise') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_duration_minutes is null or p_duration_minutes < 1 or p_duration_minutes > 600 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  -- Reject a malformed body before any write, so a rejected request never persists a partial update.
  if not private.is_valid_lesson_body(p_body) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.lessons
  set title = btrim(p_title),
      summary = btrim(p_summary),
      kind = p_kind,
      duration_minutes = p_duration_minutes,
      is_preview = coalesce(p_is_preview, is_preview)
  where id = p_lesson_id
  returning * into v_lesson;

  if p_body is not null then
    if jsonb_array_length(p_body) = 0 then
      -- Clearing every paragraph removes the stored content instead of silently keeping the old body.
      delete from public.lesson_contents where lesson_id = p_lesson_id;
    else
      insert into public.lesson_contents (lesson_id, body_version, body)
      values (p_lesson_id, 1, p_body)
      on conflict (lesson_id) do update
        set body = excluded.body, body_version = 1;
    end if;
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'lesson.updated', 'lesson', p_lesson_id, p_request_id, jsonb_build_object());

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'lesson', jsonb_build_object('id', v_lesson.id, 'slug', v_lesson.slug)
  );
end;
$$;

create or replace function public.creator_delete_lesson(
  p_lesson_id uuid,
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
  v_course public.courses;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_lesson from public.lessons where id = p_lesson_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  select * into v_course from public.courses where id = v_lesson.course_id;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  -- Deleting a lesson cascades to lesson_resources and lesson_contents, but lesson_completions are
  -- deliberately protected by an ON DELETE RESTRICT foreign key. Refuse with a bounded code instead
  -- of letting a raw constraint violation reach the caller and wiping a learner's history.
  if exists (select 1 from public.lesson_completions where lesson_id = p_lesson_id) then
    return jsonb_build_object('ok', false, 'code', 'in_use');
  end if;

  delete from public.lessons where id = p_lesson_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'lesson.deleted', 'lesson', p_lesson_id, p_request_id, jsonb_build_object());

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 10. Course outcomes and lesson resources.
-- ------------------------------------------------------------------------------------------------
create or replace function public.creator_set_course_outcomes(
  p_course_id uuid,
  p_outcomes text[],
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
  v_count integer := coalesce(cardinality(p_outcomes), 0);
  v_item text;
  v_position integer := 0;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if v_count > 12 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  select * into v_course from public.courses where id = p_course_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  -- Validate every item before mutating so a rejected payload never leaves a partial replacement.
  if p_outcomes is not null then
    foreach v_item in array p_outcomes loop
      if char_length(btrim(v_item)) < 1 or char_length(btrim(v_item)) > 240 then
        return jsonb_build_object('ok', false, 'code', 'invalid');
      end if;
    end loop;
  end if;

  delete from public.course_outcomes where course_id = p_course_id;
  if p_outcomes is not null then
    foreach v_item in array p_outcomes loop
      v_position := v_position + 1;
      insert into public.course_outcomes (course_id, position, body)
      values (p_course_id, v_position::smallint, btrim(v_item));
    end loop;
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'course.outcomes_updated', 'course', p_course_id, p_request_id, jsonb_build_object());

  return jsonb_build_object('ok', true, 'changed', true, 'count', v_count);
end;
$$;

create or replace function public.creator_add_lesson_resource(
  p_lesson_id uuid,
  p_label text,
  p_kind text,
  p_url text,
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
  v_course public.courses;
  v_position smallint;
  v_resource public.lesson_resources;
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
  select * into v_course from public.courses where id = v_lesson.course_id;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_kind not in ('link', 'pdf', 'sheet', 'repo') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select coalesce(max(position), 0) + 1 into v_position
  from public.lesson_resources where lesson_id = p_lesson_id;

  insert into public.lesson_resources (lesson_id, label, kind, url, position)
  values (p_lesson_id, btrim(p_label), p_kind, btrim(p_url), v_position)
  returning * into v_resource;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'lesson.resource_added', 'resource', v_resource.id, p_request_id, jsonb_build_object());

  return jsonb_build_object('ok', true, 'changed', true, 'resource', jsonb_build_object('id', v_resource.id));
end;
$$;

create or replace function public.creator_delete_lesson_resource(
  p_resource_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_resource public.lesson_resources;
  v_lesson public.lessons;
  v_course public.courses;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  select * into v_resource from public.lesson_resources where id = p_resource_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  select * into v_lesson from public.lessons where id = v_resource.lesson_id;
  select * into v_course from public.courses where id = v_lesson.course_id;
  if not private.is_workspace_member(v_course.workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  delete from public.lesson_resources where id = p_resource_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'lesson.resource_removed', 'resource', p_resource_id, p_request_id, jsonb_build_object());

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 11. Privileges: only authenticated callers may execute.
-- ------------------------------------------------------------------------------------------------
revoke all on function public.creator_ensure_workspace(text, uuid) from public;
revoke all on function public.creator_create_community(uuid, text, text, text, text, text, integer, text[], uuid, uuid) from public;
revoke all on function public.creator_update_community(uuid, text, text, text, text, integer, text[], uuid, uuid) from public;
revoke all on function public.creator_set_community_status(uuid, text, uuid) from public;
revoke all on function public.creator_create_course(uuid, text, text, text, text, uuid) from public;
revoke all on function public.creator_update_course(uuid, text, text, text, text, uuid) from public;
revoke all on function public.creator_set_course_status(uuid, text, uuid) from public;
revoke all on function public.creator_create_module(uuid, text, uuid) from public;
revoke all on function public.creator_update_module(uuid, text, uuid) from public;
revoke all on function public.creator_delete_module(uuid, uuid) from public;
revoke all on function public.creator_create_lesson(uuid, text, text, text, integer, boolean, jsonb, uuid) from public;
revoke all on function public.creator_update_lesson(uuid, text, text, text, integer, boolean, jsonb, uuid) from public;
revoke all on function public.creator_delete_lesson(uuid, uuid) from public;
revoke all on function public.creator_set_course_outcomes(uuid, text[], uuid) from public;
revoke all on function public.creator_add_lesson_resource(uuid, text, text, text, uuid) from public;
revoke all on function public.creator_delete_lesson_resource(uuid, uuid) from public;

grant execute on function public.creator_ensure_workspace(text, uuid) to authenticated;
grant execute on function public.creator_create_community(uuid, text, text, text, text, text, integer, text[], uuid, uuid) to authenticated;
grant execute on function public.creator_update_community(uuid, text, text, text, text, integer, text[], uuid, uuid) to authenticated;
grant execute on function public.creator_set_community_status(uuid, text, uuid) to authenticated;
grant execute on function public.creator_create_course(uuid, text, text, text, text, uuid) to authenticated;
grant execute on function public.creator_update_course(uuid, text, text, text, text, uuid) to authenticated;
grant execute on function public.creator_set_course_status(uuid, text, uuid) to authenticated;
grant execute on function public.creator_create_module(uuid, text, uuid) to authenticated;
grant execute on function public.creator_update_module(uuid, text, uuid) to authenticated;
grant execute on function public.creator_delete_module(uuid, uuid) to authenticated;
grant execute on function public.creator_create_lesson(uuid, text, text, text, integer, boolean, jsonb, uuid) to authenticated;
grant execute on function public.creator_update_lesson(uuid, text, text, text, integer, boolean, jsonb, uuid) to authenticated;
grant execute on function public.creator_delete_lesson(uuid, uuid) to authenticated;
grant execute on function public.creator_set_course_outcomes(uuid, text[], uuid) to authenticated;
grant execute on function public.creator_add_lesson_resource(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.creator_delete_lesson_resource(uuid, uuid) to authenticated;