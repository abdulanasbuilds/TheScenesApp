import { describe, expect, test } from "bun:test";
import {
  clampDayOfMonth,
  decideScheduleRun,
  describeRefusal,
  isDueOn,
  isoYearWeek,
  nextDueAt,
  payoutHoldRefusal,
  restrictionBlocksPayout,
  validateSchedule,
  type PayoutCadence,
  type PayoutSchedule,
} from "../../src/server/payments/payout-schedule";

const WORKSPACE = "3f2a6f36-4a3e-4b8f-8a57-9d2f1c6b0a11";

function schedule(overrides: Partial<PayoutSchedule> & { cadence: PayoutCadence }): PayoutSchedule {
  const { cadence, ...rest } = overrides;
  return {
    scheduleId: "schedule-1",
    workspaceId: WORKSPACE,
    cadence,
    weekday: null,
    dayOfMonth: null,
    destination: { kind: "mobile_money", verified: true },
    requiresAdminApproval: false,
    platformMinimumMinor: 2_000,
    providerMinimumMinor: 100,
    maxAttempts: 2,
    active: true,
    lastRunAt: null,
    ...rest,
  };
}

const MONDAY_NOON = new Date("2027-01-04T12:00:00.000Z"); // a Monday, ISO week 1.

describe("schedule validation", () => {
  test("each cadence requires only its own fields", () => {
    expect(() => validateSchedule(schedule({ cadence: "daily" }))).not.toThrow();
    expect(() => validateSchedule(schedule({ cadence: "weekly", weekday: 1 }))).not.toThrow();
    expect(() => validateSchedule(schedule({ cadence: "monthly", dayOfMonth: 4 }))).not.toThrow();
    expect(() => validateSchedule(schedule({ cadence: "manual" }))).not.toThrow();
  });

  test("rejects a weekly schedule without a weekday and a monthly one past the 28th", () => {
    expect(() => validateSchedule(schedule({ cadence: "weekly" }))).toThrow();
    expect(() => validateSchedule(schedule({ cadence: "monthly", dayOfMonth: 31 }))).toThrow();
  });

  test("rejects a daily schedule that also sets a weekday", () => {
    expect(() => validateSchedule(schedule({ cadence: "daily", weekday: 2 }))).toThrow();
  });
});

describe("calendar arithmetic", () => {
  test("ISO week numbering matches the calendar", () => {
    expect(isoYearWeek(MONDAY_NOON)).toBe("2027-W01");
    // 2027-01-01 was a Friday and belongs to ISO week 53 of 2026.
    expect(isoYearWeek(new Date("2027-01-01T00:00:00.000Z"))).toBe("2026-W53");
  });

  test("monthly days are clamped to shorter months", () => {
    expect(clampDayOfMonth(2027, 1, 28)).toBe(28); // February 2027 has 28 days
    expect(clampDayOfMonth(2028, 1, 28)).toBe(28); // leap year, still 28
    expect(clampDayOfMonth(2027, 0, 28)).toBe(28);
  });

  test("due days follow the cadence", () => {
    expect(isDueOn(schedule({ cadence: "daily" }), MONDAY_NOON)).toBe(true);
    expect(isDueOn(schedule({ cadence: "weekly", weekday: 1 }), MONDAY_NOON)).toBe(true);
    expect(isDueOn(schedule({ cadence: "weekly", weekday: 5 }), MONDAY_NOON)).toBe(false);
    expect(isDueOn(schedule({ cadence: "monthly", dayOfMonth: 4 }), MONDAY_NOON)).toBe(true);
    expect(isDueOn(schedule({ cadence: "manual" }), MONDAY_NOON)).toBe(false);
  });

  test("next due date is the following occurrence, never today", () => {
    const weekly = schedule({ cadence: "weekly", weekday: 1 });
    const next = nextDueAt(weekly, MONDAY_NOON);
    expect(next).toBe("2027-01-11T00:00:00.000Z");
    expect(nextDueAt(schedule({ cadence: "manual" }), MONDAY_NOON)).toBeNull();
  });
});

