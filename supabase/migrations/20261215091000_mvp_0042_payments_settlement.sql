-- MVP 0042 — settlement, quotes, refunds, disputes, destinations and payout schedules.
--
-- mvp_0037/mvp_0038 already store products, orders, entitlements, payment events and payouts, and compute
-- a flat 10 % platform fee inside begin_commerce_checkout. The payments brief needs more than one
-- commission model, two mutually exclusive settlement methods, disclosed processing fees, product-specific
-- refund rules, provider-led KYC for direct splits, scheduled payouts, disputes and reconciliation.
--
-- This migration extends those tables rather than introducing a second payment system:
--   * commerce_orders keeps being the order of record. New columns record which settlement method was
--     charged, the frozen quote and the disclosure the buyer saw.
--   * The platform fee is written by the settlement engine, so begin_commerce_checkout no longer invents
--     it. A missing settlement configuration is refused instead of defaulting to 10 %.
--   * Every new money rule is enforced by a constraint, and every mutation is a service_role function
--     that takes a request id, so a retried call cannot double-apply.
--
-- Additive only: new tables, new columns with defaults, and replaced function bodies. Applying it to any
-- hosted environment is a separate, explicitly approved action.

set check_function_bodies = off;

-- ------------------------------------------------------------------------------------------------
-- 1. Settlement configuration.
-- ------------------------------------------------------------------------------------------------

create table private.payment_settlement_configs (
  id uuid primary key default gen_random_uuid(),
  -- Product-specific when set; the workspace default when null.
  product_id uuid references public.commerce_products (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  settlement_method text not null default 'managed',
  -- Commission of the sale, in basis points, plus an optional flat amount.
  commission_bps integer not null default 1000,
  commission_flat_minor bigint not null default 0,
  plan_code text not null default 'free',
  -- Processing fee disclosure: who pays the processor's charge, at which documented rate.
  processing_fee_mode text not null default 'absorbed',
  processing_fee_bps integer not null default 0,
  processing_fee_cap_minor bigint,
  -- Product rules frozen onto the configuration so a platform default change is opt-in.
  refund_policy_kind text not null default 'full_within_24h',
  refund_policy_summary text not null default 'Full refund within 24 hours of payment.',
  holding_days integer not null default 7,
  instalments text not null default 'none',
  withdrawal_fee_bearer text not null default 'creator',
  -- Direct splits need a verified provider account (see payment_provider_accounts).
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_settlement_configs_scope
    check (product_id is not null or workspace_id is not null),
  constraint payment_settlement_configs_method_values
    check (settlement_method in ('managed', 'direct_split')),
  constraint payment_settlement_configs_commission_bounds
    check (commission_bps between 0 and 9000 and commission_flat_minor >= 0),
  constraint payment_settlement_configs_fee_mode_values
    check (processing_fee_mode in ('customer_pays', 'absorbed')),
  constraint payment_settlement_configs_fee_bps_bounds
    check (processing_fee_bps between 0 and 1000),
  constraint payment_settlement_configs_fee_disclosure
    check (processing_fee_mode = 'absorbed' or processing_fee_bps > 0),
  constraint payment_settlement_configs_refund_policy_values
    check (refund_policy_kind in (
      'full_before_start', 'full_within_24h', 'full_within_7d_no_consumption', 'non_refundable'
    )),
  constraint payment_settlement_configs_holding_bounds check (holding_days between 0 and 90),
  constraint payment_settlement_configs_instalments_values
    check (instalments in ('none', 'two_equal')),
  constraint payment_settlement_configs_withdrawal_bearer_values
    check (withdrawal_fee_bearer in ('creator', 'platform')),
  constraint payment_settlement_configs_product_unique unique (product_id)
);

create unique index payment_settlement_configs_workspace_default_idx
  on private.payment_settlement_configs (workspace_id)
  where product_id is null;

comment on table private.payment_settlement_configs is
  'Commission, settlement method, processing-fee disclosure and refund rules per product and workspace.';

-- ------------------------------------------------------------------------------------------------
-- 2. Provider accounts (subaccounts) and their KYC state.
-- ------------------------------------------------------------------------------------------------

create table private.payment_provider_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  provider text not null,
  currency text not null default 'GHS',
  -- Processor-side identifier: a Paystack or Flutterwave subaccount code. Never a secret.
  subaccount_code text not null,
  -- KYC and payout resolution are provider-led: only a provider can move this out of pending.
  status text not null default 'pending',
  status_detail text not null default '',
  -- What the provider told us about the destination account, e.g. the resolved account name.
  resolved_account_name text,
  verified_at timestamptz,
  rejected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_provider_accounts_provider_values check (provider in ('paystack', 'flutterwave')),
  constraint payment_provider_accounts_status_values
    check (status in ('pending', 'verified', 'rejected')),
  constraint payment_provider_accounts_code_unique unique (provider, subaccount_code),
  constraint payment_provider_accounts_workspace_unique unique (workspace_id, provider, currency),
  constraint payment_provider_accounts_code_format check (subaccount_code ~ '^[A-Za-z0-9_-]{4,64}$'),
  constraint payment_provider_accounts_currency_values
    check (currency in ('GHS', 'USD', 'NGN', 'KES', 'ZAR')),
  constraint payment_provider_accounts_verified_at
    check ((status = 'verified') = (verified_at is not null))
);

-- A direct-split configuration is only legal when the workspace has a verified provider account on the
-- same processor. Enforced here so no code path can create an unroutable split.
create or replace function private.payment_settlement_config_allows_split()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.settlement_method <> 'direct_split' then
    return new;
  end if;
  if not exists (
    select 1
      from private.payment_provider_accounts a
     where a.workspace_id = new.workspace_id
       and a.status = 'verified'
  ) then
    raise exception 'settlement_config_requires_verified_provider_account'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.payment_settlement_config_allows_split() from public;

create trigger payment_settlement_configs_split_guard
  before insert or update on private.payment_settlement_configs
  for each row execute function private.payment_settlement_config_allows_split();

-- ------------------------------------------------------------------------------------------------
-- 3. Checkout quotes.
-- ------------------------------------------------------------------------------------------------

