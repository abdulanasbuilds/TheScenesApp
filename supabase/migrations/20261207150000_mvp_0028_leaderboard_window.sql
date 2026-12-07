-- MVP 0028 — Leaderboard windows.
--
-- The base leaderboard sums every ledger row ever written, so a "this week" view would have nothing
-- to read. This function filters member_points_ledger by created_at, so week, month and all-time
-- standings all come from the same stored awards. An unknown window is rejected rather than silently
-- falling back to all-time.
--
-- Caller identity is derived inside the function; no actor id is accepted. Reads require an active
-- profile and the same community visibility rule as the rest of the community surface. Additive
-- only: it adds one function and changes no existing object behaviour.

create or replace function public.community_leaderboard_window(
  p_community_id uuid,
  p_window text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
  v_window text := coalesce(p_window, 'all');
  v_since timestamptz;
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

  if v_window not in ('week', 'month', 'all') then
    return jsonb_build_object('ok', false, 'code', 'invalid_window');
  end if;

  v_since := case v_window
    when 'week' then now() - interval '7 days'
    when 'month' then now() - interval '30 days'
    else null
  end;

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
              on l.community_id = m.community_id
             and l.user_id = m.user_id
             and (v_since is null or l.created_at >= v_since)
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
   where community_id = p_community_id
     and user_id = v_uid
     and (v_since is null or created_at >= v_since);

  select count(*)::int + 1
    into v_rank
    from (
      select coalesce(sum(l.points), 0)::int as points
        from public.community_memberships m
        left join public.member_points_ledger l
          on l.community_id = m.community_id
         and l.user_id = m.user_id
         and (v_since is null or l.created_at >= v_since)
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

  return jsonb_build_object('ok', true, 'window', v_window, 'entries', v_entries, 'me', v_me);
end;
$fn$;

revoke all on function public.community_leaderboard_window(uuid, text) from public;
grant execute on function public.community_leaderboard_window(uuid, text) to authenticated;
