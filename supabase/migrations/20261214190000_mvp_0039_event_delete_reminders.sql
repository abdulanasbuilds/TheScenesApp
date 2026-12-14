-- MVP 0039 - stop reminders for deleted live sessions.
--
-- mvp_0033 keeps the reminder queue in step with a session through an AFTER INSERT OR UPDATE trigger.
-- Deleting a session removed the event row but left its pending reminder jobs behind, so a cancelled
-- or deleted session could still produce a reminder at 24 h / 1 h / 15 min. This migration closes
-- that gap in two places:
--   1. an AFTER DELETE trigger removes the session's pending jobs immediately;
--   2. the service-role dispatcher cancels any job whose source session no longer exists or is no
--      longer scheduled/live, so an orphan that predates the trigger can never notify.
--
-- Additive only. No client grant changes; the dispatcher stays service-role only.

-- 1. Delete trigger: clear pending reminders for a deleted session.
create or replace function private.cleanup_event_notification_jobs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.scheduled_notification_jobs
   where source_type = 'event'
     and source_id = old.id
     and status = 'pending';
  return old;
end;
$$;

revoke all on function private.cleanup_event_notification_jobs() from public;

drop trigger if exists events_cleanup_notifications on public.events;
create trigger events_cleanup_notifications
  after delete on public.events
  for each row execute function private.cleanup_event_notification_jobs();

-- 2. Dispatcher guard: cancel a due job when its session is gone, cancelled or completed.
create or replace function public.dispatch_due_notification_jobs(p_limit integer default 25)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.scheduled_notification_jobs;
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_emitted integer := 0;
begin
  for v_job in
    select * from private.scheduled_notification_jobs
     where status = 'pending' and scheduled_for <= now()
     order by scheduled_for asc
     limit v_limit
     for update skip locked
  loop
    -- A reminder is only valid while its session still exists and is scheduled or live.
    if v_job.source_type = 'event' then
      if not exists (
        select 1 from public.events e
         where e.id = v_job.source_id
           and e.status in ('scheduled', 'live')
      ) then
        update private.scheduled_notification_jobs
           set status = 'cancelled', updated_at = now()
         where id = v_job.id;
        continue;
      end if;
    end if;

    begin
      perform private.emit_notification(
        v_job.recipient_id, v_job.notification_type, v_job.title, v_job.body,
        v_job.href, 'job:' || v_job.id::text, v_job.category);

      update private.scheduled_notification_jobs
         set status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = null,
             updated_at = now()
       where id = v_job.id;
      v_emitted := v_emitted + 1;
    exception when others then
      -- Attempts are bounded so a permanently failing job stops and is logged rather than retried
      -- forever. The transaction that emitted the notification already committed per-job.
      update private.scheduled_notification_jobs
         set attempts = attempts + 1,
             status = case when attempts + 1 >= 5 then 'failed' else 'pending' end,
             last_error = left(sqlstate, 120),
             updated_at = now()
       where id = v_job.id;
    end;
  end loop;

  return jsonb_build_object('ok', true, 'processed', v_emitted);
end;
$$;

revoke all on function public.dispatch_due_notification_jobs(integer) from public;
grant execute on function public.dispatch_due_notification_jobs(integer) to service_role;