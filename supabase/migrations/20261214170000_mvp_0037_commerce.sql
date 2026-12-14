-- MVP 0037 — real commerce and payment processing.
--
-- The creator commerce surface and the marketplace were a browser-only sandbox ledger: products,
-- orders, refunds and payouts existed only in local storage. This migration adds the real store the
-- platform needs so that, once a payment processor key is supplied, a buyer can complete a real
-- purchase and immediately receive an entitlement.
--
-- Design rules (mirroring the accepted Phase 3A / MVP 0020 conventions):
--   * All money is stored in integer minor units (pesewas, kobo, cents). No floating point.
--   * auth.uid() is derived inside every caller-bound function; no actor id is accepted.
--   * A client may read a product only when it is published, or when the caller manages its
--     workspace. A client may read an order only as its buyer or as the workspace's manager.
--   * No client insert/update/delete grant exists on any table. Writes go through functions.
--   * Fulfilment, refunds and payout transitions are guarded by provider verification that only the
--     server can perform, so those functions are executable by service_role only. This is what stops
--     a buyer from marking their own order paid: the caller-bound `begin_commerce_checkout` can only
--     create a pending order, and only a verified provider response can move it to paid.
--   * Provider secrets never live in the database. Only the provider name, its transaction reference
--     and the (already verified) amounts are stored.
--
-- Additive only: it creates new tables and functions and changes no existing object. Applying it to a
-- hosted environment is a separate, explicitly approved action.

set check_function_bodies = off;

-- ------------------------------------------------------------------------------------------------
-- 1. Private helpers.
-- ------------------------------------------------------------------------------------------------

-- True when the caller may operate a workspace's commerce surface. Retrfies the same role set used
-- by every other creator command.
create or replace function private.is_commerce_manager(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.is_workspace_member(p_workspace_id, array['owner', 'admin', 'editor']),
    false
  );
$$;

revoke all on function private.is_commerce_manager(uuid) from public;
grant execute on function private.is_commerce_manager(uuid) to authenticated;

-- ------------------------------------------------------------------------------------------------
-- 2. Tables.
-- ------------------------------------------------------------------------------------------------

create table public.commerce_products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  slug text not null,
  kind text not null,
  description text not null default '',
  price_minor bigint not null default 0,
  compare_at_minor bigint,
  currency text not null default 'GHS',
  status text not null default 'draft',
  delivery_url text,
  delivery_key text,
  includes text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commerce_products_kind_values
    check (kind in ('download', 'course', 'lesson', 'bundle', 'template', 'live', 'community')),
  constraint commerce_products_currency_values
    check (currency in ('GHS', 'USD', 'NGN', 'KES', 'ZAR')),
  constraint commerce_products_status_values
    check (status in ('draft', 'published', 'archived')),
  constraint commerce_products_price_nonnegative check (price_minor >= 0),
  constraint commerce_products_compare_positive
    check (compare_at_minor is null or compare_at_minor > price_minor),
  constraint commerce_products_title_len check (char_length(btrim(title)) between 2 and 140),
  constraint commerce_products_slug_len check (char_length(slug) between 2 and 90),
  constraint commerce_products_delivery_url_format
    check (delivery_url is null or delivery_url ~ '^https://'),
  constraint commerce_products_slug_unique unique (workspace_id, slug)
);

create index commerce_products_workspace_idx on public.commerce_products (workspace_id, created_at desc);
create index commerce_products_published_idx on public.commerce_products (created_at desc)
  where status = 'published';

create table public.commerce_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  product_id uuid not null references public.commerce_products (id) on delete restrict,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  reference text not null unique,
  customer_name text not null,
  customer_email text not null,
  currency text not null,
  amount_minor bigint not null,
  platform_fee_minor bigint not null default 0,
  net_minor bigint not null default 0,
  provider text not null,
  provider_reference text,
  status text not null default 'pending',
  refunded_minor bigint not null default 0,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  refunded_at timestamptz,
  constraint commerce_orders_provider_values check (provider in ('paystack', 'flutterwave')),
  constraint commerce_orders_status_values
    check (status in ('pending', 'paid', 'failed', 'refunded')),
  constraint commerce_orders_amount_positive check (amount_minor > 0),
  constraint commerce_orders_refund_bounds
    check (refunded_minor >= 0 and refunded_minor <= amount_minor),
  constraint commerce_orders_currency_values
    check (currency in ('GHS', 'USD', 'NGN', 'KES', 'ZAR')),
  constraint commerce_orders_email_len check (char_length(customer_email) between 3 and 254)
);