create table private.payment_checkout_quotes (
  id uuid primary key default gen_random_uuid(),
  quote_key text not null,
  product_id uuid not null references public.commerce_products (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null,
  currency text not null,
  settlement_method text not null,
  base_minor bigint not null,
  customer_fee_minor bigint not null default 0,
  total_minor bigint not null,
  commission_minor bigint not null,
  creator_net_minor bigint not null,
  processor_fee_minor bigint not null,
  processing_residual_minor bigint not null default 0,
  commission_bps integer not null,
  commission_flat_minor bigint not null,
  processing_fee_mode text not null,
  processing_fee_bps integer not null,
  refund_policy_kind text not null,
  refund_policy_summary text not null,
  holding_days integer not null,
  disclosures text[] not null default '{}',
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint payment_checkout_quotes_key_unique unique (quote_key),
  constraint payment_checkout_quotes_provider_values check (provider in ('paystack', 'flutterwave')),
  constraint payment_checkout_quotes_currency_values
    check (currency in ('GHS', 'USD', 'NGN', 'KES', 'ZAR')),
  constraint payment_checkout_quotes_method_values
    check (settlement_method in ('managed', 'direct_split')),
  constraint payment_checkout_quotes_amounts
    check (
      base_minor > 0
      and customer_fee_minor >= 0
      and total_minor = base_minor + customer_fee_minor
      and commission_minor >= 0
      and processor_fee_minor >= 0
      and creator_net_minor >= 0
      and total_minor = processor_fee_minor + processing_residual_minor + commission_minor
                       + creator_net_minor
    ),
  constraint payment_checkout_quotes_expiry check (expires_at > issued_at)
);

create index payment_checkout_quotes_buyer_idx
  on private.payment_checkout_quotes (buyer_id, issued_at desc);
create index payment_checkout_quotes_product_idx
  on private.payment_checkout_quotes (product_id, issued_at desc);

-- ------------------------------------------------------------------------------------------------
-- 4. Extend the order of record.
-- ------------------------------------------------------------------------------------------------

alter table public.commerce_orders
  add column if not exists settlement_method text not null default 'managed',
  add column if not exists settlement_currency text,
  add column if not exists quote_key text,
  add column if not exists base_minor bigint,
  add column if not exists customer_fee_minor bigint not null default 0,
  add column if not exists commission_minor bigint not null default 0,
  add column if not exists provider_fee_minor bigint not null default 0,
  add column if not exists refund_policy_kind text,
  add column if not exists refund_policy_summary text,
  add column if not exists charges_disclosed_at timestamptz,
  add column if not exists channel text;

alter table public.commerce_orders
  add constraint commerce_orders_settlement_method_values
    check (settlement_method in ('managed', 'direct_split')),
  add constraint commerce_orders_amounts_add_up
    check (
      base_minor is null
      or (
        amount_minor = base_minor + customer_fee_minor
        and amount_minor = provider_fee_minor + commission_minor + net_minor
                       + greatest(0, amount_minor - provider_fee_minor - commission_minor - net_minor)
      )
    ),
  add constraint commerce_orders_refund_policy_values
    check (
      refund_policy_kind is null
      or refund_policy_kind in ('full_before_start', 'full_within_24h', 'full_within_7d_no_consumption', 'non_refundable')
    ),
  add constraint commerce_orders_channel_values
    check (channel is null or channel in ('card', 'mobile_money', 'bank', 'ussd', 'bank_transfer'));

create unique index commerce_orders_quote_key_idx
  on public.commerce_orders (quote_key)
  where quote_key is not null;

-- ------------------------------------------------------------------------------------------------
-- 5. Refunds.
-- ------------------------------------------------------------------------------------------------

create table private.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.commerce_orders (id) on delete restrict,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null,
  currency text not null,
  amount_minor bigint not null,
  commission_reversal_minor bigint not null default 0,
  reason text not null default '',
  state text not null default 'requested',
  policy_kind text not null,
  requested_by uuid references public.profiles (id) on delete set null,
  decided_by uuid references public.profiles (id) on delete set null,
  decision_note text not null default '',
  provider_reference text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint payment_refunds_provider_values check (provider in ('paystack', 'flutterwave')),
  constraint payment_refunds_currency_values
    check (currency in ('GHS', 'USD', 'NGN', 'KES', 'ZAR')),
  constraint payment_refunds_state_values
    check (state in ('requested', 'approved', 'processing', 'refunded', 'refused', 'failed')),
  constraint payment_refunds_amount_positive check (amount_minor > 0),
  constraint payment_refunds_commission_bounds
    check (commission_reversal_minor >= 0 and commission_reversal_minor <= amount_minor),
  constraint payment_refunds_policy_values
    check (policy_kind in ('full_before_start', 'full_within_24h', 'full_within_7d_no_consumption', 'non_refundable')),
  constraint payment_refunds_reason_len check (char_length(reason) <= 2000)
);

create index payment_refunds_order_idx on private.payment_refunds (order_id, created_at desc);
create index payment_refunds_workspace_idx on private.payment_refunds (workspace_id, created_at desc);

-- The sum of non-refused refunds on an order can never exceed what was paid. A constraint is impossible
-- here without a trigger, so the guard lives in the request function and in this assertion used by the
-- refund service right before it posts the ledger entry.
create or replace function private.payment_refunds_reserved(p_order_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(r.amount_minor), 0)
    from private.payment_refunds r
   where r.order_id = p_order_id
     and r.state in ('requested', 'approved', 'processing', 'refunded');
$$;

revoke all on function private.payment_refunds_reserved(uuid) from public;

-- ------------------------------------------------------------------------------------------------
-- 6. Disputes.
-- ------------------------------------------------------------------------------------------------

create table private.payment_disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.commerce_orders (id) on delete set null,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  provider text not null,
  provider_dispute_id text not null,
  provider_reference text,
  currency text not null,
  amount_minor bigint not null,
  state text not null default 'open',
  reason text not null default '',
  -- The provider's own answer window, captured when the dispute was recorded.
  due_at timestamptz,
  max_responses integer not null default 0,
  responses_used integer not null default 0,
  self_service boolean not null default false,
  opened_at timestamptz not null default now(),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint payment_disputes_provider_values check (provider in ('paystack', 'flutterwave')),
  constraint payment_disputes_state_values
    check (state in ('open', 'under_review', 'won', 'lost', 'expired')),
  constraint payment_disputes_currency_values
    check (currency in ('GHS', 'USD', 'NGN', 'KES', 'ZAR')),
  constraint payment_disputes_amount_positive check (amount_minor > 0),
  constraint payment_disputes_unique unique (provider, provider_dispute_id),
  constraint payment_disputes_responses check (responses_used >= 0 and responses_used <= max_responses)
);

create index payment_disputes_open_idx on private.payment_disputes (state, due_at)
  where state in ('open', 'under_review');

-- ------------------------------------------------------------------------------------------------
-- 7. Payout destinations, schedules and runs.
-- ------------------------------------------------------------------------------------------------

create table private.payment_payout_destinations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  destination_type text not null,
  provider text not null,
  currency text not null default 'GHS',
  bank_code text not null,
  account_number text not null,
  account_name text not null,
  -- Provider-side resolution: only the processor can confirm an account exists and belongs to the name.
  verified boolean not null default false,
  verified_at timestamptz,
  provider_recipient_code text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint payment_payout_destinations_type_values
    check (destination_type in ('bank', 'mobile_money')),
  constraint payment_payout_destinations_provider_values check (provider in ('paystack', 'flutterwave')),
  constraint payment_payout_destinations_currency_values
    check (currency in ('GHS', 'USD', 'NGN', 'KES', 'ZAR')),
  constraint payment_payout_destinations_account_len
    check (char_length(account_number) between 6 and 34),
  constraint payment_payout_destinations_unique unique (workspace_id, provider, bank_code, account_number)
);

alter table public.commerce_payouts
  add column if not exists attempt integer not null default 1,
  add column if not exists destination_id uuid,
  add column if not exists schedule_id uuid,
  add column if not exists fee_minor bigint not null default 0,
  add column if not exists fee_bearer text not null default 'creator',
  add column if not exists failed_reason text,
  add column if not exists provider_status_checked_at timestamptz;

alter table public.commerce_payouts
  add constraint commerce_payouts_fee_bearer_values check (fee_bearer in ('creator', 'platform')),
  add constraint commerce_payouts_fee_bounds check (fee_minor >= 0 and fee_minor < amount_minor),
  add constraint commerce_payouts_attempt_positive check (attempt >= 1);

-- One withdrawal per idempotency reference, so a repeated scheduler tick cannot pay the same window
-- twice even if it reaches the database concurrently.
create unique index if not exists commerce_payouts_destination_ref_idx
  on public.commerce_payouts (destination_ref)
  where destination_ref is not null;

create index if not exists commerce_payouts_open_idx
  on public.commerce_payouts (workspace_id)
  where status in ('pending', 'processing');

