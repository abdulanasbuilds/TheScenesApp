-- MVP 0025 — gamification: a points ledger, community levels and reads for roster/leaderboard.
--
-- Phase 2 shipped a fixture leaderboard with no persistence. This migration makes participation
-- real: an append-only points ledger awarded on genuine actions (joining, completing a lesson,
-- posting, commenting and — added in 0026 — RSVPing to an event), a per-community level ladder, and
-- two caller-bound reads that the member directory and leaderboard render.
--
-- Conventions follow Phase 3A / MVP 0023:
--   * The ledger is append-only and de-duplicated on (user, action, source) so an action can never
--     award twice.
--   * Points are awarded by AFTER INSERT triggers on the real action tables. The triggers swallow
--     their own errors: gamification is a non-critical side effect and must never fail the primary
--     write (a post, comment, membership or lesson completion).
--   * Reads derive auth.uid() internally, require an active profile and are bounded.
--   * No client insert/update/delete grant exists; only the reads are granted.
--
-- This migration is additive: it creates new tables, functions and triggers and changes no existing
-- object.
-- Applying it to a hosted environment is a separate, explicitly approved action.

-- ------------------------------------------------------------------------------------------------
-- 1. Tables.
-- ------------------------------------------------------------------------------------------------

create table public.member_points_ledger (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  points integer not null,
  source_type text not null,
  source_id uuid not null,
  created_at timestamptz not null default now(),
  constraint member_points_ledger_action_len check (char_length(action) between 1 and 60),
  constraint member_points_ledger_points_range check (points between -1000 and 1000),
  constraint member_points_ledger_source_type_len check (char_length(source_type) between 1 and 40)
);

-- One award per (user, action, source): re-joining, re-completing or re-posting cannot double-count.
create unique index member_points_ledger_source_key
  on public.member_points_ledger (user_id, action, source_id);
create index member_points_ledger_community_user_idx
  on public.member_points_ledger (community_id, user_id);
create index member_points_ledger_community_idx
  on public.member_points_ledger (community_id, created_at desc);

create table public.community_levels (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  level integer not null,
  name text not null,
  min_points integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_levels_level_range check (level between 1 and 100),
  constraint community_levels_name_len check (char_length(btrim(name)) between 1 and 40),
  constraint community_levels_min_points_nonneg check (min_points >= 0)
);

create unique index community_levels_community_level_key
  on public.community_levels (community_id, level);

alter table public.member_points_ledger enable row level security;
alter table public.community_levels enable row level security;

revoke all on table public.member_points_ledger from anon, authenticated;
revoke all on table public.community_levels from anon, authenticated;

grant select on table public.member_points_ledger to authenticated;
grant select on table public.community_levels to authenticated;

-- A member sees only their own ledger rows; the roster/leaderboard reads aggregate on their behalf.
create policy member_points_ledger_select_own on public.member_points_ledger
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy community_levels_select on public.community_levels
  for select
  to authenticated
  using (private.can_read_community(community_id));

-- ------------------------------------------------------------------------------------------------
-- 2. Award helper + level resolver.
-- ------------------------------------------------------------------------------------------------