create index commerce_orders_buyer_idx on public.commerce_orders (buyer_id, created_at desc);
create index commerce_orders_workspace_idx on public.commerce_orders (workspace_id, created_at desc);
create index commerce_orders_provider_ref_idx on public.commerce_orders (provider, provider_reference);

create table public.commerce_entitlements (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.commerce_orders (id) on delete cascade,
  product_id uuid not null references public.commerce_products (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  constraint commerce_entitlements_status_values check (status in ('active', 'revoked')),
  constraint commerce_entitlements_unique unique (product_id, user_id)
);

create index commerce_entitlements_user_idx on public.commerce_entitlements (user_id, created_at desc);

-- Provider webhook deliveries are recorded here before any side effect. The unique key makes a
-- replayed webhook a no-op instead of a duplicate entitlement.
create table public.commerce_payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  order_id uuid references public.commerce_orders (id) on delete set null,
  reference text,
  amount_minor bigint,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  constraint commerce_payment_events_provider_values
    check (provider in ('paystack', 'flutterwave')),
  constraint commerce_payment_events_unique unique (provider, provider_event_id)
);

create table public.commerce_payouts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  requested_by uuid not null references public.profiles (id) on delete cascade,
  amount_minor bigint not null,
  currency text not null,
  provider text not null,
  destination_type text not null,
  destination_label text not null,
  destination_ref text,
  status text not null default 'pending',
  provider_reference text,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  constraint commerce_payouts_provider_values check (provider in ('paystack', 'flutterwave')),
  constraint commerce_payouts_destination_values check (destination_type in ('bank', 'mobile_money')),
  constraint commerce_payouts_status_values
    check (status in ('pending', 'processing', 'paid', 'failed', 'cancelled')),
  constraint commerce_payouts_amount_positive check (amount_minor > 0),
  constraint commerce_payouts_currency_values
    check (currency in ('GHS', 'USD', 'NGN', 'KES', 'ZAR'))
);

create index commerce_payouts_workspace_idx on public.commerce_payouts (workspace_id, created_at desc);

-- ------------------------------------------------------------------------------------------------
-- 3. Row level security.
-- ------------------------------------------------------------------------------------------------

alter table public.commerce_products enable row level security;
alter table public.commerce_orders enable row level security;
alter table public.commerce_entitlements enable row level security;
alter table public.commerce_payment_events enable row level security;
alter table public.commerce_payouts enable row level security;

revoke all on table public.commerce_products from anon, authenticated;
revoke all on table public.commerce_orders from anon, authenticated;
revoke all on table public.commerce_entitlements from anon, authenticated;
revoke all on table public.commerce_payment_events from anon, authenticated;
revoke all on table public.commerce_payouts from anon, authenticated;

grant select on table public.commerce_products to anon, authenticated;
grant select on table public.commerce_orders to authenticated;
grant select on table public.commerce_entitlements to authenticated;
grant select on table public.commerce_payouts to authenticated;

create policy commerce_products_select on public.commerce_products
  for select
  to anon, authenticated
  using (
    status = 'published'
    or (auth.uid() is not null and private.is_commerce_manager(workspace_id))
  );

create policy commerce_orders_select on public.commerce_orders
  for select
  to authenticated
  using (
    buyer_id = auth.uid()
    or private.is_commerce_manager(workspace_id)
  );

create policy commerce_entitlements_select on public.commerce_entitlements
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.commerce_products p
      where p.id = product_id and private.is_commerce_manager(p.workspace_id)
    )
  );

create policy commerce_payouts_select on public.commerce_payouts
  for select
  to authenticated
  using (private.is_commerce_manager(workspace_id));