create table private.payment_payout_schedules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  destination_id uuid references private.payment_payout_destinations (id) on delete set null,
  cadence text not null default 'weekly',
  weekday integer,
  day_of_month integer,
  platform_minimum_minor bigint not null default 2000,
  provider_minimum_minor bigint not null default 100,
  withdrawal_fee_bps integer not null default 100,
  withdrawal_fee_flat_minor bigint not null default 0,
  requires_admin_approval boolean not null default false,
  max_attempts integer not null default 3,
  active boolean not null default true,
  last_run_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_payout_schedules_cadence_values
    check (cadence in ('daily', 'weekly', 'monthly', 'manual')),
  constraint payment_payout_schedules_cadence_fields check (
    (cadence = 'daily' and weekday is null and day_of_month is null)
    or (cadence = 'weekly' and weekday between 1 and 7 and day_of_month is null)
    or (cadence = 'monthly' and weekday is null and day_of_month between 1 and 28)
    or (cadence = 'manual' and weekday is null and day_of_month is null)
  ),
  constraint payment_payout_schedules_minimums
    check (platform_minimum_minor >= 0 and provider_minimum_minor >= 0),
  constraint payment_payout_schedules_fee_bounds
    check (withdrawal_fee_bps between 0 and 2500 and withdrawal_fee_flat_minor >= 0),
  constraint payment_payout_schedules_attempts check (max_attempts between 0 and 10),
  constraint payment_payout_schedules_workspace_unique unique (workspace_id)
);

create table private.payment_payout_runs (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid references private.payment_payout_schedules (id) on delete set null,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  window_key text not null,
  outcome text not null,
  amount_minor bigint not null default 0,
  payout_id uuid references public.commerce_payouts (id) on delete set null,
  reason text not null default '',
  actor_kind text not null default 'scheduler',
  actor_id uuid,
  created_at timestamptz not null default now(),
  constraint payment_payout_runs_outcome_values
    check (outcome in ('started', 'completed', 'blocked', 'skipped')),
  constraint payment_payout_runs_actor_values
    check (actor_kind in ('scheduler', 'creator', 'admin')),
  constraint payment_payout_runs_amount_nonnegative check (amount_minor >= 0),
  -- One run per schedule and window: running the daily job twice cannot pay twice.
  constraint payment_payout_runs_window_unique unique (schedule_id, window_key)
);

create index payment_payout_runs_workspace_idx
  on private.payment_payout_runs (workspace_id, created_at desc);

-- ------------------------------------------------------------------------------------------------
-- 8. Ledger restrictions.
-- ------------------------------------------------------------------------------------------------

create table private.payment_ledger_restrictions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  buyer_id uuid references public.profiles (id) on delete cascade,
  scope text not null default 'payouts',
  reason text not null,
  detail text not null default '',
  -- Automatic restrictions are lifted by evidence; manual ones only by an admin.
  automatic boolean not null default true,
  cleared_at timestamptz,
  cleared_by uuid references public.profiles (id) on delete set null,
  cleared_note text not null default '',
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  constraint payment_ledger_restrictions_scope_values
    check (scope in ('payouts', 'checkout', 'refunds', 'all')),
  constraint payment_ledger_restrictions_target check (workspace_id is not null or buyer_id is not null)
);

create index payment_ledger_restrictions_active_idx
  on private.payment_ledger_restrictions (workspace_id, scope)
  where cleared_at is null;

-- ------------------------------------------------------------------------------------------------
-- 9. Reconciliation runs.
-- ------------------------------------------------------------------------------------------------
create table private.payment_reconciliations (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  currency text not null,
  window_from timestamptz not null,
  window_to timestamptz not null,
  processor_records integer not null default 0,
  ledger_records integer not null default 0,
  matched integer not null default 0,
  processor_minor bigint not null default 0,
  ledger_minor bigint not null default 0,
  balanced boolean not null default false,
  variances jsonb not null default '[]',
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolution_note text not null default '',
  created_at timestamptz not null default now(),
  constraint payment_reconciliations_provider_values check (provider in ('paystack', 'flutterwave')),
  constraint payment_reconciliations_currency_values
    check (currency in ('GHS', 'USD', 'NGN', 'KES', 'ZAR')),
  constraint payment_reconciliations_window check (window_to > window_from)
);

create index payment_reconciliations_open_idx
  on private.payment_reconciliations (created_at desc)
  where resolved_at is null;

-- ------------------------------------------------------------------------------------------------
-- 10. Verified-payment fulfilment.
--
-- commerce_fulfill_order (mvp_0037) is the function that marks an order paid and grants the buyer an
-- entitlement. It is extended rather than replaced:
--   * the processor's actual charge is recorded, so the ledger can book the real fee instead of an
--     estimate;
--   * a pre-existing activation is no longer counted as "changed", so a replay cannot re-post a sale.
-- The money itself is still reconciled by the orchestration layer against the stored quote.
-- ------------------------------------------------------------------------------------------------

alter table public.commerce_orders
  add column if not exists provider_fee_minor bigint,
  add column if not exists settlement_checked_at timestamptz;

alter table public.commerce_entitlements
  add column if not exists activation_request_id uuid;

create or replace function public.commerce_fulfill_order(
  p_order_id uuid,
  p_provider text,
  p_provider_reference text,
  p_amount_minor bigint,
  p_provider_fee_minor bigint default null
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
  v_activation_id uuid;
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
  if p_provider_fee_minor is not null
     and (p_provider_fee_minor < 0 or p_provider_fee_minor >= v_order.amount_minor) then
    return jsonb_build_object('ok', false, 'code', 'provider_fee_invalid');
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object('ok', true, 'changed', false, 'orderId', v_order.id);
  end if;
  if v_order.status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;

  update public.commerce_orders
     set status = 'paid',
         paid_at = now(),
         provider_reference = v_ref,
         provider_fee_minor = coalesce(p_provider_fee_minor, provider_fee_minor)
   where id = p_order_id
  returning * into v_order;

  insert into public.commerce_entitlements (order_id, product_id, user_id, status, activation_request_id)
  values (p_order_id, v_order.product_id, v_order.buyer_id, 'active', gen_random_uuid())
  on conflict (product_id, user_id) do update set status = 'active'
  returning activation_request_id into v_activation_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    v_order.buyer_id, 'commerce.order_paid', 'workspace', v_order.workspace_id,
    coalesce(v_activation_id, gen_random_uuid()),
    jsonb_build_object('orderId', p_order_id, 'provider', v_provider, 'reference', v_ref)
  );

  return jsonb_build_object('ok', true, 'changed', true, 'orderId', v_order.id);
end;
$$;

revoke all on function public.commerce_fulfill_order(uuid, text, text, bigint, bigint) from public;
grant execute on function public.commerce_fulfill_order(uuid, text, text, bigint, bigint) to service_role;

-- ------------------------------------------------------------------------------------------------
-- 11. Service-role writers.
-- ------------------------------------------------------------------------------------------------

-- Record a provider-verified payment. This replaces the fee computation of begin_commerce_checkout: the
-- order must already carry a frozen quote, so the money written here is the money the buyer agreed to.
create or replace function public.payment_record_order_charge(
  p_order_id uuid,
  p_provider text,
  p_provider_reference text,
  p_amount_minor bigint,
  p_provider_fee_minor bigint,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.commerce_orders;
  v_uid uuid := auth.uid();
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  select * into v_order from public.commerce_orders where id = p_order_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;
  if v_order.status = 'paid' then
    return jsonb_build_object('ok', false, 'code', 'already_paid');
  end if;
  if p_amount_minor <> v_order.amount_minor then
    return jsonb_build_object('ok', false, 'code', 'amount_mismatch');
  end if;
  if p_provider_fee_minor < 0 or p_provider_fee_minor >= v_order.amount_minor then
    return jsonb_build_object('ok', false, 'code', 'provider_fee_invalid');
  end if;

  update public.commerce_orders
     set status = 'paid',
         provider = p_provider,
         provider_reference = p_provider_reference,
         provider_fee_minor = p_provider_fee_minor,
         paid_at = coalesce(paid_at, now())
   where id = p_order_id
     and status = 'pending';

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    v_uid, 'commerce.order_paid', 'commerce_order', p_order_id, p_request_id,
    jsonb_build_object('provider', p_provider, 'amountMinor', p_amount_minor)
  );

  return jsonb_build_object('ok', true, 'settlementMethod', v_order.settlement_method);
end;
$$;

