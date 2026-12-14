import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  membershipDecisionSchema,
  membershipRequestListSchema,
  membershipRequestSchema,
  myMembershipResultSchema,
} from "../../src/features/community/contracts";

const here = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION = readFileSync(
  path.resolve(here, "../../supabase/migrations/20261214150000_mvp_0035_membership_requests.sql"),
  "utf8",
).replaceAll("\r\n", "\n");

const COMMUNITY_ID = "11111111-1111-4111-8111-111111111111";
const MEMBERSHIP_ID = "22222222-2222-4222-8222-222222222222";

describe("membership request contracts", () => {
  test("accepts a request with answers and a bounded message", () => {
    const parsed = membershipRequestSchema.parse({
      communityId: COMMUNITY_ID,
      answers: { "33333333-3333-4333-8333-333333333333": "I build agents" },
      message: "Please let me in",
    });
    expect(parsed.answers).toEqual({ "33333333-3333-4333-8333-333333333333": "I build agents" });
  });

  test("rejects an over-long message and a malformed community id", () => {
    expect(
      membershipRequestSchema.safeParse({ communityId: COMMUNITY_ID, message: "x".repeat(1001) })
        .success,
    ).toBe(false);
    expect(membershipRequestSchema.safeParse({ communityId: "not-a-uuid" }).success).toBe(false);
  });

  test("requires an explicit approve boolean on a decision", () => {
    expect(membershipDecisionSchema.parse({ membershipId: MEMBERSHIP_ID, approve: true })).toEqual({
      membershipId: MEMBERSHIP_ID,
      approve: true,
    });
    expect(
      membershipDecisionSchema.safeParse({ membershipId: MEMBERSHIP_ID, approve: "yes" }).success,
    ).toBe(false);
  });

  test("parses the membership-status and request-list payloads", () => {
    expect(myMembershipResultSchema.parse({ ok: true, status: "pending" })).toMatchObject({
      status: "pending",
    });
    expect(myMembershipResultSchema.parse({ ok: true, status: null }).status).toBeNull();
    expect(myMembershipResultSchema.safeParse({ ok: true, status: "owner" }).success).toBe(false);

    const list = membershipRequestListSchema.parse({
      ok: true,
      requests: [
        {
          id: MEMBERSHIP_ID,
          userId: COMMUNITY_ID,
          displayName: "Ama",
          handle: "ama",
          avatarUrl: null,
          message: null,
          requestedAt: "2026-12-14T10:00:00.000Z",
          answers: [{ questionId: COMMUNITY_ID, prompt: "Why?", answer: "To learn" }],
        },
      ],
    });
    expect(list.requests[0]?.answers[0]?.prompt).toBe("Why?");
  });
});

describe("membership requests migration contract (static)", () => {
  test("adds a pending status and relaxes the joined_at rule for it", () => {
    expect(MIGRATION).toContain(
      "check (status in ('active', 'invited', 'pending', 'paused', 'banned', 'left'))",
    );
    expect(MIGRATION).toContain(
      "check (status in ('invited', 'pending') or joined_at is not null)",
    );
    expect(MIGRATION).toContain("add column if not exists request_message text");
    expect(MIGRATION).toContain("add column if not exists requested_at timestamptz");
    expect(MIGRATION).toContain("add column if not exists decided_by uuid");
  });

  test("defines one caller-bound command each, manager-scoped and audited", () => {
    for (const fn of [
      "public.request_community_membership",
      "public.get_my_community_membership",
      "public.creator_list_membership_requests",
      "public.creator_decide_membership_request",
    ]) {
      expect(MIGRATION).toContain(`create or replace function ${fn}`);
    }
    expect(MIGRATION).toContain("security definer");
    expect(MIGRATION).toContain("set search_path = ''");
    expect(MIGRATION).toContain("if not private.can_moderate_community(v_row.community_id) then");
    expect(MIGRATION).toContain("'community.membership_requested'");
    expect(MIGRATION).toContain("'community.membership_approved'");
    expect(MIGRATION).toContain("'community.membership_rejected'");
  });

  test("grants execution to authenticated only and never to anon", () => {
    expect(MIGRATION).toMatch(
      /grant execute on function public\.request_community_membership\(uuid, jsonb, text, uuid\) to authenticated;/,
    );
    expect(MIGRATION).toMatch(
      /grant execute on function public\.creator_decide_membership_request\(uuid, boolean, uuid\) to authenticated;/,
    );
    expect(MIGRATION).not.toMatch(/grant[^;]*\bto\s+anon/i);
  });

  test("notifies the requester and the managers through the shared emitter", () => {
    expect(MIGRATION).toContain("private.emit_notification");
    expect(MIGRATION).toContain("'membership_approved'");
    expect(MIGRATION).toContain("'membership_rejected'");
    expect(MIGRATION).toContain("'membership_request'");
    expect(MIGRATION).toContain("create trigger community_memberships_notify_request");
  });

  test("does not widen the active-only membership helpers", () => {
    // Pending must never be treated as active; the helpers still require status = 'active'.
    expect(MIGRATION).not.toContain("is_community_member");
  });

  test("the request trigger never references OLD on INSERT", () => {
    expect(MIGRATION).not.toMatch(/tg_op = 'UPDATE' and old\./);
    expect(MIGRATION).toContain("if tg_op = 'UPDATE' then");
  });
});