describe("should this schedule send money now", () => {
  const dueSchedule = schedule({ cadence: "daily" });

  test("runs when due, verified, unrestricted and above the minimum", () => {
    const decision = decideScheduleRun({
      schedule: dueSchedule,
      now: MONDAY_NOON,
      availableMinor: 50_000,
      restricted: false,
      openDisputes: 0,
      manualRequest: false,
      failedAttempts: 0,
      approvedByAdmin: true,
    });
    expect(decision).toEqual({ run: true, windowId: "daily:2027-01-04" });
  });

  test("never pays twice in the same window", () => {
    const decision = decideScheduleRun({
      schedule: { ...dueSchedule, lastRunAt: "2027-01-04T09:00:00.000Z" },
      now: MONDAY_NOON,
      availableMinor: 50_000,
      restricted: false,
      openDisputes: 0,
      manualRequest: false,
      failedAttempts: 0,
      approvedByAdmin: true,
    });
    expect(decision).toMatchObject({ run: false, reason: "already_ran" });
  });

  test("waits for the next window on a non-due day", () => {
    const decision = decideScheduleRun({
      schedule: schedule({ cadence: "weekly", weekday: 3 }),
      now: MONDAY_NOON,
      availableMinor: 50_000,
      restricted: false,
      openDisputes: 0,
      manualRequest: false,
      failedAttempts: 0,
      approvedByAdmin: true,
    });
    expect(decision).toMatchObject({
      run: false,
      reason: "not_due",
      nextEligibleAt: "2027-01-06T00:00:00.000Z",
    });
  });

  test("every blocking condition refuses instead of paying", () => {
    const baseInput = {
      schedule: dueSchedule,
      now: MONDAY_NOON,
      availableMinor: 50_000,
      restricted: false,
      openDisputes: 0,
      manualRequest: false,
      failedAttempts: 0,
      approvedByAdmin: true,
    };
    expect(decideScheduleRun({ ...baseInput, restricted: true })).toMatchObject({
      reason: "blocked_by_restriction",
    });
    expect(decideScheduleRun({ ...baseInput, openDisputes: 1 })).toMatchObject({
      reason: "blocked_by_dispute",
    });
    expect(
      decideScheduleRun({
        ...baseInput,
        schedule: { ...dueSchedule, destination: { kind: "bank", verified: false } },
      }),
    ).toMatchObject({ reason: "destination_unverified" });
    expect(
      decideScheduleRun({ ...baseInput, schedule: { ...dueSchedule, active: false } }),
    ).toMatchObject({ reason: "inactive" });
    expect(
      decideScheduleRun({
        ...baseInput,
        schedule: { ...dueSchedule, requiresAdminApproval: true },
        approvedByAdmin: false,
      }),
    ).toMatchObject({ reason: "awaiting_admin_approval" });
    expect(decideScheduleRun({ ...baseInput, failedAttempts: 2 })).toMatchObject({
      reason: "attempts_exhausted",
    });
  });

  test("the higher of the platform and provider minimum wins", () => {
    const decision = decideScheduleRun({
      schedule: schedule({
        cadence: "daily",
        platformMinimumMinor: 2_000,
        providerMinimumMinor: 100,
      }),
      now: MONDAY_NOON,
      availableMinor: 1_999,
      restricted: false,
      openDisputes: 0,
      manualRequest: false,
      failedAttempts: 0,
      approvedByAdmin: true,
    });
    expect(decision).toMatchObject({ run: false, reason: "below_minimum" });

    const providerHigher = decideScheduleRun({
      schedule: schedule({
        cadence: "daily",
        platformMinimumMinor: 100,
        providerMinimumMinor: 5_000,
      }),
      now: MONDAY_NOON,
      availableMinor: 4_999,
      restricted: false,
      openDisputes: 0,
      manualRequest: false,
      failedAttempts: 0,
      approvedByAdmin: true,
    });
    expect(providerHigher).toMatchObject({ run: false, reason: "below_minimum" });
  });

  test("a manual schedule only runs when the creator asks", () => {
    const manual = schedule({ cadence: "manual" });
    const input = {
      schedule: manual,
      now: MONDAY_NOON,
      availableMinor: 50_000,
      restricted: false,
      openDisputes: 0,
      failedAttempts: 0,
      approvedByAdmin: true,
    };
    expect(decideScheduleRun({ ...input, manualRequest: false })).toMatchObject({
      run: false,
      reason: "not_due",
    });
    expect(decideScheduleRun({ ...input, manualRequest: true })).toMatchObject({
      run: true,
      windowId: "manual:2027-01-04",
    });
  });

  test("a checkout or refunds restriction does not block a payout", () => {
    expect(restrictionBlocksPayout("checkout")).toBe(false);
    expect(restrictionBlocksPayout("refunds")).toBe(false);
    expect(restrictionBlocksPayout("payouts")).toBe(true);
    expect(restrictionBlocksPayout("all")).toBe(true);
  });

  test("a payout hold follows the decision order: restriction, dispute, admin approval", () => {
    const base = {
      restrictionScopes: [] as string[],
      openDisputes: 0,
      requiresAdminApproval: false,
    };
    expect(payoutHoldRefusal(base)).toBeNull();
    expect(payoutHoldRefusal({ ...base, restrictionScopes: ["checkout"] })).toBeNull();
    expect(
      payoutHoldRefusal({
        ...base,
        restrictionScopes: ["checkout", "payouts"],
        openDisputes: 2,
        requiresAdminApproval: true,
      }),
    ).toBe("blocked_by_restriction");
    expect(payoutHoldRefusal({ ...base, openDisputes: 1, requiresAdminApproval: true })).toBe(
      "blocked_by_dispute",
    );
    expect(payoutHoldRefusal({ ...base, requiresAdminApproval: true })).toBe(
      "awaiting_admin_approval",
    );
  });

  test("every refusal has a plain-English explanation", () => {
    const reasons = [
      "inactive",
      "already_ran",
      "not_due",
      "destination_unverified",
      "blocked_by_restriction",
      "blocked_by_dispute",
      "awaiting_admin_approval",
      "below_minimum",
      "attempts_exhausted",
    ] as const;
    for (const reason of reasons) {
      const text = describeRefusal(reason);
      expect(text.length).toBeGreaterThan(20);
      expect(text.endsWith(".")).toBe(true);
    }
  });
});