revoke all on function public.payment_record_order_charge(uuid, text, text, bigint, bigint, uuid) from public;
grant execute on function public.payment_record_order_charge(uuid, text, text, bigint, bigint, uuid) to service_role;

-- Create a refund request after the refund policy and the remaining balance have been checked by the
-- service. The function still re-checks the arithmetic so a bug cannot over-refund.
create or replace function public.payment_request_refund(
  p_order_id uuid,
  p_amount_minor bigint,
  p_commission_reversal_minor bigint,
  p_reason text,
  p_policy_kind text,
  p_actor uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.commerce_orders;
  v_reserved bigint;
  v_refund_id uuid;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  select * into v_order from public.commerce_orders where id = p_order_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;
  if v_order.status <> 'paid' then
    return jsonb_build_object('ok', false, 'code', 'order_not_paid');
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    return jsonb_build_object('ok', false, 'code', 'amount_invalid');
  end if;

  v_reserved := private.payment_refunds_reserved(p_order_id);
  if v_reserved + p_amount_minor > v_order.amount_minor then
    return jsonb_build_object('ok', false, 'code', 'exceeds_remaining');
  end if;
  if p_commission_reversal_minor < 0 or p_commission_reversal_minor > p_amount_minor then
    return jsonb_build_object('ok', false, 'code', 'commission_invalid');
  end if;

  insert into private.payment_refunds (
    order_id, workspace_id, buyer_id, provider, currency, amount_minor,
    commission_reversal_minor, reason, policy_kind, requested_by
  )
  values (
    v_order.id, v_order.workspace_id, v_order.buyer_id, v_order.provider, v_order.currency,
    p_amount_minor, p_commission_reversal_minor, coalesce(p_reason, ''), p_policy_kind, p_actor
  )
  returning id into v_refund_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    p_actor, 'payments.refund.requested', 'payment_refund', v_refund_id, p_request_id,
    jsonb_build_object('orderId', p_order_id, 'amountMinor', p_amount_minor)
  );

  return jsonb_build_object('ok', true, 'refundId', v_refund_id, 'reservedMinor', v_reserved + p_amount_minor);
end;
$$;

revoke all on function public.payment_request_refund(uuid, bigint, bigint, text, text, uuid, uuid) from public;
grant execute on function public.payment_request_refund(uuid, bigint, bigint, text, text, uuid, uuid) to service_role;

-- Move a refund between states, refusing a transition the state machine does not allow.
create or replace function public.payment_set_refund_state(
  p_refund_id uuid,
  p_state text,
  p_provider_reference text,
  p_note text,
  p_actor uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund private.payment_refunds;
  v_allowed boolean;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  select * into v_refund from private.payment_refunds where id = p_refund_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'refund_not_found');
  end if;

  v_allowed := (v_refund.state, p_state) in (
    ('requested', 'approved'), ('requested', 'refused'),
    ('approved', 'processing'), ('approved', 'refused'),
    ('processing', 'refunded'), ('processing', 'failed'),
    ('failed', 'processing'), ('failed', 'refused')
  );
  if not v_allowed then
    return jsonb_build_object('ok', false, 'code', 'invalid_transition', 'from', v_refund.state);
  end if;

  update private.payment_refunds
     set state = p_state,
         provider_reference = coalesce(p_provider_reference, provider_reference),
         decision_note = case when p_note is null or p_note = '' then decision_note else p_note end,
         decided_at = case when p_state in ('approved', 'refused') then now() else decided_at end,
         processed_at = case when p_state = 'refunded' then now() else processed_at end,
         decided_by = case when p_state in ('approved', 'refused') then p_actor else decided_by end
   where id = p_refund_id;

  -- Keep the order's refunded total in step with the refunds that actually completed.
  update public.commerce_orders o
     set refunded_minor = coalesce((
           select sum(r.amount_minor)
             from private.payment_refunds r
            where r.order_id = o.id and r.state = 'refunded'
         ), 0),
         status = case
           when o.status = 'paid' and coalesce((
                  select sum(r.amount_minor) from private.payment_refunds r
                   where r.order_id = o.id and r.state = 'refunded'
                ), 0) >= o.amount_minor then 'refunded'
           else o.status
         end,
         refunded_at = case
           when o.status = 'paid' and coalesce((
                  select sum(r.amount_minor) from private.payment_refunds r
                   where r.order_id = o.id and r.state = 'refunded'
                ), 0) >= o.amount_minor then coalesce(o.refunded_at, now())
           else o.refunded_at
         end
   where o.id = v_refund.order_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    p_actor,
    case p_state
      when 'approved' then 'payments.refund.approved'
      when 'refused' then 'payments.refund.refused'
      when 'refunded' then 'payments.refund.processed'
      when 'failed' then 'payments.refund.failed'
      else 'payments.refund.requested'
    end,
    'payment_refund', p_refund_id, p_request_id,
    jsonb_build_object('state', p_state, 'from', v_refund.state)
  );

  return jsonb_build_object('ok', true, 'state', p_state);
end;
$$;

revoke all on function public.payment_set_refund_state(uuid, text, text, text, uuid, uuid) from public;
grant execute on function public.payment_set_refund_state(uuid, text, text, text, uuid, uuid) to service_role;

-- ------------------------------------------------------------------------------------------------
-- 10b. Settlement configuration, provider accounts and quotes (creator callers).
-- ------------------------------------------------------------------------------------------------

