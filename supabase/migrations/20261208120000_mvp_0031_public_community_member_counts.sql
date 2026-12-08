-- Return only the active-member count per community the caller can already view.
--
-- Membership rows are private: `community_memberships` grants nothing to `anon`, and its only SELECT
-- policy exposes a signed-in user's own rows. Public discovery still needs an honest member count, so
-- this SECURITY DEFINER projection returns a number per community and never who joined. A public
-- visitor may count listed communities; signed-in members and workspace managers may also count an
-- unlisted community they are authorized to see.
create or replace function public.get_public_community_member_counts(p_community_ids uuid[])
returns table (
  community_id uuid,
  active_member_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.community_id,
    count(*)::integer as active_member_count
  from public.community_memberships as m
  join public.communities as c on c.id = m.community_id
  where m.community_id = any(coalesce(p_community_ids, array[]::uuid[]))
    and m.status = 'active'
    and c.status = 'published'
    and (
      c.discoverability = 'listed'
      or (
        auth.uid() is not null
        and (
          private.is_community_member(c.id, array['member', 'moderator', 'manager'])
          or private.is_workspace_member(c.workspace_id, array['owner', 'admin', 'editor'])
        )
      )
    )
  group by m.community_id;
$$;

revoke all on function public.get_public_community_member_counts(uuid[]) from public;
grant execute on function public.get_public_community_member_counts(uuid[]) to anon, authenticated;
