-- MVP 0040 — commerce delivery privacy (security fix).
--
-- A paid product's delivery location is the thing a buyer pays for, so it must not be readable
-- before payment. mvp_0037 granted table-wide SELECT on public.commerce_products to anon and
-- authenticated, and the "published" row policy exposed every published row. Row Level Security is
-- row-level only, so an anonymous PostgREST caller could read `delivery_url` and `delivery_key` for
-- any published product and take the paid asset for free. The two public marketplace functions
-- returned the same two fields for the same reason.
--
-- After this migration:
--   * client roles may read only the non-secret offer columns of a product, never delivery_url or
--     delivery_key; creators still manage those fields through the SECURITY DEFINER creator
--     functions, which act as their owner and are unaffected by the column grants;
--   * the public marketplace functions project through private.commerce_product_public_json, which
--     pins deliveryUrl/deliveryKey to null;
--   * a buyer reads their own paid delivery location only through public.list_my_entitlements,
--     which is bound to the paying caller and an existing entitlement.
--
-- Additive only in effect: it changes grants and replaces two function bodies, but creates no new
-- table and deletes no data. Applying it to a hosted environment is a separate, explicitly approved
-- action.

set check_function_bodies = off;

-- ------------------------------------------------------------------------------------------------
-- 1. Withhold the paid-content columns from client roles.
-- ------------------------------------------------------------------------------------------------

revoke select on table public.commerce_products from anon, authenticated;
grant select (
  id,
  workspace_id,
  title,
  slug,
  kind,
  description,
  price_minor,
  compare_at_minor,
  currency,
  status,
  includes,
  created_at,
  updated_at
) on table public.commerce_products to anon, authenticated;

-- ------------------------------------------------------------------------------------------------
-- 2. Public projection: identity and offer only, never the paid delivery.
-- ------------------------------------------------------------------------------------------------

create or replace function private.commerce_product_public_json(p_product public.commerce_products)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'workspaceId', p.workspace_id,
    'title', p.title,
    'slug', p.slug,
    'kind', p.kind,
    'description', p.description,
    'priceMinor', p.price_minor,
    'compareAtMinor', p.compare_at_minor,
    'currency', p.currency,
    'status', p.status,
    'deliveryUrl', null,
    'deliveryKey', null,
    'includes', to_jsonb(p.includes),
    'createdAt', p.created_at,
    'updatedAt', p.updated_at
  );
$$;

revoke all on function private.commerce_product_public_json(public.commerce_products) from public;

-- ------------------------------------------------------------------------------------------------
-- 3. Re-issue the public marketplace reads against the public projection.
-- ------------------------------------------------------------------------------------------------

create or replace function public.list_marketplace_products(
  p_limit integer default 24,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 24), 60));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_items jsonb;
begin
  select coalesce(
           jsonb_agg(entry order by (entry ->> 'createdAt') desc),
           '[]'::jsonb
         )
    into v_items
    from (
      select private.commerce_product_public_json(p) as entry
        from public.commerce_products p
       where p.status = 'published'
       order by p.created_at desc
       limit v_limit offset v_offset
    ) sub;

  return jsonb_build_object('ok', true, 'products', v_items);
end;
$$;

create or replace function public.get_marketplace_product(p_product_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row public.commerce_products;
begin
  if p_product_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select * into v_row from public.commerce_products
   where id = p_product_id and status = 'published';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'product', private.commerce_product_public_json(v_row));
end;
$$;

revoke all on function public.list_marketplace_products(integer, integer) from public;
revoke all on function public.get_marketplace_product(uuid) from public;
grant execute on function public.list_marketplace_products(integer, integer) to anon, authenticated;
grant execute on function public.get_marketplace_product(uuid) to anon, authenticated;