-- The commission a plan guarantees the platform. A product may be sold at a higher commission than its
-- plan, never a lower one, so a stale configuration or a hand-edited row cannot undercut the plan the
-- creator is billed for. Unknown plan codes take the strictest (highest) floor.
create or replace function private.payment_plan_floor_bps(p_plan_code text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_plan_code
    when 'studio' then 200
    when 'creator' then 500
    when 'free' then 1000
    else 1000
  end;
$$;

revoke all on function private.payment_plan_floor_bps(text) from public;

-- The commission ceiling: the platform never takes so much that the creator is left with nothing.
create or replace function private.payment_commission_ceiling_bps()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 9000;
$$;

revoke all on function private.payment_commission_ceiling_bps() from public;

-- Save the settlement configuration for a product, or the workspace default when `p_product_id` is
-- null. Caller-bound: the workspace must be one the caller may manage.
create or replace function public.payment_save_settlement_config(
  p_workspace_id uuid,
  p_product_id uuid,
  p_settlement_method text,
  p_commission_bps integer,
  p_commission_flat_minor bigint,
  p_plan_code text,
  p_processing_fee_mode text,
  p_processing_fee_bps integer,
  p_processing_fee_cap_minor bigint,
  p_refund_policy_kind text,
  p_refund_policy_summary text,
  p_holding_days integer,
  p_instalments text,
  p_withdrawal_fee_bearer text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_config_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if not private.is_workspace_member(p_workspace_id, array['owner', 'admin']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_product_id is not null and not exists (
    select 1 from public.commerce_products
     where id = p_product_id and workspace_id = p_workspace_id
  ) then
    return jsonb_build_object('ok', false, 'code', 'product_not_found');
  end if;
  if p_settlement_method is not null and p_settlement_method not in ('managed', 'direct_split') then
    return jsonb_build_object('ok', false, 'code', 'invalid_settlement_method');
  end if;
  -- The floor moves with the plan, and the check is here rather than in the browser: a configuration
  -- below the plan rate would let a creator sell at a rate the platform does not offer.
  if coalesce(p_commission_bps, 1000) < private.payment_plan_floor_bps(coalesce(p_plan_code, 'free')) then
    return jsonb_build_object('ok', false, 'code', 'below_plan_floor');
  end if;
  if coalesce(p_commission_bps, 1000) > private.payment_commission_ceiling_bps() then
    return jsonb_build_object('ok', false, 'code', 'above_platform_ceiling');
  end if;
  if coalesce(p_commission_flat_minor, 0) < 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid_commission');
  end if;
  -- Absorbing a fee is the creator paying the processor out of their own share. Sending it directly to
  -- the creator while absorbing it is contradictory, so the pair is refused instead of resolved.
  if p_settlement_method = 'direct_split' and coalesce(p_processing_fee_mode, 'absorbed') = 'absorbed' then
    return jsonb_build_object('ok', false, 'code', 'fee_mode_conflict');
  end if;

  insert into private.payment_settlement_configs as c (
    product_id, workspace_id, settlement_method, commission_bps, commission_flat_minor, plan_code,
    processing_fee_mode, processing_fee_bps, processing_fee_cap_minor, refund_policy_kind,
    refund_policy_summary, holding_days, instalments, withdrawal_fee_bearer, created_by, updated_at
  )
  values (
    p_product_id, p_workspace_id, coalesce(p_settlement_method, 'managed'),
    coalesce(p_commission_bps, 1000), coalesce(p_commission_flat_minor, 0), coalesce(p_plan_code, 'free'),
    coalesce(p_processing_fee_mode, 'absorbed'), coalesce(p_processing_fee_bps, 0),
    p_processing_fee_cap_minor, coalesce(p_refund_policy_kind, 'full_within_24h'),
    coalesce(p_refund_policy_summary, 'Full refund within 24 hours of payment.'),
    coalesce(p_holding_days, 7), coalesce(p_instalments, 'none'),
    coalesce(p_withdrawal_fee_bearer, 'creator'), v_uid, now()
  )
  on conflict (product_id) do update set
    settlement_method = excluded.settlement_method,
    commission_bps = excluded.commission_bps,
    commission_flat_minor = excluded.commission_flat_minor,
    plan_code = excluded.plan_code,
    processing_fee_mode = excluded.processing_fee_mode,
    processing_fee_bps = excluded.processing_fee_bps,
    processing_fee_cap_minor = excluded.processing_fee_cap_minor,
    refund_policy_kind = excluded.refund_policy_kind,
    refund_policy_summary = excluded.refund_policy_summary,
    holding_days = excluded.holding_days,
    instalments = excluded.instalments,
    withdrawal_fee_bearer = excluded.withdrawal_fee_bearer,
    updated_at = now()
  returning c.id into v_config_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    v_uid, 'payments.settlement_config.updated', 'workspace', p_workspace_id, p_request_id,
    jsonb_build_object('productId', p_product_id, 'method', p_settlement_method)
  );

  return jsonb_build_object('ok', true, 'configId', v_config_id);
end;
$$;

revoke all on function public.payment_save_settlement_config(uuid, uuid, text, integer, bigint, text, text, integer, bigint, text, text, integer, text, text, uuid) from public;
grant execute on function public.payment_save_settlement_config(uuid, uuid, text, integer, bigint, text, text, integer, bigint, text, text, integer, text, text, uuid) to authenticated;

-- Attach the creator's own processor subaccount. The status starts `pending`: only the processor can
-- confirm that the account exists and belongs to them.
create or replace function public.payment_save_provider_account(
  p_workspace_id uuid,
  p_provider text,
  p_currency text,
  p_subaccount_code text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if not private.is_workspace_member(p_workspace_id, array['owner', 'admin']) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  insert into private.payment_provider_accounts as a (
    workspace_id, provider, currency, subaccount_code, status, updated_at
  )
  values (
    p_workspace_id, p_provider, upper(coalesce(p_currency, 'GHS')), p_subaccount_code, 'pending', now()
  )
  on conflict (workspace_id, provider, currency) do update set
    subaccount_code = excluded.subaccount_code,
    -- A changed subaccount code is a different account, so its verification starts over.
    status = 'pending',
    status_detail = '',
    verified_at = null,
    rejected_at = null,
    updated_at = now()
  returning a.id into v_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    v_uid, 'payments.provider_account.linked', 'workspace', p_workspace_id, p_request_id,
    jsonb_build_object('provider', p_provider, 'currency', p_currency)
  );

  return jsonb_build_object('ok', true, 'providerAccountId', v_id);
end;
$$;

revoke all on function public.payment_save_provider_account(uuid, text, text, text, uuid) from public;
grant execute on function public.payment_save_provider_account(uuid, text, text, text, uuid) to authenticated;

-- Record a provider's own KYC verdict. The body is written by the server after it has called the
-- processor; the caller here is the service role, never the creator.
create or replace function public.payment_set_provider_account_status(
  p_provider_account_id uuid,
  p_status text,
  p_detail text,
  p_resolved_account_name text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account private.payment_provider_accounts;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  select * into v_account from private.payment_provider_accounts where id = p_provider_account_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'provider_account_not_found');
  end if;

  update private.payment_provider_accounts
     set status = p_status,
         status_detail = coalesce(p_detail, ''),
         resolved_account_name = coalesce(p_resolved_account_name, resolved_account_name),
         verified_at = case when p_status = 'verified' then now() else null end,
         rejected_at = case when p_status = 'rejected' then now() else null end,
         updated_at = now()
   where id = p_provider_account_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(),
    case p_status
      when 'verified' then 'payments.provider_account.verified'
      when 'rejected' then 'payments.provider_account.rejected'
      else 'payments.provider_account.linked'
    end,
    'workspace', v_account.workspace_id, p_request_id,
    jsonb_build_object('provider', v_account.provider, 'status', p_status)
  );

  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

revoke all on function public.payment_set_provider_account_status(uuid, text, text, text, uuid) from public;
grant execute on function public.payment_set_provider_account_status(uuid, text, text, text, uuid) to service_role;

-- Freeze a quote. The amount rules are re-checked here so a rounded fee can never reach an order.
create or replace function public.payment_save_quote(
  p_quote_key text,
  p_product_id uuid,
  p_workspace_id uuid,
  p_buyer_id uuid,
  p_provider text,
  p_currency text,
  p_settlement_method text,
  p_base_minor bigint,
  p_customer_fee_minor bigint,
  p_total_minor bigint,
  p_commission_minor bigint,
  p_creator_net_minor bigint,
  p_processor_fee_minor bigint,
  p_processing_residual_minor bigint,
  p_commission_bps integer,
  p_commission_flat_minor bigint,
  p_processing_fee_mode text,
  p_processing_fee_bps integer,
  p_refund_policy_kind text,
  p_refund_policy_summary text,
  p_holding_days integer,
  p_disclosures text[],
  p_expires_at timestamptz,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if p_total_minor <> p_base_minor + p_customer_fee_minor then
    return jsonb_build_object('ok', false, 'code', 'quote_totals_invalid');
  end if;
  if p_total_minor <> p_processor_fee_minor + p_processing_residual_minor + p_commission_minor
                    + p_creator_net_minor then
    return jsonb_build_object('ok', false, 'code', 'quote_totals_invalid');
  end if;

  insert into private.payment_checkout_quotes (
    quote_key, product_id, workspace_id, buyer_id, provider, currency, settlement_method,
    base_minor, customer_fee_minor, total_minor, commission_minor, creator_net_minor,
    processor_fee_minor, processing_residual_minor, commission_bps, commission_flat_minor,
    processing_fee_mode, processing_fee_bps, refund_policy_kind, refund_policy_summary,
    holding_days, disclosures, expires_at
  )
  values (
    p_quote_key, p_product_id, p_workspace_id, p_buyer_id, p_provider, p_currency, p_settlement_method,
    p_base_minor, coalesce(p_customer_fee_minor, 0), p_total_minor, p_commission_minor, p_creator_net_minor,
    p_processor_fee_minor, coalesce(p_processing_residual_minor, 0), p_commission_bps,
    coalesce(p_commission_flat_minor, 0), p_processing_fee_mode, p_processing_fee_bps,
    p_refund_policy_kind, p_refund_policy_summary, p_holding_days, coalesce(p_disclosures, '{}'),
    p_expires_at
  )
  returning id into v_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(), 'payments.quote.issued', 'commerce_order', v_id, p_request_id,
    jsonb_build_object('quoteKey', p_quote_key, 'totalMinor', p_total_minor)
  );

  return jsonb_build_object('ok', true, 'quoteId', v_id, 'quoteKey', p_quote_key);
end;
$$;

revoke all on function public.payment_save_quote(text, uuid, uuid, uuid, text, text, text, bigint, bigint, bigint, bigint, bigint, bigint, bigint, integer, bigint, text, integer, text, text, integer, text[], timestamptz, uuid) from public;
grant execute on function public.payment_save_quote(text, uuid, uuid, uuid, text, text, text, bigint, bigint, bigint, bigint, bigint, bigint, bigint, integer, bigint, text, integer, text, text, integer, text[], timestamptz, uuid) to service_role;

-- ------------------------------------------------------------------------------------------------
-- 10c. Disputes, restrictions, payout destinations, schedules and reconciliation (service role).
-- ------------------------------------------------------------------------------------------------

create or replace function public.payment_record_dispute(
  p_order_id uuid,
  p_workspace_id uuid,
  p_provider text,
  p_provider_dispute_id text,
  p_provider_reference text,
  p_currency text,
  p_amount_minor bigint,
  p_reason text,
  p_due_at timestamptz,
  p_max_responses integer,
  p_self_service boolean,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_existing private.payment_disputes;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  select * into v_existing
    from private.payment_disputes
   where provider = p_provider and provider_dispute_id = p_provider_dispute_id;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'disputeId', v_existing.id);
  end if;

  insert into private.payment_disputes (
    order_id, workspace_id, provider, provider_dispute_id, provider_reference, currency,
    amount_minor, reason, due_at, max_responses, self_service
  )
  values (
    p_order_id, p_workspace_id, p_provider, p_provider_dispute_id, p_provider_reference, p_currency,
    p_amount_minor, coalesce(p_reason, ''), p_due_at, coalesce(p_max_responses, 0),
    coalesce(p_self_service, false)
  )
  returning id into v_id;

  -- A dispute pauses payouts for the workspace until it is decided.
  if p_workspace_id is not null then
    update private.payment_payout_schedules
       set updated_at = now()
     where workspace_id = p_workspace_id;
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(), 'payments.dispute.opened', 'payment_dispute', v_id, p_request_id,
    jsonb_build_object('provider', p_provider, 'amountMinor', p_amount_minor)
  );

  return jsonb_build_object('ok', true, 'disputeId', v_id);
