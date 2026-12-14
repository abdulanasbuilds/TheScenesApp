import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  EVENT_PROVIDER_LABELS,
  SELECTABLE_EVENT_PROVIDERS,
  connectedEventSchema,
  liveSessionSaveSchema,
} from "../../src/features/events/contracts";
import {
  NOTIFICATION_CATEGORY_BY_TYPE,
  NOTIFICATION_TYPES,
  notificationHrefSchema,
} from "../../src/features/notifications/contracts";
import { dispatchDueNotificationJobs } from "../../src/server/push/push-dispatcher.worker";

const here = path.dirname(fileURLToPath(import.meta.url));
const readMigration = (name: string) =>
  readFileSync(path.resolve(here, "../../supabase/migrations", name), "utf8").replaceAll(
    "\r\n",
    "\n",
  );

const liveSessions = readMigration("20261214120000_mvp_0032_live_sessions.sql");
const scheduled = readMigration("20261214130000_mvp_0033_scheduled_notifications.sql");
const deleteReminders = readMigration("20261214190000_mvp_0039_event_delete_reminders.sql");

describe("live session contracts", () => {
  test("accepts a fully specified external session and applies safe defaults", () => {
    const parsed = liveSessionSaveSchema.parse({
      communityId: "11111111-1111-4111-8111-111111111111",
      title: "Weekly teardown",
      description: "Bring one thing you shipped.",
      kind: "live",
      provider: "zoom",
      meetingUrl: "https://zoom.us/j/123456789",
      startAt: "2026-12-20T17:00:00.000Z",
    });
    expect(parsed.sessionId).toBeNull();
    expect(parsed.status).toBe("draft");
    expect(parsed.visibility).toBe("members");
    expect(parsed.membersOnly).toBe(true);
    expect(parsed.reminderOffsets).toEqual([1440, 60, 15]);
  });

  test("rejects unknown providers, statuses and oversized reminder lists", () => {
    const base = {
      communityId: "11111111-1111-4111-8111-111111111111",
      title: "Session",
      startAt: "2026-12-20T17:00:00.000Z",
    };
    expect(liveSessionSaveSchema.safeParse({ ...base, provider: "webex" }).success).toBe(false);
    expect(liveSessionSaveSchema.safeParse({ ...base, status: "published" }).success).toBe(false);
    expect(
      liveSessionSaveSchema.safeParse({ ...base, reminderOffsets: [1, 2, 3, 4, 5, 6] }).success,
    ).toBe(false);
    expect(liveSessionSaveSchema.safeParse({ ...base, reminderOffsets: [0] }).success).toBe(false);
  });

  test("exposes the supported providers but hides native as selectable", () => {
    expect(SELECTABLE_EVENT_PROVIDERS).toEqual([
      "zoom",
      "google_meet",
      "youtube_live",
      "microsoft_teams",
      "external",
    ]);
    expect(SELECTABLE_EVENT_PROVIDERS).not.toContain("native");
    expect(EVENT_PROVIDER_LABELS.native).toContain("not available");
    for (const provider of SELECTABLE_EVENT_PROVIDERS) {
      expect(EVENT_PROVIDER_LABELS[provider].length).toBeGreaterThan(0);
    }
  });

  test("parses connected events that predate the live-session columns", () => {
    const parsed = connectedEventSchema.parse({
      id: "11111111-1111-4111-8111-111111111111",
      communityId: "22222222-2222-4222-8222-222222222222",
      slug: "weekly-teardown",
      title: "Weekly teardown",
      description: "",
      location: null,
      meetingUrl: null,
      startAt: "2026-12-20T17:00:00.000Z",
      endAt: null,
      timezone: "UTC",
      kind: "live",
      capacity: null,
      recurrence: null,
      reminderEnabled: false,
      status: "scheduled",
      accentHue: 232,
      hostId: null,
      hostName: null,
      hostHandle: null,
      going: 0,
      interested: 0,
      me: null,
    });
    expect(parsed.provider).toBe("external");
    expect(parsed.visibility).toBe("public");
    expect(parsed.membersOnly).toBe(false);
    expect(parsed.reminderOffsets).toEqual([]);
  });
});

describe("notification vocabulary", () => {
  test("labels every type with a category", () => {
    for (const type of NOTIFICATION_TYPES) {
      expect(["community", "learning", "product", "account"]).toContain(
        NOTIFICATION_CATEGORY_BY_TYPE[type],
      );
    }
    expect(NOTIFICATION_TYPES.includes("session_reminder")).toBe(true);
    expect(NOTIFICATION_TYPES.includes("new_comment")).toBe(true);
    expect(NOTIFICATION_TYPES.includes("course_published")).toBe(true);
  });

  test("allows the member session, calendar and directory routes and still rejects bad hrefs", () => {
    for (const href of [
      "/c/ai-builders-guild",
      "/c/ai-builders-guild/calendar",
      "/c/ai-builders-guild/members",
      "/c/ai-builders-guild/events/22222222-2222-4222-8222-222222222222",
      "/c/ai-builders-guild/classroom/ship-your-first-ai-agent",
      "/explore",
      "/dashboard/community",
    ]) {
      expect(notificationHrefSchema.safeParse(href).success).toBe(true);
    }
    for (const href of [
      "https://evil.example/steal",
      "/c/UPPER/case/events/1",
      "/c/ai-builders-guild/classroom",
      "/c/ai-builders-guild/events/NOT_A_SLUG",
      "/admin",
    ]) {
      expect(notificationHrefSchema.safeParse(href).success).toBe(false);
    }
  });
});

