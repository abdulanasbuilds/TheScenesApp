-- MVP 0021 — persisted onboarding.
--
-- Onboarding progress is account state, not browser state. It is stored owner-scoped and reached only
-- through two caller-bound functions, so the client never needs a table grant. Fixture/local mode keeps
-- its browser-local store; connected mode writes here.

create table public.user_onboarding (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role text not null default 'learner',
  focus_areas text[] not null default '{}',
  avatar_hue smallint not null default 246,
  first_course_id uuid references public.courses (id) on delete set null,
  current_step smallint not null default 1,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_onboarding_role_values check (role in ('learner', 'creator')),
  constraint user_onboarding_avatar_hue_range check (avatar_hue between 0 and 359),
  constraint user_onboarding_step_range check (current_step between 1 and 10),
  constraint user_onboarding_focus_count check (cardinality(focus_areas) <= 20)
);

create trigger user_onboarding_touch_updated_at
  before update on public.user_onboarding
  for each row execute function private.touch_updated_at();

alter table public.user_onboarding enable row level security;

-- No client role receives any table privilege; the command functions below are the only path.
revoke all on table public.user_onboarding from anon, authenticated, service_role;

create or replace function public.get_my_onboarding()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.user_onboarding;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_row from public.user_onboarding where user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', true, 'onboarding', null);
  end if;

  return jsonb_build_object(
    'ok', true,
    'onboarding', jsonb_build_object(
      'role', v_row.role,
      'focusAreas', to_jsonb(v_row.focus_areas),
      'avatarHue', v_row.avatar_hue,
      'firstCourseId', v_row.first_course_id,
      'currentStep', v_row.current_step,
      'completedAt', v_row.completed_at
    )
  );
end;
$$;

create or replace function public.save_my_onboarding(
  p_role text,
  p_focus_areas text[],
  p_avatar_hue integer,
  p_first_course_id uuid,
  p_current_step integer,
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
  v_row public.user_onboarding;
  v_item text;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_role not in ('learner', 'creator') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_avatar_hue is null or p_avatar_hue < 0 or p_avatar_hue > 359 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_current_step is null or p_current_step < 1 or p_current_step > 10 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if coalesce(cardinality(p_focus_areas), 0) > 20 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_focus_areas is not null then
    foreach v_item in array p_focus_areas loop
      -- A null or blank element must be rejected: char_length(null) is null and would slip past a
      -- bare range check, and whitespace-only tags would store unusable interests.
      if v_item is null
         or char_length(btrim(v_item)) < 1
         or char_length(v_item) > 40 then
        return jsonb_build_object('ok', false, 'code', 'invalid');
      end if;
    end loop;
  end if;

  insert into public.user_onboarding (
    user_id, role, focus_areas, avatar_hue, first_course_id, current_step, completed_at
  )
  values (
    v_uid, p_role, coalesce(p_focus_areas, array[]::text[]), p_avatar_hue,
    p_first_course_id, p_current_step,
    case when p_completed then now() else null end
  )
  on conflict (user_id) do update
    set role = excluded.role,
        focus_areas = excluded.focus_areas,
        avatar_hue = excluded.avatar_hue,
        first_course_id = excluded.first_course_id,
        current_step = excluded.current_step,
        completed_at = case
          when p_completed then coalesce(public.user_onboarding.completed_at, now())
          else public.user_onboarding.completed_at
        end
  returning * into v_row;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'onboarding.saved', 'profile', v_uid, p_request_id, jsonb_build_object('completed', p_completed));

  return jsonb_build_object(
    'ok', true,
    'onboarding', jsonb_build_object(
      'role', v_row.role,
      'focusAreas', to_jsonb(v_row.focus_areas),
      'avatarHue', v_row.avatar_hue,
      'firstCourseId', v_row.first_course_id,
      'currentStep', v_row.current_step,
      'completedAt', v_row.completed_at
    )
  );
end;
$$;

revoke all on function public.get_my_onboarding() from public;
revoke all on function public.save_my_onboarding(text, text[], integer, uuid, integer, boolean, uuid) from public;

grant execute on function public.get_my_onboarding() to authenticated;
grant execute on function public.save_my_onboarding(text, text[], integer, uuid, integer, boolean, uuid) to authenticated;