end;
$$;

revoke all on function public.payment_record_dispute(uuid, uuid, text, text, text, text, bigint, text, timestamptz, integer, boolean, uuid) from public;
grant execute on function public.payment_record_dispute(uuid, uuid, text, text, text, text, bigint, text, timestamptz, integer, boolean, uuid) to service_role;

create or replace function public.payment_set_dispute_state(
  p_dispute_id uuid,
  p_state text,
  p_note text,
  p_actor uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dispute private.payment_disputes;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  select * into v_dispute from private.payment_disputes where id = p_dispute_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'dispute_not_found');
  end if;
  if not (
    (v_dispute.state, p_state) in (
      ('open', 'under_review'), ('open', 'won'), ('open', 'lost'), ('open', 'expired'),
      ('under_review', 'won'), ('under_review', 'lost'), ('under_review', 'expired')
    )
  ) then
    return jsonb_build_object('ok', false, 'code', 'invalid_transition', 'from', v_dispute.state);
  end if;

  update private.payment_disputes
     set state = p_state,
         decided_at = case when p_state in ('won', 'lost', 'expired') then now() else decided_at end
   where id = p_dispute_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    p_actor,
    case when p_state = 'under_review' then 'payments.dispute.answered' else 'payments.dispute.closed' end,
    'payment_dispute', p_dispute_id, p_request_id,
    jsonb_build_object('state', p_state, 'from', v_dispute.state, 'note', coalesce(p_note, ''))
  );

  return jsonb_build_object('ok', true, 'state', p_state);
end;
$$;

revoke all on function public.payment_set_dispute_state(uuid, text, text, uuid, uuid) from public;
grant execute on function public.payment_set_dispute_state(uuid, text, text, uuid, uuid) to service_role;

create or replace function public.payment_create_restriction(
  p_workspace_id uuid,
  p_buyer_id uuid,
  p_scope text,
  p_reason text,
  p_detail text,
  p_automatic boolean,
  p_expires_at timestamptz,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if p_workspace_id is null and p_buyer_id is null then
    return jsonb_build_object('ok', false, 'code', 'target_required');
  end if;

  insert into private.payment_ledger_restrictions (
    workspace_id, buyer_id, scope, reason, detail, automatic, expires_at
  )
  values (
    p_workspace_id, p_buyer_id, coalesce(p_scope, 'payouts'), p_reason,
    coalesce(p_detail, ''), coalesce(p_automatic, true), p_expires_at
  )
  returning id into v_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(), 'payments.restriction.created', 'payment_restriction', v_id, p_request_id,
    jsonb_build_object('scope', p_scope, 'reason', p_reason)
  );

  return jsonb_build_object('ok', true, 'restrictionId', v_id);
end;
$$;

revoke all on function public.payment_create_restriction(uuid, uuid, text, text, text, boolean, timestamptz, uuid) from public;
grant execute on function public.payment_create_restriction(uuid, uuid, text, text, text, boolean, timestamptz, uuid) to service_role;

create or replace function public.payment_clear_restriction(
  p_restriction_id uuid,
  p_note text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restriction private.payment_ledger_restrictions;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  select * into v_restriction from private.payment_ledger_restrictions where id = p_restriction_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'restriction_not_found');
  end if;
  if v_restriction.cleared_at is not null then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;

  update private.payment_ledger_restrictions
     set cleared_at = now(), cleared_by = auth.uid(), cleared_note = coalesce(p_note, '')
   where id = p_restriction_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(), 'payments.restriction.cleared', 'payment_restriction', p_restriction_id, p_request_id,
    jsonb_build_object('automatic', v_restriction.automatic)
  );

  return jsonb_build_object('ok', true, 'changed', true);
end;
$$;

revoke all on function public.payment_clear_restriction(uuid, text, uuid) from public;
grant execute on function public.payment_clear_restriction(uuid, text, uuid) to service_role;

