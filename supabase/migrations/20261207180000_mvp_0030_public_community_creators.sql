-- Return only the creator's public profile fields for communities the caller can already view.
-- Public visitors may resolve listed communities; signed-in members and workspace managers may
-- also resolve an unlisted community they are authorized to see.
create or replace function public.get_public_community_creators(p_community_ids uuid[])
returns table (
  community_id uuid,
  handle text,
  display_name text,
  headline text,
  location text,
  avatar_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    p.handle,
    p.display_name,
    p.headline,
    p.location,
    p.avatar_url
  from public.communities as c
  join public.workspaces as w on w.id = c.workspace_id
  join public.profiles as p on p.id = w.created_by
  where c.id = any(coalesce(p_community_ids, array[]::uuid[]))
    and c.status = 'published'
    and p.status = 'active'
    and (
      c.discoverability = 'listed'
      or (
        auth.uid() is not null
        and (
          private.is_community_member(c.id, array['member', 'moderator', 'manager'])
          or private.is_workspace_member(c.workspace_id, array['owner', 'admin', 'editor'])
        )
      )
    );
$$;

revoke all on function public.get_public_community_creators(uuid[]) from public;
grant execute on function public.get_public_community_creators(uuid[]) to anon, authenticated;