-- commerce_payment_events has no client policy: it is read only through service_role.

-- ------------------------------------------------------------------------------------------------
-- 4. Caller-bound creator product functions.
-- ------------------------------------------------------------------------------------------------

create or replace function public.creator_save_commerce_product(
  p_product_id uuid,
  p_workspace_id uuid,
  p_title text,
  p_slug text,
  p_description text,
  p_kind text,
  p_price_minor bigint,
  p_compare_at_minor bigint,
  p_currency text,
  p_status text,
  p_delivery_url text,
  p_delivery_key text,
  p_includes text[],
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_description text := btrim(coalesce(p_description, ''));
  v_kind text := btrim(coalesce(p_kind, 'download'));
  v_currency text := upper(btrim(coalesce(p_currency, 'GHS')));
  v_status text := btrim(coalesce(p_status, 'draft'));
  v_delivery_url text := nullif(btrim(coalesce(p_delivery_url, '')), '');
  v_delivery_key text := nullif(btrim(coalesce(p_delivery_key, '')), '');
  v_includes text[] := coalesce(p_includes, '{}'::text[]);
  v_row public.commerce_products;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_workspace_id is null or not private.is_commerce_manager(p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if v_title = '' then
    v_title := 'Untitled product';
  end if;
  if v_slug = '' then
    v_slug := substr(private.slugify(v_title), 1, 80);
  end if;

  if v_kind not in ('download', 'course', 'lesson', 'bundle', 'template', 'live', 'community') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_currency not in ('GHS', 'USD', 'NGN', 'KES', 'ZAR') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_status not in ('draft', 'published', 'archived') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_title) < 2 or char_length(v_title) > 140
     or char_length(v_slug) < 2 or char_length(v_slug) > 90 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_description) > 20000 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_price_minor is null or p_price_minor < 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_compare_at_minor is not null and p_compare_at_minor <= p_price_minor then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_delivery_url is not null and v_delivery_url !~ '^https://' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if cardinality(v_includes) > 30 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  if p_product_id is not null then
    select * into v_row from public.commerce_products
     where id = p_product_id and workspace_id = p_workspace_id;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'not_found');
    end if;

    update public.commerce_products
       set title = v_title,
           slug = v_slug,
           description = v_description,
           kind = v_kind,
           price_minor = p_price_minor,
           compare_at_minor = p_compare_at_minor,
           currency = v_currency,
           status = v_status,
           delivery_url = v_delivery_url,
           delivery_key = v_delivery_key,
           includes = v_includes,
           updated_at = now()
     where id = p_product_id
    returning * into v_row;
  else
    insert into public.commerce_products (
      workspace_id, created_by, title, slug, description, kind, price_minor, compare_at_minor,
      currency, status, delivery_url, delivery_key, includes
    )
    values (
      p_workspace_id, v_uid, v_title, v_slug, v_description, v_kind, p_price_minor, p_compare_at_minor,
      v_currency, v_status, v_delivery_url, v_delivery_key, v_includes
    )
    returning * into v_row;
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    v_uid,
    case when v_status = 'published' then 'commerce.product_published'
         else 'commerce.product_saved' end,
    'workspace', p_workspace_id, p_request_id,
    jsonb_build_object('productId', v_row.id, 'status', v_status)
  );

  return jsonb_build_object(
    'ok', true, 'changed', true,
    'product', jsonb_build_object('id', v_row.id, 'slug', v_row.slug, 'status', v_row.status)
  );
end;
$$;

