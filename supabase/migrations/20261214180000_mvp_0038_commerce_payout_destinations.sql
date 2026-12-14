-- MVP 0038 — real payout destinations and settled-balance enforcement.
--
-- MVP 0037 recorded a payout request but stored only a free-text destination label. A provider
-- transfer needs a structured bank or Mobile Money destination, and a withdrawal must never exceed
-- what the workspace has actually settled. This migration adds those two pieces and keeps the
-- additive, caller-bound conventions of MVP 0037.
--
-- Additive only: it adds two nullable columns, one read-only balance function, and replaces the
-- payout request function with a stricter version. Existing rows keep working.

set check_function_bodies = off;

-- ------------------------------------------------------------------------------------------------
-- 1. Structured destination.
-- ------------------------------------------------------------------------------------------------

alter table public.commerce_payouts
  add column if not exists destination_account text,
  add column if not exists destination_bank_code text;

alter table public.commerce_payouts
  add constraint commerce_payouts_destination_account_len
    check (destination_account is null or char_length(btrim(destination_account)) between 4 and 64);

alter table public.commerce_payouts
  add constraint commerce_payouts_destination_bank_code_len
    check (destination_bank_code is null or char_length(btrim(destination_bank_code)) between 1 and 40);

-- ------------------------------------------------------------------------------------------------
-- 2. Settled balance for a workspace.
--
-- For every paid or refunded order, the creator keeps the order net minus the share reversed by any
-- refund. Pending, processing and paid withdrawals are already spoken for. The result is floored at
-- zero so an over-refunded history can never show a negative withdrawable balance.
-- ------------------------------------------------------------------------------------------------

create or replace function public.commerce_workspace_available_minor(p_workspace_id uuid)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_earned bigint;
  v_withdrawn bigint;
begin
  if v_uid is null or not private.is_active_profile() then
    return 0;
  end if;
  if p_workspace_id is null or not private.is_commerce_manager(p_workspace_id) then
    return 0;
  end if;

  select coalesce(sum(
           o.net_minor
           - case when o.amount_minor > 0
                  then (o.net_minor * o.refunded_minor) / o.amount_minor
                  else 0 end
         ), 0)
    into v_earned
    from public.commerce_orders o
   where o.workspace_id = p_workspace_id
     and o.status in ('paid', 'refunded');

  select coalesce(sum(po.amount_minor), 0)
    into v_withdrawn
    from public.commerce_payouts po
   where po.workspace_id = p_workspace_id
     and po.status in ('pending', 'processing', 'paid');

  return greatest(0, v_earned - v_withdrawn);
end;
$$;

revoke all on function public.commerce_workspace_available_minor(uuid) from public;
grant execute on function public.commerce_workspace_available_minor(uuid) to authenticated;

-- ------------------------------------------------------------------------------------------------
-- 3. Replace the payout request with destination capture and a balance check.
-- ------------------------------------------------------------------------------------------------

drop function if exists public.creator_request_commerce_payout(uuid, bigint, text, text, text, text, uuid);

create or replace function public.creator_request_commerce_payout(
  p_workspace_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_provider text,
  p_destination_type text,
  p_destination_label text,
  p_destination_account text,
  p_destination_bank_code text,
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
  v_account text := btrim(coalesce(p_destination_account, ''));
  v_bank_code text := btrim(coalesce(p_destination_bank_code, ''));
  v_available bigint;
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
  if char_length(v_account) < 4 or char_length(v_account) > 64 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_destination_type = 'bank' and (char_length(v_bank_code) < 1 or char_length(v_bank_code) > 40) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  v_available := public.commerce_workspace_available_minor(p_workspace_id);
  if p_amount_minor > v_available then
    return jsonb_build_object('ok', false, 'code', 'conflict', 'reason', 'insufficient_balance');
  end if;

  insert into public.commerce_payouts (
    workspace_id, requested_by, amount_minor, currency, provider,
    destination_type, destination_label, destination_account, destination_bank_code, status
  )
  values (
    p_workspace_id, v_uid, p_amount_minor, v_currency, v_provider,
    v_destination_type, v_label, v_account, nullif(v_bank_code, ''), 'pending'
  )
  returning * into v_row;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (v_uid, 'commerce.payout_requested', 'workspace', p_workspace_id, p_request_id,
          jsonb_build_object('payoutId', v_row.id, 'amountMinor', p_amount_minor, 'provider', v_provider));

  return jsonb_build_object('ok', true, 'changed', true, 'payout', jsonb_build_object('id', v_row.id));
end;
$$;

revoke all on function public.creator_request_commerce_payout(
  uuid, bigint, text, text, text, text, text, text, uuid) from public;
grant execute on function public.creator_request_commerce_payout(
  uuid, bigint, text, text, text, text, text, text, uuid) to authenticated;

set check_function_bodies = on;