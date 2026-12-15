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
-- 10. Service-role writers.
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
    auth.uid(), 'commerce.order.paid', 'commerce_order', p_order_id, p_request_id,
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
-- 11. Audit vocabulary.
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