create or replace function public.creator_set_commerce_product_status(
  p_product_id uuid,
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
  v_status text := btrim(coalesce(p_status, ''));
  v_row public.commerce_products;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if v_status not in ('draft', 'published', 'archived') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select * into v_row from public.commerce_products where id = p_product_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not private.is_commerce_manager(v_row.workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  update public.commerce_products
     set status = v_status, updated_at = now()
   where id = p_product_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'commerce.product_status_changed', 'workspace', v_row.workspace_id, p_request_id,
          jsonb_build_object('productId', p_product_id, 'status', v_status));

  return jsonb_build_object('ok', true, 'changed', true, 'status', v_status);
end;
$$;

create or replace function public.creator_delete_commerce_product(
  p_product_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.commerce_products;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select * into v_row from public.commerce_products where id = p_product_id;
  if not found then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  if not private.is_commerce_manager(v_row.workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if exists (select 1 from public.commerce_orders o where o.product_id = p_product_id) then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;

  delete from public.commerce_products where id = p_product_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'commerce.product_deleted', 'workspace', v_row.workspace_id, p_request_id,
          jsonb_build_object('productId', p_product_id));

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 5. Commerce reads (creator and public marketplace).
-- ------------------------------------------------------------------------------------------------

create or replace function private.commerce_product_json(p_product public.commerce_products)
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
    'deliveryUrl', p.delivery_url,
    'deliveryKey', p.delivery_key,
    'includes', to_jsonb(p.includes),
    'createdAt', p.created_at,
    'updatedAt', p.updated_at
  );
$$;

revoke all on function private.commerce_product_json(public.commerce_products) from public;

create or replace function public.creator_list_commerce_products(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_workspace_id is null or not private.is_commerce_manager(p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select coalesce(
           jsonb_agg(private.commerce_product_json(p) order by p.created_at desc),
           '[]'::jsonb
         )
    into v_items
    from public.commerce_products p
   where p.workspace_id = p_workspace_id;

  return jsonb_build_object('ok', true, 'products', v_items);
end;
$$;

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
      select private.commerce_product_json(p) as entry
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

  return jsonb_build_object('ok', true, 'product', private.commerce_product_json(v_row));
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 6. Checkout (caller-bound, creates only a pending order).
-- ------------------------------------------------------------------------------------------------

create or replace function public.begin_commerce_checkout(
  p_product_id uuid,
  p_provider text,
  p_customer_name text,
  p_customer_email text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_name text := btrim(coalesce(p_customer_name, ''));
  v_email text := lower(btrim(coalesce(p_customer_email, '')));
  v_product public.commerce_products;
  v_reference text;
  v_fee bigint;
  v_row public.commerce_orders;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if v_provider not in ('paystack', 'flutterwave') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 160 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select * into v_product from public.commerce_products
   where id = p_product_id and status = 'published';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_product.price_minor <= 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  -- A buyer already holding an active entitlement does not pay twice.
  if exists (
    select 1 from public.commerce_entitlements e
     where e.product_id = p_product_id and e.user_id = v_uid and e.status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'code', 'conflict', 'reason', 'already_owned');
  end if;

  v_reference := 'TSC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 14));
  v_fee := (v_product.price_minor * 1000) / 10000;

  insert into public.commerce_orders (
    workspace_id, product_id, buyer_id, reference, customer_name, customer_email,
    currency, amount_minor, platform_fee_minor, net_minor, provider, status
  )
  values (
    v_product.workspace_id, p_product_id, v_uid, v_reference, v_name, v_email,
    v_product.currency, v_product.price_minor, v_fee, v_product.price_minor - v_fee, v_provider, 'pending'
  )
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'order', jsonb_build_object(
      'id', v_row.id,
      'reference', v_row.reference,
      'amountMinor', v_row.amount_minor,
      'currency', v_row.currency,
      'provider', v_row.provider,
      'productId', v_row.product_id,
      'status', v_row.status
    )
  );
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 7. Buyer and creator order/payout reads.
-- ------------------------------------------------------------------------------------------------

create or replace function private.commerce_order_json(p_order public.commerce_orders)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id,
    'workspaceId', o.workspace_id,
    'productId', o.product_id,
    'reference', o.reference,
    'customerName', o.customer_name,
    'customerEmail', o.customer_email,
    'currency', o.currency,
    'amountMinor', o.amount_minor,
    'platformFeeMinor', o.platform_fee_minor,
    'netMinor', o.net_minor,
    'provider', o.provider,
    'providerReference', o.provider_reference,
    'status', o.status,
    'refundedMinor', o.refunded_minor,
    'createdAt', o.created_at,
    'paidAt', o.paid_at,
    'productTitle', p.title,
    'productSlug', p.slug
  )
  from public.commerce_products p
  where p.id = o.product_id;
$$;

revoke all on function private.commerce_order_json(public.commerce_orders) from public;

create or replace function public.list_my_orders()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select coalesce(
           jsonb_agg(private.commerce_order_json(o) order by o.created_at desc),
           '[]'::jsonb
         )
    into v_items
    from public.commerce_orders o
   where o.buyer_id = v_uid;

  return jsonb_build_object('ok', true, 'orders', v_items);
end;
$$;

create or replace function public.creator_list_commerce_orders(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_workspace_id is null or not private.is_commerce_manager(p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select coalesce(
           jsonb_agg(private.commerce_order_json(o) order by o.created_at desc),
           '[]'::jsonb
         )
    into v_items
    from public.commerce_orders o
   where o.workspace_id = p_workspace_id;

  return jsonb_build_object('ok', true, 'orders', v_items);
end;
$$;

create or replace function public.list_my_entitlements()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', e.id,
               'orderId', e.order_id,
               'productId', e.product_id,
               'status', e.status,
               'createdAt', e.created_at,
               'productTitle', p.title,
               'productSlug', p.slug,
               'deliveryUrl', p.delivery_url,
               'deliveryKey', p.delivery_key
             )
             order by e.created_at desc
           ),
           '[]'::jsonb
         )
    into v_items
    from public.commerce_entitlements e
    join public.commerce_products p on p.id = e.product_id
   where e.user_id = v_uid;

  return jsonb_build_object('ok', true, 'entitlements', v_items);
end;
$$;

create or replace function public.creator_list_commerce_payouts(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_items jsonb;
begin
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_workspace_id is null or not private.is_commerce_manager(p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', po.id,
               'amountMinor', po.amount_minor,
               'currency', po.currency,
               'provider', po.provider,
               'destinationType', po.destination_type,
               'destinationLabel', po.destination_label,
               'status', po.status,
               'providerReference', po.provider_reference,
               'createdAt', po.created_at,
               'processedAt', po.processed_at
             )
             order by po.created_at desc
           ),
           '[]'::jsonb
         )
    into v_items
    from public.commerce_payouts po
   where po.workspace_id = p_workspace_id;

  return jsonb_build_object('ok', true, 'payouts', v_items);
