-- MVP 0022 — community member directory for the owning creator.
--
-- The member workspace already lets a creator manage a community and its courses, but a creator
-- could not see who has joined: the only read policy on `community_memberships` is "select your own
-- row". This adds a single caller-bound, manager-scoped read so the creator workspace can show a real
-- member directory instead of a placeholder.
--
-- Contract:
--  * auth.uid() is derived inside the function; no actor id is accepted.
--  * the caller must have an active profile and manage the community's workspace
--    (owner/admin/editor), so a member can never enumerate a community they do not own.
--  * the result is a bounded, display-only projection: no email, no refresh data, no auth fields.
--  * read-only: no audit event, no mutation, no new client grant on the table itself.
--
-- This migration is additive. It changes no existing table, policy, grant or accepted command.

create or replace function public.creator_list_community_members(p_community_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_workspace_id uuid;
  v_members jsonb;
  v_count integer;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  if p_community_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select c.workspace_id
    into v_workspace_id
    from public.communities c
   where c.id = p_community_id;

  if v_workspace_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if not private.is_workspace_member(v_workspace_id, array['owner', 'admin', 'editor']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', m.user_id,
          'displayName', p.display_name,
          'handle', p.handle,
          'headline', p.headline,
          'role', m.role,
          'status', m.status,
          'joinedAt', m.joined_at
        )
        order by m.joined_at desc nulls last, p.display_name asc
      ),
      '[]'::jsonb
    ),
    count(*)::integer
    into v_members, v_count
    from public.community_memberships m
    join public.profiles p on p.id = m.user_id
   where m.community_id = p_community_id
     and m.status <> 'left';

  return jsonb_build_object('ok', true, 'count', v_count, 'members', v_members);
end;
$$;

revoke all on function public.creator_list_community_members(uuid) from public;
grant execute on function public.creator_list_community_members(uuid) to authenticated;
