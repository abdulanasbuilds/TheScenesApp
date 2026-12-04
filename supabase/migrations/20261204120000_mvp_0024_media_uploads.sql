-- MVP 0024 — media uploads (R2-backed profile and post images).
--
-- The application now uploads images to Cloudflare R2 and stores only the resulting public URL in the
-- database. This migration adds the columns that hold those URLs and one caller-bound command that
-- lets a post author attach an image. It is additive: two new columns on `profiles`, one new column
-- on `community_posts`, one new function, and no change to any existing policy or grant except the
-- column-level grants that expose the two new profile columns.
--
-- Applying it to a hosted environment is a separate, explicitly approved action. Until it is applied,
-- the upload server functions fail closed with a clear error and no partial write is left behind.

-- ------------------------------------------------------------------------------------------------
-- 1. Profile avatar and cover image URLs.
-- ------------------------------------------------------------------------------------------------

alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists cover_url text;

-- Column grants are additive. Reads stay limited to active profiles through the existing policy.
grant select (avatar_url, cover_url) on public.profiles to anon, authenticated;
grant update (avatar_url, cover_url) on public.profiles to authenticated;

-- ------------------------------------------------------------------------------------------------
-- 2. Community post image attachment.
-- ------------------------------------------------------------------------------------------------

alter table public.community_posts
  add column if not exists image_url text;

-- Reads already use a table-level SELECT grant, so the new column is covered automatically. Writes
-- still have no client grant: the author sets an image through the command below.

-- ------------------------------------------------------------------------------------------------
-- 3. Author-only command to attach an image to a post.
-- ------------------------------------------------------------------------------------------------

create or replace function public.set_community_post_image(
  p_post_id uuid,
  p_image_url text,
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
  v_url text := nullif(btrim(coalesce(p_image_url, '')), '');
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

  if v_url is not null and char_length(v_url) > 500 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.community_posts
     set image_url = v_url,
         updated_at = now()
   where id = p_post_id
  returning * into v_existing;

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

revoke all on function public.set_community_post_image(uuid, text, uuid) from public;
grant execute on function public.set_community_post_image(uuid, text, uuid) to authenticated;

-- ------------------------------------------------------------------------------------------------
-- 4. Read-only post authorization check for the upload path.
-- ------------------------------------------------------------------------------------------------
--
-- Image bytes are stored before the post row exists, so the upload service must confirm the caller
-- may post in the target community first. This thin wrapper exposes the existing private helper to
-- authenticated callers without granting any new write capability.

create or replace function public.can_post_in_community(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and private.is_active_profile()
     and private.can_post_in_community(p_community_id);
$$;

revoke all on function public.can_post_in_community(uuid) from public;
grant execute on function public.can_post_in_community(uuid) to authenticated;