describe("live session + reminder migration contract (static)", () => {
  test("extends the events table with the provider/visibility columns and a wider lifecycle", () => {
    expect(liveSessions).toContain(
      "add column if not exists provider text not null default 'external'",
    );
    expect(liveSessions).toContain(
      "add column if not exists visibility text not null default 'public'",
    );
    expect(liveSessions).toContain(
      "add column if not exists reminder_offsets integer[] not null default '{1440,60,15}'",
    );
    expect(liveSessions).toContain(
      "check (status in ('draft', 'scheduled', 'live', 'cancelled', 'completed'))",
    );
    expect(liveSessions).toContain(
      "check (provider in ('native', 'zoom', 'google_meet', 'youtube_live', 'microsoft_teams', 'external'))",
    );
  });

  test("defines caller-bound commands granted only to authenticated callers", () => {
    for (const fn of [
      "public.creator_save_live_session",
      "public.creator_set_live_session_status",
      "public.creator_delete_live_session",
      "public.creator_update_community_rules",
    ]) {
      expect(liveSessions).toContain(`create or replace function ${fn}`);
    }
    expect(liveSessions).toContain("security definer");
    expect(liveSessions).toContain("set search_path = ''");
    expect(liveSessions).toContain("if not private.can_moderate_community(p_community_id) then");
    expect(liveSessions).not.toMatch(
      /grant execute on function public\.creator_save_live_session[^;]*to anon/i,
    );
  });

  test("public events never expose the meeting link and skip members-only sessions", () => {
    const publicFn = liveSessions.slice(
      liveSessions.indexOf("create or replace function public.community_public_events"),
    );
    const body = publicFn.slice(0, publicFn.indexOf("end;\n$$;"));
    expect(body).toContain("visibility = 'public'");
    expect(body).toContain("private.event_json(e, null, false)");
    expect(body).toContain("visibility = 'public'");
  });

  test("adds the reminder queue with idempotency and timezone-safe scheduling", () => {
    expect(scheduled).toContain("create table private.scheduled_notification_jobs");
    expect(scheduled).toContain("create unique index scheduled_notification_jobs_dedupe_key");
    expect(scheduled).toContain("where status = 'pending'");
    expect(scheduled).toContain("make_interval(mins => v_offset)");
    expect(scheduled).toContain("on conflict (dedupe_key) do nothing");
  });

  test("rescheduling and cancelling invalidate pending reminders", () => {
    expect(scheduled).toContain(
      "delete from private.scheduled_notification_jobs\n   where source_type = 'event' and source_id = new.id and status = 'pending'",
    );
    expect(scheduled).toContain("'session-rescheduled:' || v_epoch::text");
    expect(scheduled).toContain("'session-cancelled:' || v_epoch::text");
  });

  test("the dispatcher is service-role only and marks jobs sent exactly once", () => {
    expect(scheduled).toContain(
      "grant execute on function public.dispatch_due_notification_jobs(integer) to service_role;",
    );
    expect(scheduled).toContain(
      "revoke all on function public.dispatch_due_notification_jobs(integer) from public;",
    );
    expect(scheduled).toContain("for update skip locked");
    expect(scheduled).toContain("set status = 'sent', sent_at = now()");
    expect(scheduled).toContain("'job:' || v_job.id::text");
  });

  test("notifications are preference-aware and never fail the business write", () => {
    expect(scheduled).toContain("private.notification_category_enabled");
    expect(scheduled).toContain("on conflict (user_id, dedupe_key) do nothing");
    expect(scheduled).toContain("exception when others then");
  });

  test("trigger bodies never reference OLD on INSERT", () => {
    // PL/pgSQL does not guarantee short-circuit AND, so `tg_op = 'UPDATE' and old.x` is unsafe on
    // INSERT. The triggers were written as nested checks instead.
    expect(scheduled).not.toMatch(/tg_op = 'UPDATE' and old\./);
    expect(scheduled).toContain("if tg_op = 'UPDATE' then");
  });

  test("dismiss is owner-only and no anon grant exists on the notification tables", () => {
    expect(scheduled).toContain("grant delete on public.notifications to authenticated;");
    expect(scheduled).toContain("create policy notifications_delete_own on public.notifications");
    expect(scheduled).not.toMatch(/grant[^;]*on public\.notifications[^;]*to anon/i);
  });

  test("deleting a session cancels its pending reminders and the dispatcher guards orphans", () => {
    expect(deleteReminders).toContain(
      "create or replace function private.cleanup_event_notification_jobs()",
    );
    expect(deleteReminders).toContain("after delete on public.events");
    expect(deleteReminders).toContain("and source_id = old.id");
    expect(deleteReminders).toContain("and status = 'pending'");
    expect(deleteReminders).toContain("and e.status in ('scheduled', 'live')");
    expect(deleteReminders).toContain("set status = 'cancelled', updated_at = now()");
    expect(deleteReminders).toContain(
      "grant execute on function public.dispatch_due_notification_jobs(integer) to service_role;",
    );
    expect(deleteReminders).not.toMatch(
      /grant execute on function public\.dispatch_due_notification_jobs[^;]*to (anon|authenticated)/i,
    );
  });
});

describe("reminder dispatcher worker", () => {
  test("does nothing and never throws when the service configuration is absent", async () => {
    expect(await dispatchDueNotificationJobs({})).toBe(0);
    expect(await dispatchDueNotificationJobs({ SUPABASE_URL: "https://example.supabase.co" })).toBe(
      0,
    );
  });
});
