-- Keep platform-controlled payout schedule fields out of reach of the creator-facing save.
--
-- The schedule row mixes two kinds of settings:
--   * creator choices: cadence, weekday, day of month, destination, active;
--   * platform/admin policy: platform minimum, provider minimum, withdrawal fee, admin approval and
--     retry cap.
--
-- `payment_save_payout_schedule` is executed by the service role, so it cannot rely on `auth.uid()`
-- for authorization. Previously every column was overwritten on conflict, which let the creator-facing
-- save path reset fees, minimums and the admin-approval flag to whatever values the caller sent.
-- On conflict this version updates only the creator choices; the platform policy columns keep their
-- stored values. A fresh insert still seeds them from the supplied values (or the schema defaults) so
-- a first save works without a separate admin step.
--
-- Additive only: same signature and grants as the applied settlement migration. Do not edit that
-- applied file.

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
  v_cadence text := coalesce(p_cadence, 'weekly');
begin
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = '22023';
  end if;

  if p_destination_id is not null and not exists (
    select 1 from private.payment_payout_destinations d
     where d.id = p_destination_id and d.workspace_id = p_workspace_id
  ) then
    return jsonb_build_object('ok', false, 'code', 'destination_not_found');
  end if;

  -- Automatic cadences only pay into an account the provider has confirmed. A manual schedule may
  -- exist without one yet; the payout run still refuses an unverified destination.
  if v_cadence <> 'manual' and p_destination_id is null then
    return jsonb_build_object('ok', false, 'code', 'destination_required');
  end if;

  if v_cadence <> 'manual' and not exists (
    select 1 from private.payment_payout_destinations d
     where d.id = p_destination_id and d.workspace_id = p_workspace_id and d.verified
  ) then
    return jsonb_build_object('ok', false, 'code', 'destination_unverified');
  end if;

  insert into private.payment_payout_schedules as s (
    workspace_id, destination_id, cadence, weekday, day_of_month, platform_minimum_minor,
    provider_minimum_minor, withdrawal_fee_bps, withdrawal_fee_flat_minor, requires_admin_approval,
    max_attempts, active, created_by, updated_at
  )
  values (
    p_workspace_id, p_destination_id, v_cadence, p_weekday, p_day_of_month,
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
    active = excluded.active,
    updated_at = now()
  returning s.id into v_id;

  insert into private.audit_events (actor_id, action, target_type, target_id, request_id, metadata)
  values (
    auth.uid(),
    case when coalesce(p_active, true) then 'payments.payout_schedule.updated'
         else 'payments.payout_schedule.paused' end,
    'workspace', p_workspace_id, p_request_id,
    jsonb_build_object('cadence', v_cadence)
  );

  return jsonb_build_object('ok', true, 'scheduleId', v_id);
end;
$$;

revoke all on function public.payment_save_payout_schedule(uuid, uuid, text, integer, integer, bigint, bigint, integer, bigint, boolean, integer, boolean, uuid) from public;
grant execute on function public.payment_save_payout_schedule(uuid, uuid, text, integer, integer, bigint, bigint, integer, bigint, boolean, integer, boolean, uuid) to service_role;