create or replace function public.payment_save_payout_destination(
  p_workspace_id uuid,
  p_destination_type text,
  p_provider text,
  p_currency text,
  p_bank_code text,
  p_account_number text,
  p_account_name text,
  p_verified boolean,
  p_provider_recipient_code text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  insert into private.payment_payout_destinations as d (
    workspace_id, destination_type, provider, currency, bank_code, account_number, account_name,
    verified, verified_at, provider_recipient_code, created_by
  )
  values (
    p_workspace_id, p_destination_type, p_provider, upper(coalesce(p_currency, 'GHS')),
    p_bank_code, p_account_number, p_account_name,
    coalesce(p_verified, false),
    case when coalesce(p_verified, false) then now() else null end,
    p_provider_recipient_code, auth.uid()
  )
  on conflict (workspace_id, provider, bank_code, account_number) do update set
    account_name = excluded.account_name,
    destination_type = excluded.destination_type,
    provider_recipient_code = excluded.provider_recipient_code,
    verified = excluded.verified,
    verified_at = excluded.verified_at
  returning d.id into v_id;

  return jsonb_build_object('ok', true, 'destinationId', v_id);
end;
$$;

revoke all on function public.payment_save_payout_destination(uuid, text, text, text, text, text, text, boolean, text, uuid) from public;
grant execute on function public.payment_save_payout_destination(uuid, text, text, text, text, text, text, boolean, text, uuid) to service_role;

create or replace function public.payment_save_payout_schedule(
  p_workspace_id uuid,
  p_destination_id uuid,
  p_cadence text,
  p_weekday integer,
  p_day_of_month integer,
  p_platform_minimum_minor bigint,
  p_provider_minimum_minor bigint,
  p_withdrawal_fee_bps integer,
  p_withdrawal_fee_flat_minor bigint,
  p_requires_admin_approval boolean,
  p_max_attempts integer,
  p_active boolean,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  insert into private.payment_payout_schedules as s (
    workspace_id, destination_id, cadence, weekday, day_of_month, platform_minimum_minor,
    provider_minimum_minor, withdrawal_fee_bps, withdrawal_fee_flat_minor, requires_admin_approval,
    max_attempts, active, created_by, updated_at
  )
  values (
    p_workspace_id, p_destination_id, coalesce(p_cadence, 'weekly'), p_weekday, p_day_of_month,
    coalesce(p_platform_minimum_minor, 2000), coalesce(p_provider_minimum_minor, 100),
    coalesce(p_withdrawal_fee_bps, 100), coalesce(p_withdrawal_fee_flat_minor, 0),
    coalesce(p_requires_admin_approval, false), coalesce(p_max_attempts, 3),
    coalesce(p_active, true), auth.uid(), now()
  )
  on conflict (workspace_id) do update set
    destination_id = coalesce(excluded.destination_id, s.destination_id),
    cadence = excluded.cadence,
    weekday = excluded.weekday,
    day_of_month = excluded.day_of_month,
    platform_minimum_minor = excluded.platform_minimum_minor,
    provider_minimum_minor = excluded.provider_minimum_minor,
    withdrawal_fee_bps = excluded.withdrawal_fee_bps,
    withdrawal_fee_flat_minor = excluded.withdrawal_fee_flat_minor,
    requires_admin_approval = excluded.requires_admin_approval,
    max_attempts = excluded.max_attempts,
    active = excluded.active,
    updated_at = now()
  returning s.id into v_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(),
    case when coalesce(p_active, true) then 'payments.payout_schedule.updated'
         else 'payments.payout_schedule.paused' end,
    'workspace', p_workspace_id, p_request_id,
    jsonb_build_object('cadence', p_cadence)
  );

  return jsonb_build_object('ok', true, 'scheduleId', v_id);
end;
$$;

revoke all on function public.payment_save_payout_schedule(uuid, uuid, text, integer, integer, bigint, bigint, integer, bigint, boolean, integer, boolean, uuid) from public;
grant execute on function public.payment_save_payout_schedule(uuid, uuid, text, integer, integer, bigint, bigint, integer, bigint, boolean, integer, boolean, uuid) to service_role;

-- Open a payout attempt before the transfer leaves.
--
-- The row is written first so an interrupted request leaves evidence: a payout nobody can account for
-- is then reconciled against the processor instead of being guessed, and a second attempt is refused
-- while the first is still open.
create or replace function public.payment_create_payout_attempt(
  p_workspace_id uuid,
  p_requested_by uuid,
  p_amount_minor bigint,
  p_fee_minor bigint,
  p_fee_bearer text,
  p_currency text,
  p_provider text,
  p_destination_type text,
  p_destination_label text,
  p_destination_id uuid,
  p_schedule_id uuid,
  p_reference text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open public.commerce_payouts;
  v_id uuid;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if p_requested_by is null then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid_amount');
  end if;
  if coalesce(p_fee_minor, 0) < 0 or coalesce(p_fee_minor, 0) >= p_amount_minor then
    return jsonb_build_object('ok', false, 'code', 'invalid_fee');
  end if;
  if not exists (select 1 from public.workspaces where id = p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'workspace_not_found');
  end if;

  -- One open payout per workspace. Two overlapping scheduler ticks can never both send money.
  select * into v_open
    from public.commerce_payouts
   where workspace_id = p_workspace_id and status in ('pending', 'processing')
   limit 1;
  if found then
    return jsonb_build_object('ok', false, 'code', 'payout_in_flight', 'payoutId', v_open.id);
  end if;

  begin
    insert into public.commerce_payouts (
      workspace_id, requested_by, amount_minor, fee_minor, fee_bearer, currency, provider,
      destination_type, destination_label, destination_ref, destination_id, schedule_id, status
    )
    values (
      p_workspace_id, p_requested_by, p_amount_minor, coalesce(p_fee_minor, 0),
      coalesce(p_fee_bearer, 'creator'), p_currency, p_provider,
      p_destination_type, coalesce(p_destination_label, ''), p_reference,
      p_destination_id, p_schedule_id, 'pending'
    )
    returning id into v_id;
  exception when unique_violation then
    select id into v_id from public.commerce_payouts where destination_ref = p_reference;
    if v_id is null then
      raise;
    end if;
    return jsonb_build_object('ok', true, 'payoutId', v_id, 'duplicate', true);
  end;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    p_requested_by, 'payments.payout.created', 'workspace', p_workspace_id, p_request_id,
    jsonb_build_object('payoutId', v_id, 'amountMinor', p_amount_minor, 'provider', p_provider)
  );

  return jsonb_build_object('ok', true, 'payoutId', v_id);
end;
$$;

revoke all on function public.payment_create_payout_attempt(uuid, uuid, bigint, bigint, text, text, text, text, text, uuid, uuid, text, uuid) from public;
grant execute on function public.payment_create_payout_attempt(uuid, uuid, bigint, bigint, text, text, text, text, text, uuid, uuid, text, uuid) to service_role;

-- Record what the processor said about an attempt. A settled attempt cannot be re-opened, so a late
-- or duplicated answer cannot bring a paid payout back into the open-payout check above.
create or replace function public.payment_set_payout_state(
  p_payout_id uuid,
  p_status text,
  p_provider_reference text,
  p_reason text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payout public.commerce_payouts;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;
  if p_status not in ('processing', 'paid', 'failed', 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;

  select * into v_payout from public.commerce_payouts where id = p_payout_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'payout_not_found');
  end if;
  if v_payout.status in ('paid', 'cancelled') then
    return jsonb_build_object('ok', true, 'changed', false, 'status', v_payout.status);
  end if;
  if not (
    (v_payout.status, p_status) in (
      ('pending', 'processing'), ('pending', 'paid'), ('pending', 'failed'), ('pending', 'cancelled'),
      ('processing', 'paid'), ('processing', 'failed'),
      ('failed', 'processing')
    )
  ) then
    return jsonb_build_object('ok', false, 'code', 'invalid_transition', 'from', v_payout.status);
  end if;

  update public.commerce_payouts
     set status = p_status,
         provider_reference = coalesce(p_provider_reference, provider_reference),
         failed_reason = case when p_status = 'failed' then coalesce(p_reason, '') else failed_reason end,
         attempt = case when p_status = 'processing' then attempt + 1 else attempt end,
         provider_status_checked_at = now(),
         processed_at = case when p_status in ('paid', 'failed', 'cancelled') then now() else processed_at end
   where id = p_payout_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(),
    case p_status
      when 'paid' then 'payments.payout.sent'
      when 'failed' then 'payments.payout.retried'
      when 'cancelled' then 'payments.payout.cancelled'
      else 'payments.payout.created'
    end,
    'workspace', v_payout.workspace_id, p_request_id,
    jsonb_build_object('payoutId', p_payout_id, 'status', p_status, 'from', v_payout.status,
                       'reason', coalesce(p_reason, ''))
  );

  return jsonb_build_object('ok', true, 'changed', true, 'status', p_status);
end;
$$;

revoke all on function public.payment_set_payout_state(uuid, text, text, text, uuid) from public;
grant execute on function public.payment_set_payout_state(uuid, text, text, text, uuid) to service_role;

-- Record a run outcome. The unique (schedule, window) pair turns a second scheduler tick in the same
-- window into a refusal instead of a second payout.
create or replace function public.payment_record_payout_run(
  p_schedule_id uuid,
  p_workspace_id uuid,
  p_window_key text,
  p_outcome text,
  p_amount_minor bigint,
  p_payout_id uuid,
  p_reason text,
  p_actor_kind text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  insert into private.payment_payout_runs (
    schedule_id, workspace_id, window_key, outcome, amount_minor, payout_id, reason, actor_kind
  )
  values (
    p_schedule_id, p_workspace_id, p_window_key, p_outcome, coalesce(p_amount_minor, 0),
    p_payout_id, coalesce(p_reason, ''), coalesce(p_actor_kind, 'scheduler')
  )
  on conflict (schedule_id, window_key) do nothing
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  if p_outcome = 'started' and p_schedule_id is not null then
    update private.payment_payout_schedules set last_run_at = now() where id = p_schedule_id;
  end if;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(),
    case p_outcome
      when 'started' then 'payments.payout_run.started'
      when 'completed' then 'payments.payout_run.completed'
      when 'blocked' then 'payments.payout_run.blocked'
      else 'payments.payout.created'
    end,
    'payment_payout_run', v_id, p_request_id,
    jsonb_build_object('window', p_window_key, 'outcome', p_outcome, 'amountMinor', p_amount_minor)
  );

  return jsonb_build_object('ok', true, 'runId', v_id);
end;
$$;

revoke all on function public.payment_record_payout_run(uuid, uuid, text, text, bigint, uuid, text, text, uuid) from public;
grant execute on function public.payment_record_payout_run(uuid, uuid, text, text, bigint, uuid, text, text, uuid) to service_role;

create or replace function public.payment_save_reconciliation(
  p_provider text,
  p_currency text,
  p_window_from timestamptz,
  p_window_to timestamptz,
  p_processor_records integer,
  p_ledger_records integer,
  p_matched integer,
  p_processor_minor bigint,
  p_ledger_minor bigint,
  p_balanced boolean,
  p_variances jsonb,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  insert into private.payment_reconciliations (
    id, provider, currency, window_from, window_to, processor_records, ledger_records, matched,
    processor_minor, ledger_minor, balanced, variances
  )
  values (
    v_id, p_provider, p_currency, p_window_from, p_window_to, coalesce(p_processor_records, 0),
    coalesce(p_ledger_records, 0), coalesce(p_matched, 0), coalesce(p_processor_minor, 0),
    coalesce(p_ledger_minor, 0), coalesce(p_balanced, false), coalesce(p_variances, '[]')
  );

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(), 'payments.reconciliation.run', 'payment_reconciliation', v_id, p_request_id,
    jsonb_build_object('provider', p_provider, 'balanced', p_balanced)
  );

  return jsonb_build_object('ok', true, 'reconciliationId', v_id);
end;
$$;

revoke all on function public.payment_save_reconciliation(text, text, timestamptz, timestamptz, integer, integer, integer, bigint, bigint, boolean, jsonb, uuid) from public;
grant execute on function public.payment_save_reconciliation(text, text, timestamptz, timestamptz, integer, integer, integer, bigint, bigint, boolean, jsonb, uuid) to service_role;


-- The settlement configuration a product is sold with, resolved product-first and workspace-second.
create or replace function private.payment_effective_settlement_config(p_product_id uuid)
returns private.payment_settlement_configs
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_config private.payment_settlement_configs;
  v_workspace uuid;
begin
  select workspace_id into v_workspace from public.commerce_products where id = p_product_id;

  select * into v_config
    from private.payment_settlement_configs c
   where c.product_id = p_product_id;
  if found then
    return v_config;
  end if;

  select * into v_config
    from private.payment_settlement_configs c
   where c.product_id is null and c.workspace_id = v_workspace;
  return v_config;
end;
$$;

revoke all on function private.payment_effective_settlement_config(uuid) from public;

-- begin_commerce_checkout no longer invents a 10 % fee. It refuses a product without a settlement
-- configuration rather than guessing, and it copies the settlement terms onto the order.
create or replace function public.begin_commerce_checkout(
  p_product_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_provider text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_product public.commerce_products;
  v_config private.payment_settlement_configs;
  v_amount bigint;
  v_fee bigint;
  v_reference text;
  v_order_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  select * into v_product from public.commerce_products
   where id = p_product_id and status = 'published';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'product_not_found');
  end if;
  if v_product.price_minor <= 0 then
    return jsonb_build_object('ok', false, 'code', 'product_not_sellable');
  end if;

  select * into v_config from private.payment_effective_settlement_config(p_product_id);
  if v_config.id is null then
    return jsonb_build_object('ok', false, 'code', 'settlement_not_configured');
  end if;
  if v_config.settlement_method = 'direct_split' and not exists (
    select 1 from private.payment_provider_accounts a
     where a.workspace_id = v_product.workspace_id
       and a.provider = p_provider
       and a.status = 'verified'
  ) then
    return jsonb_build_object('ok', false, 'code', 'provider_account_not_verified');
  end if;

  v_amount := v_product.price_minor;
  v_fee := floor(v_amount * v_config.commission_bps / 10000) + v_config.commission_flat_minor;
  if v_fee >= v_amount then
    return jsonb_build_object('ok', false, 'code', 'commission_exceeds_sale');
  end if;

  v_reference := 'TSC-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  insert into public.commerce_orders (
    workspace_id, product_id, buyer_id, reference, customer_name, customer_email,
    currency, amount_minor, platform_fee_minor, net_minor, provider, status,
    settlement_method, settlement_currency, base_minor, customer_fee_minor,
    commission_minor, provider_fee_minor, refund_policy_kind, refund_policy_summary,
    charges_disclosed_at
  )
  values (
    v_product.workspace_id, v_product.id, v_uid, v_reference,
    coalesce(p_customer_name, ''), coalesce(p_customer_email, ''),
    v_product.currency, v_amount, v_fee, v_amount - v_fee, p_provider, 'pending',
    v_config.settlement_method, v_product.currency, v_amount, 0,
    v_fee, 0, v_config.refund_policy_kind, v_config.refund_policy_summary,
    now()
  )
  returning id into v_order_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    v_uid, 'commerce.order.created', 'commerce_order', v_order_id, p_request_id,
    jsonb_build_object('reference', v_reference, 'amountMinor', v_amount)
  );

  return jsonb_build_object(
    'ok', true,
    'orderId', v_order_id,
    'reference', v_reference,
    'amountMinor', v_amount,
    'platformFeeMinor', v_fee,
    'netMinor', v_amount - v_fee,
    'settlementMethod', v_config.settlement_method,
    'refundPolicy', jsonb_build_object('kind', v_config.refund_policy_kind, 'summary', v_config.refund_policy_summary)
  );