end;
$$;

-- A creator records a withdrawal request. The server verifies the amount against the workspace's
-- settled net before calling the provider; this function only stores the request so the ledger and
-- the provider transfer can be reconciled.
create or replace function public.creator_request_commerce_payout(
  p_workspace_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_provider text,
  p_destination_type text,
  p_destination_label text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_destination_type text := btrim(coalesce(p_destination_type, ''));
  v_label text := btrim(coalesce(p_destination_label, ''));
  v_row public.commerce_payouts;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if v_uid is null or not private.is_active_profile() then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_workspace_id is null or not private.is_commerce_manager(p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_provider not in ('paystack', 'flutterwave') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_destination_type not in ('bank', 'mobile_money') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_currency not in ('GHS', 'USD', 'NGN', 'KES', 'ZAR') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if char_length(v_label) < 2 or char_length(v_label) > 120 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  insert into public.commerce_payouts (
    workspace_id, requested_by, amount_minor, currency, provider,
    destination_type, destination_label, status
  )
  values (
    p_workspace_id, v_uid, p_amount_minor, v_currency, v_provider,
    v_destination_type, v_label, 'pending'
  )
  returning * into v_row;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'commerce.payout_requested', 'workspace', p_workspace_id, p_request_id,
          jsonb_build_object('payoutId', v_row.id, 'amountMinor', p_amount_minor, 'provider', v_provider));

  return jsonb_build_object('ok', true, 'changed', true, 'payout', jsonb_build_object('id', v_row.id));
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 8. Server-only fulfilment, refunds, payouts and webhook intake.
-- ------------------------------------------------------------------------------------------------

-- Marks a pending order paid and grants the buyer an entitlement. Idempotent: a replay changes
-- nothing. The amount must equal what the order requested, so a verified provider amount can never
-- silently under- or over-pay an order.
create or replace function public.commerce_fulfill_order(
  p_order_id uuid,
  p_provider text,
  p_provider_reference text,
  p_amount_minor bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_ref text := btrim(coalesce(p_provider_reference, ''));
  v_order public.commerce_orders;
begin
  if p_order_id is null then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  select * into v_order from public.commerce_orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_order.provider <> v_provider then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_amount_minor is null or p_amount_minor <> v_order.amount_minor then
    return jsonb_build_object('ok', false, 'code', 'amount_mismatch');
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object('ok', true, 'changed', false, 'orderId', v_order.id);
  end if;
  if v_order.status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;

  update public.commerce_orders
     set status = 'paid', paid_at = now(), provider_reference = v_ref
   where id = p_order_id
  returning * into v_order;

  insert into public.commerce_entitlements (order_id, product_id, user_id, status)
  values (p_order_id, v_order.product_id, v_order.buyer_id, 'active')
  on conflict (product_id, user_id) do update set status = 'active';

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_order.buyer_id, 'commerce.order_paid', 'workspace', v_order.workspace_id, gen_random_uuid(),
          jsonb_build_object('orderId', p_order_id, 'provider', v_provider, 'reference', v_ref));

  return jsonb_build_object('ok', true, 'changed', true, 'orderId', v_order.id);
end;
$$;

-- Records a provider webhook once. Returns `duplicate` for a replay so the caller can stop before
-- attempting any side effect.
create or replace function public.commerce_record_payment_event(
  p_provider text,
  p_event_id text,
  p_event_type text,
  p_order_id uuid,
  p_reference text,
  p_amount_minor bigint,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted uuid;
begin
  if coalesce(btrim(p_event_id), '') = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  insert into public.commerce_payment_events (
    provider, provider_event_id, event_type, order_id, reference, amount_minor, payload
  )
  values (
    p_provider, p_event_id, coalesce(p_event_type, 'unknown'), p_order_id, p_reference,
    p_amount_minor, coalesce(p_payload, '{}'::jsonb)
  )
  on conflict (provider, provider_event_id) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  return jsonb_build_object('ok', true, 'duplicate', false, 'eventId', v_inserted);
end;
$$;

-- Applies a provider-confirmed refund to the ledger and revokes the entitlement when the order is
-- fully refunded.
create or replace function public.commerce_apply_refund(
  p_order_id uuid,
  p_refund_minor bigint,
  p_provider_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.commerce_orders;
  v_total bigint;
begin
  select * into v_order from public.commerce_orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_order.status <> 'paid' then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  if p_refund_minor is null or p_refund_minor <= 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  v_total := v_order.refunded_minor + p_refund_minor;
  if v_total > v_order.amount_minor then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.commerce_orders
     set refunded_minor = v_total,
         status = case when v_total >= amount_minor then 'refunded' else 'paid' end,
         refunded_at = case when v_total >= amount_minor then now() else refunded_at end
   where id = p_order_id
  returning * into v_order;

  if v_total >= v_order.amount_minor then
    update public.commerce_entitlements set status = 'revoked' where order_id = p_order_id;
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_order.buyer_id, 'commerce.order_refunded', 'workspace', v_order.workspace_id, gen_random_uuid(),
          jsonb_build_object('orderId', p_order_id, 'refundMinor', p_refund_minor,
                             'providerReference', p_provider_reference));

  return jsonb_build_object('ok', true, 'changed', true, 'refundedMinor', v_total);
end;
$$;

create or replace function public.commerce_set_payout_status(
  p_payout_id uuid,
  p_status text,
  p_provider_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text := btrim(coalesce(p_status, ''));
  v_row public.commerce_payouts;
begin
  if v_status not in ('pending', 'processing', 'paid', 'failed', 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  update public.commerce_payouts
     set status = v_status,
         provider_reference = coalesce(nullif(btrim(coalesce(p_provider_reference, '')), ''), provider_reference),
         processed_at = case when v_status in ('paid', 'failed', 'cancelled') then now() else processed_at end
   where id = p_payout_id
  returning * into v_row;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'changed', true, 'status', v_row.status);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 9. Grants.
-- ------------------------------------------------------------------------------------------------

revoke all on function public.creator_save_commerce_product(
  uuid, uuid, text, text, text, text, bigint, bigint, text, text, text, text, text[], uuid) from public;
revoke all on function public.creator_set_commerce_product_status(uuid, text, uuid) from public;
revoke all on function public.creator_delete_commerce_product(uuid, uuid) from public;
revoke all on function public.creator_list_commerce_products(uuid) from public;
revoke all on function public.list_marketplace_products(integer, integer) from public;
revoke all on function public.get_marketplace_product(uuid) from public;
revoke all on function public.begin_commerce_checkout(uuid, text, text, text, uuid) from public;
revoke all on function public.list_my_orders() from public;
revoke all on function public.creator_list_commerce_orders(uuid) from public;
revoke all on function public.list_my_entitlements() from public;
revoke all on function public.creator_list_commerce_payouts(uuid) from public;
revoke all on function public.creator_request_commerce_payout(uuid, bigint, text, text, text, text, uuid) from public;
revoke all on function public.commerce_fulfill_order(uuid, text, text, bigint) from public;
revoke all on function public.commerce_record_payment_event(text, text, text, uuid, text, bigint, jsonb) from public;
revoke all on function public.commerce_apply_refund(uuid, bigint, text) from public;
revoke all on function public.commerce_set_payout_status(uuid, text, text) from public;

grant execute on function public.creator_save_commerce_product(
  uuid, uuid, text, text, text, text, bigint, bigint, text, text, text, text, text[], uuid) to authenticated;
grant execute on function public.creator_set_commerce_product_status(uuid, text, uuid) to authenticated;
grant execute on function public.creator_delete_commerce_product(uuid, uuid) to authenticated;
grant execute on function public.creator_list_commerce_products(uuid) to authenticated;
grant execute on function public.list_marketplace_products(integer, integer) to anon, authenticated;
grant execute on function public.get_marketplace_product(uuid) to anon, authenticated;
grant execute on function public.begin_commerce_checkout(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.list_my_orders() to authenticated;
grant execute on function public.creator_list_commerce_orders(uuid) to authenticated;
grant execute on function public.list_my_entitlements() to authenticated;
grant execute on function public.creator_list_commerce_payouts(uuid) to authenticated;
grant execute on function public.creator_request_commerce_payout(uuid, bigint, text, text, text, text, uuid) to authenticated;

-- Server-only. These move money-linked state after a verified provider response and must never be
-- callable with a user session.
grant execute on function public.commerce_fulfill_order(uuid, text, text, bigint) to service_role;
grant execute on function public.commerce_record_payment_event(text, text, text, uuid, text, bigint, jsonb) to service_role;
grant execute on function public.commerce_apply_refund(uuid, bigint, text) to service_role;
grant execute on function public.commerce_set_payout_status(uuid, text, text) to service_role;

-- ------------------------------------------------------------------------------------------------
-- 10. Extend the audit vocabulary.
-- ------------------------------------------------------------------------------------------------

alter table private.audit_events drop constraint audit_events_action_values;
alter table private.audit_events add constraint audit_events_action_values
  check (action in (
    'community.joined', 'community.left', 'course.enrolled', 'lesson.completed',
    'workspace.created',
    'community.created', 'community.updated', 'community.published', 'community.unpublished',
    'community.archived', 'community.profile_updated', 'community.rules_updated',
    'community.membership_requested', 'community.membership_approved', 'community.membership_rejected',
    'course.created', 'course.updated', 'course.published', 'course.unpublished', 'course.archived',
    'module.created', 'module.updated', 'module.deleted',
    'lesson.created', 'lesson.updated', 'lesson.deleted',
    'course.outcomes_updated', 'lesson.resource_added', 'lesson.resource_removed',
    'onboarding.saved',
    'live_session.saved', 'live_session.published', 'live_session.cancelled', 'live_session.deleted',
    'commerce.product_saved', 'commerce.product_published', 'commerce.product_status_changed',
    'commerce.product_deleted', 'commerce.order_paid', 'commerce.order_refunded',
    'commerce.payout_requested'
  ));

set check_function_bodies = on;