create or replace function private.award_points(
  p_community_id uuid,
  p_user_id uuid,
  p_action text,
  p_points integer,
  p_source_type text,
  p_source_id uuid
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.member_points_ledger
    (community_id, user_id, action, points, source_type, source_id)
  values
    (p_community_id, p_user_id, p_action, p_points, p_source_type, p_source_id)
  on conflict (user_id, action, source_id) do nothing;
$$;

revoke all on function private.award_points(uuid, uuid, text, integer, text, uuid) from public;

/**
 * Resolve a member's level for a community. A community may configure its own `community_levels`
 * ladder; when none exists, a documented default ladder is used. Returns the reached tier and the
 * points needed for the next tier (null at the top).
 */
create or replace function private.resolve_level(p_community_id uuid, p_points integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_level integer;
  v_name text;
  v_min integer;
  v_next integer;
begin
  select level, name, min_points
    into v_level, v_name, v_min
    from public.community_levels
   where community_id = p_community_id
     and min_points <= p_points
   order by min_points desc, level desc
   limit 1;

  if found then
    select min(min_points) into v_next
      from public.community_levels
     where community_id = p_community_id
       and min_points > p_points;
    return jsonb_build_object('level', v_level, 'name', v_name, 'minPoints', v_min, 'nextMinPoints', v_next);
  end if;

  if exists (select 1 from public.community_levels where community_id = p_community_id) then
    select level, name, min_points
      into v_level, v_name, v_min
      from public.community_levels
     where community_id = p_community_id
     order by min_points asc, level asc
     limit 1;
    return jsonb_build_object('level', v_level, 'name', v_name, 'minPoints', v_min, 'nextMinPoints', null);
  end if;

  select t.level, t.name, t.min_points,
         (
           select min(t2.min_points)
             from (values
               (1, 'Newcomer', 0),
               (2, 'Starter', 50),
               (3, 'Contributor', 150),
               (4, 'Builder', 350),
               (5, 'Operator', 700),
               (6, 'Leader', 1200),
               (7, 'Mentor', 2000),
               (8, 'Legend', 3200)
             ) as t2(level, name, min_points)
            where t2.min_points > p_points
         )
    into v_level, v_name, v_min, v_next
    from (values
      (1, 'Newcomer', 0),
      (2, 'Starter', 50),
      (3, 'Contributor', 150),
      (4, 'Builder', 350),
      (5, 'Operator', 700),
      (6, 'Leader', 1200),
      (7, 'Mentor', 2000),
      (8, 'Legend', 3200)
    ) as t(level, name, min_points)
   where t.min_points <= p_points
   order by t.min_points desc
   limit 1;

  if v_level is null then
    v_level := 1;
    v_name := 'Newcomer';
    v_min := 0;
    v_next := 50;
  end if;

  return jsonb_build_object('level', v_level, 'name', v_name, 'minPoints', v_min, 'nextMinPoints', v_next);
end;
$$;

revoke all on function private.resolve_level(uuid, integer) from public;

-- ------------------------------------------------------------------------------------------------
-- 3. Award triggers on the real action tables (never block the primary write).
-- ------------------------------------------------------------------------------------------------

create or replace function private.award_membership_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    if new.status = 'active' then
      perform private.award_points(
        new.community_id, new.user_id, 'community.joined', 10, 'community', new.community_id);
    end if;
  exception when others then
    null; -- gamification must never fail a membership write
  end;
  return null;
end;
$$;

create or replace function private.award_lesson_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_community_id uuid;
  v_user_id uuid;
begin
  begin
    select c.community_id into v_community_id from public.courses c where c.id = new.course_id;
    select e.user_id into v_user_id from public.course_enrollments e where e.id = new.enrollment_id;
    if v_community_id is not null and v_user_id is not null then
      perform private.award_points(
        v_community_id, v_user_id, 'lesson.completed', 25, 'lesson', new.lesson_id);
    end if;
  exception when others then
    null; -- gamification must never fail a lesson completion
  end;
  return null;
end;
$$;

create or replace function private.award_post_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform private.award_points(
      new.community_id, new.author_id, 'post.created', 20, 'post', new.id);
  exception when others then
    null; -- gamification must never fail a post write
  end;
  return null;
end;
$$;

create or replace function private.award_comment_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_community_id uuid;
begin
  begin
    select p.community_id into v_community_id from public.community_posts p where p.id = new.post_id;
    if v_community_id is not null then
      perform private.award_points(
        v_community_id, new.author_id, 'comment.created', 5, 'comment', new.id);
    end if;
  exception when others then
    null; -- gamification must never fail a comment write
  end;
  return null;
end;
$$;

revoke all on function private.award_membership_points() from public;
revoke all on function private.award_lesson_points() from public;
revoke all on function private.award_post_points() from public;
revoke all on function private.award_comment_points() from public;

create trigger community_memberships_award_points
  after insert on public.community_memberships
  for each row execute function private.award_membership_points();

create trigger lesson_completions_award_points
  after insert on public.lesson_completions
  for each row execute function private.award_lesson_points();

create trigger community_posts_award_points
  after insert on public.community_posts
  for each row execute function private.award_post_points();

create trigger community_post_comments_award_points
  after insert on public.community_post_comments
  for each row execute function private.award_comment_points();

-- ------------------------------------------------------------------------------------------------
-- 4. Reads: member roster and leaderboard.
-- ------------------------------------------------------------------------------------------------

/**
 * Bounded member roster with points and resolved level for a community the caller may read. Powers
 * the member directory; the leaderboard below is the ranked view of the same projection.
 */
create or replace function public.community_roster(p_community_id uuid, p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_members jsonb;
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
        jsonb_build_object(
          'id', t.user_id,
          'displayName', t.display_name,
          'handle', t.handle,
          'headline', t.headline,
          'role', t.role,
          'points', t.points,
          'level', (x.lv ->> 'level')::int,
          'levelName', x.lv ->> 'name'
        )
        order by t.points desc, t.display_name asc
      ),
      '[]'::jsonb
    ),
    count(*)::integer
    into v_members, v_returned
    from (
      select
        m.user_id,
        p.display_name,
        p.handle,
        p.headline,
        m.role,
        coalesce(sum(l.points), 0)::int as points
        from public.community_memberships m
        join public.profiles p on p.id = m.user_id
        left join public.member_points_ledger l
          on l.community_id = m.community_id and l.user_id = m.user_id
       where m.community_id = p_community_id
         and m.status = 'active'
       group by m.user_id, p.display_name, p.handle, p.headline, m.role
       order by points desc, p.display_name asc
       limit greatest(1, least(coalesce(p_limit, 100), 200))
    ) t
    cross join lateral (select private.resolve_level(p_community_id, t.points) as lv) x;

  return jsonb_build_object('ok', true, 'returned', v_returned, 'members', v_members);
end;
$$;

/**
 * Leaderboard: the top 50 members by points plus the caller's own standing.
 */
create or replace function public.community_leaderboard(p_community_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_entries jsonb;
  v_me jsonb;
  v_points integer;
  v_rank integer;
  v_level jsonb;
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

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'userId', r.user_id,
               'displayName', r.display_name,
               'handle', r.handle,
               'points', r.points,
               'rank', r.rank,
               'level', (x.lv ->> 'level')::int,
               'levelName', x.lv ->> 'name'
             )
             order by r.rank
           ),
           '[]'::jsonb
         )
    into v_entries
    from (
      select s.*, row_number() over (order by s.points desc, s.display_name asc) as rank
        from (
          select
            m.user_id,
            p.display_name,
            p.handle,
            coalesce(sum(l.points), 0)::int as points
            from public.community_memberships m
            join public.profiles p on p.id = m.user_id
            left join public.member_points_ledger l
              on l.community_id = m.community_id and l.user_id = m.user_id
           where m.community_id = p_community_id
             and m.status = 'active'
           group by m.user_id, p.display_name, p.handle
        ) s
    ) r
    cross join lateral (select private.resolve_level(p_community_id, r.points) as lv) x
   where r.rank <= 50;

  select coalesce(sum(points), 0)::int
    into v_points
    from public.member_points_ledger
   where community_id = p_community_id and user_id = v_uid;

  select count(*)::int + 1
    into v_rank
    from (
      select coalesce(sum(l.points), 0)::int as points
        from public.community_memberships m
        left join public.member_points_ledger l
          on l.community_id = m.community_id and l.user_id = m.user_id
       where m.community_id = p_community_id
         and m.status = 'active'
       group by m.user_id
    ) s
   where s.points > v_points;

  v_level := private.resolve_level(p_community_id, v_points);

  v_me := jsonb_build_object(
    'userId', v_uid,
    'points', v_points,
    'rank', v_rank,
    'level', (v_level ->> 'level')::int,
    'levelName', v_level ->> 'name',
    'nextMinPoints', (v_level ->> 'nextMinPoints')::int
  );

  return jsonb_build_object('ok', true, 'entries', v_entries, 'me', v_me);
end;
$$;

revoke all on function public.community_roster(uuid, integer) from public;
revoke all on function public.community_leaderboard(uuid) from public;

grant execute on function public.community_roster(uuid, integer) to authenticated;
grant execute on function public.community_leaderboard(uuid) to authenticated;
