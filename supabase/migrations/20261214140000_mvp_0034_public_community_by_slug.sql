-- MVP 0034 - public community read by slug.
--
-- Visibility must not decide whether a community has a homepage. Anonymous discovery still lists only
-- `listed` communities, but a published community reached through a direct link (for example an
-- `unlisted` community shared in a private message, or a `private` community's invitation page) must
-- render its public landing page.
--
-- `public.get_public_community_by_slug` returns ONLY the community's public identity columns for a
-- `published` row: no members, no posts, no courses, no emails and no meeting links. It never returns
-- a draft or archived community. It is `security definer` with an empty `search_path` and is
-- executable by `anon` and `authenticated` only. Additive only.

create or replace function public.get_public_community_by_slug(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_comm public.communities;
  v_category text;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select * into v_comm
    from public.communities c
   where c.slug = p_slug
     and c.status = 'published'
   limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select cat.slug into v_category
    from public.community_categories cc
    join public.categories cat on cat.id = cc.category_id
   where cc.community_id = v_comm.id and cc.is_primary
   limit 1;

  return jsonb_build_object(
    'ok', true,
    'community', jsonb_build_object(
      'id', v_comm.id,
      'slug', v_comm.slug,
      'name', v_comm.name,
      'tagline', v_comm.tagline,
      'description', v_comm.description,
      'privacy', v_comm.privacy,
      'joinPolicy', v_comm.join_policy,
      'discoverability', v_comm.discoverability,
      'categorySlug', coalesce(v_category, 'other'),
      'accentHue', v_comm.accent_hue,
      'languages', to_jsonb(v_comm.languages),
      'publishedAt', v_comm.published_at,
      'coverUrl', v_comm.cover_url,
      'iconUrl', v_comm.icon_url,
      'logoUrl', v_comm.logo_url,
      'aboutBody', v_comm.about_body,
      'keywords', to_jsonb(v_comm.keywords),
      'rules', v_comm.rules
    )
  );
end;
$$;

revoke all on function public.get_public_community_by_slug(text) from public;
grant execute on function public.get_public_community_by_slug(text) to anon, authenticated;