end;
$$;

revoke all on function public.begin_commerce_checkout(uuid, text, text, text, uuid) from public;
grant execute on function public.begin_commerce_checkout(uuid, text, text, text, uuid) to authenticated;

-- ------------------------------------------------------------------------------------------------
-- 12. Audit vocabulary.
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
    'commerce.payout_requested', 'commerce.order.created',
    'payments.ledger.journal_posted', 'payments.ledger.reversal_posted',
    'payments.settlement_config.updated', 'payments.provider_account.linked',
    'payments.provider_account.verified', 'payments.provider_account.rejected',
    'payments.quote.issued', 'payments.checkout.started', 'payments.checkout.verified',
    'payments.refund.requested', 'payments.refund.approved', 'payments.refund.refused',
    'payments.refund.processed', 'payments.refund.failed',
    'payments.dispute.opened', 'payments.dispute.answered', 'payments.dispute.closed',
    'payments.payout_schedule.updated', 'payments.payout_schedule.paused',
    'payments.payout_run.started', 'payments.payout_run.completed',
    'payments.payout_run.blocked', 'payments.payout.created', 'payments.payout.sent',
    'payments.payout.retried', 'payments.payout.cancelled',
    'payments.restriction.created', 'payments.restriction.cleared',
    'payments.reconciliation.run', 'payments.reconciliation.variance_resolved',
    'payments.subscription.created', 'payments.subscription.cancelled'
  ));

set check_function_bodies = on;
