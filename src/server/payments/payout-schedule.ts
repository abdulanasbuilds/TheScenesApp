/**
 * Payout scheduling: when a creator's withdrawable balance is paid, and how often.
 *
 * The platform pays creators **automatically**, and a creator may choose the cadence. A schedule never
 * moves money by itself: it produces a *run instruction* that the payout service executes, so the
 * decision (who is due) stays testable without a database or a provider.
 *
 * Rules encoded here:
 *   * Daily, weekly, monthly and manual. Monthly means "the same day each month", clamped to the last
 *     day of a shorter month, not "every 30 days".
 *   * A run is idempotent per `(schedule, window)`. Running the daily job twice on the same day must
 *     produce the same window id and send money once.
 *   * A hold (restriction, open dispute, unverified destination) blocks a run without consuming it.
 *   * Money below the effective minimum waits instead of being sent, and is reported, not dropped.
 */

import { SettlementError, effectiveWithdrawalMinimum } from "./settlement-engine";

export type PayoutCadence = "daily" | "weekly" | "monthly" | "manual";

export type PayoutSchedule = Readonly<{
  scheduleId: string;
  workspaceId: string;
  cadence: PayoutCadence;
  /** 1 (Monday) … 7 (Sunday), for weekly cadences. ISO weekday numbering. */
  weekday: number | null;
  /** 1 … 28, for monthly cadences. Clamped for shorter months by `windowIdFor`. */
  dayOfMonth: number | null;
  destination: Readonly<{ kind: "bank" | "mobile_money"; verified: boolean }>;
  requiresAdminApproval: boolean;
  platformMinimumMinor: number;
  providerMinimumMinor: number;
  /** Times a failed transfer may be retried automatically before the schedule pauses. */
  maxAttempts: number;
  active: boolean;
  lastRunAt: string | null;
}>;

export type ScheduleRunRefusal =
  | "inactive"
  | "already_ran"
  | "not_due"
  | "destination_unverified"
  | "blocked_by_restriction"
  | "blocked_by_dispute"
  | "awaiting_admin_approval"
  | "below_minimum"
  | "attempts_exhausted";

export type ScheduleDecision =
  | Readonly<{ run: true; windowId: string }>
  | Readonly<{ run: false; reason: ScheduleRunRefusal; nextEligibleAt: string | null }>;

/**
 * Validate a schedule as a creator may configure it. Cadence-specific fields are required and unused
 * fields are rejected rather than silently ignored, so a misconfigured schedule cannot look fine while
 * behaving differently from what the creator chose.
 */
export function validateSchedule(schedule: PayoutSchedule): void {
  if (!schedule.scheduleId) throw new SettlementError("invalid_amount", "A schedule needs an id.");
  if (
    !Number.isInteger(schedule.maxAttempts) ||
    schedule.maxAttempts < 0 ||
    schedule.maxAttempts > 10
  ) {
    throw new SettlementError("invalid_amount", "maxAttempts must be between 0 and 10.");
  }
  switch (schedule.cadence) {
    case "daily":
      if (schedule.weekday !== null || schedule.dayOfMonth !== null) {
        throw new SettlementError(
          "invalid_amount",
          "A daily schedule takes no weekday or day of month.",
        );
      }
      return;
    case "weekly":
      if (
        schedule.weekday === null ||
        !Number.isInteger(schedule.weekday) ||
        schedule.weekday < 1 ||
        schedule.weekday > 7
      ) {
        throw new SettlementError(
          "invalid_amount",
          "A weekly schedule needs a weekday from 1 to 7.",
        );
      }
      if (schedule.dayOfMonth !== null) {
        throw new SettlementError("invalid_amount", "A weekly schedule takes no day of month.");
      }
      return;
    case "monthly":
      if (
        schedule.dayOfMonth === null ||
        !Number.isInteger(schedule.dayOfMonth) ||
        schedule.dayOfMonth < 1 ||
        schedule.dayOfMonth > 28
      ) {
        throw new SettlementError(
          "invalid_amount",
          "A monthly schedule needs a day from 1 to 28 so every month has it.",
        );
      }
      if (schedule.weekday !== null) {
        throw new SettlementError("invalid_amount", "A monthly schedule takes no weekday.");
      }
      return;
    case "manual":
      if (schedule.weekday !== null || schedule.dayOfMonth !== null) {
        throw new SettlementError(
          "invalid_amount",
          "A manual schedule takes no weekday or day of month.",
        );
      }
      return;
    default:
      throw new SettlementError(
        "invalid_amount",
        `Unknown payout cadence: ${String(schedule.cadence)}`,
      );
  }
}

/**
 * The idempotency key for a run.
 *
 * Daily: `daily:2027-01-04`. Weekly: `weekly:2027-W02` (ISO week). Monthly: `monthly:2027-01`.
 * Manual runs use the caller-supplied idempotency key so a double-tap cannot pay twice.
 */
export function windowIdFor(schedule: PayoutSchedule, now: Date): string {
  const year = now.getUTCFullYear();
  switch (schedule.cadence) {
    case "daily":
      return `daily:${isoDate(now)}`;
    case "weekly":
      return `weekly:${isoYearWeek(now)}`;
    case "monthly":
      return `monthly:${year}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    case "manual":
      return `manual:${isoDate(now)}`;
  }
}

/** Whether today is the day this schedule fires. Manual schedules are never "due" by calendar. */
export function isDueOn(schedule: PayoutSchedule, now: Date): boolean {
  switch (schedule.cadence) {
    case "daily":
      return true;
    case "weekly":
      return isoWeekday(now) === schedule.weekday;
    case "monthly":
      return (
        clampDayOfMonth(now.getUTCFullYear(), now.getUTCMonth(), schedule.dayOfMonth ?? 1) ===
        now.getUTCDate()
      );
    case "manual":
      return false;
  }
}

export type ScheduleDecisionInput = Readonly<{
  schedule: PayoutSchedule;
  now: Date;
  /** Available creator balance, already net of unsettled earnings and open payouts. */
  availableMinor: number;
  /** True when a ledger restriction is active for this workspace. */
  restricted: boolean;
  openDisputes: number;
  /** Manual trigger requested by the creator from the finance page. */
  manualRequest: boolean;
  /** Failed attempts on the current window. */
  failedAttempts: number;
  /** Set when the run must be approved by an admin (first payout, large amount, risk flag). */
  approvedByAdmin: boolean;
}>;

/**
 * Decide whether a schedule should send money right now.
 *
 * A refusal never mutates the schedule; the caller records the reason so the finance page can explain
 * "why hasn't my money arrived" in plain language.
 */
export function decideScheduleRun(input: ScheduleDecisionInput): ScheduleDecision {
  const { schedule, now } = input;
  validateSchedule(schedule);

  if (!schedule.active) return refusal("inactive", null);
  if (!schedule.destination.verified) return refusal("destination_unverified", null);
  if (input.restricted) return refusal("blocked_by_restriction", null);
  if (input.openDisputes > 0) return refusal("blocked_by_dispute", null);
  if (schedule.requiresAdminApproval && !input.approvedByAdmin) {
    return refusal("awaiting_admin_approval", null);
  }
  if (input.failedAttempts >= schedule.maxAttempts) return refusal("attempts_exhausted", null);

  if (input.manualRequest) {
    // Creator-triggered withdrawals have a request-scoped key and may be requested between scheduled
    // dates. The database still rejects duplicate request keys and any in-flight payout.
  } else if (schedule.cadence === "manual") {
    return refusal("not_due", null);
  } else if (!isDueOn(schedule, now)) {
    return refusal("not_due", nextDueAt(schedule, now));
  } else if (
    schedule.lastRunAt &&
    windowIdFor(schedule, new Date(schedule.lastRunAt)) === windowIdFor(schedule, now)
  ) {
    return refusal("already_ran", nextDueAt(schedule, now));
  }

  const minimum = effectiveWithdrawalMinimum({
    platformMinimumMinor: schedule.platformMinimumMinor,
    providerMinimumMinor: schedule.providerMinimumMinor,
  });
  if (input.availableMinor < minimum) return refusal("below_minimum", nextDueAt(schedule, now));

  return Object.freeze({ run: true, windowId: windowIdFor(schedule, now) });
}

const MAX_NEXT_DUE_SEARCH_DAYS = 62;

/** The next calendar moment this schedule would fire, for the finance page. */
export function nextDueAt(schedule: PayoutSchedule, now: Date): string | null {
  if (schedule.cadence === "manual") return null;
  const cursor = new Date(now.getTime());
  cursor.setUTCHours(0, 0, 0, 0);
  for (let day = 1; day <= MAX_NEXT_DUE_SEARCH_DAYS; day += 1) {
    const candidate = new Date(cursor.getTime() + day * 24 * 60 * 60 * 1000);
    if (isDueOn(schedule, candidate)) return candidate.toISOString();
  }
  return null;
}

function refusal(reason: ScheduleRunRefusal, nextEligibleAt: string | null): ScheduleDecision {
  return Object.freeze({ run: false, reason, nextEligibleAt });
}

/** A ledger restriction blocks withdrawals only when its scope covers payouts. */
export function restrictionBlocksPayout(scope: string): boolean {
  return scope === "payouts" || scope === "all";
}

/**
 * The hold that stops a payout regardless of cadence, in the same order as `decideScheduleRun`.
 * Returns null when no hold applies, so the caller can distinguish a hold from a schedule pause.
 */
export function payoutHoldRefusal(
  input: Readonly<{
    restrictionScopes: readonly string[];
    openDisputes: number;
    requiresAdminApproval: boolean;
  }>,
): "blocked_by_restriction" | "blocked_by_dispute" | "awaiting_admin_approval" | null {
  if (input.restrictionScopes.some(restrictionBlocksPayout)) return "blocked_by_restriction";
  if (input.openDisputes > 0) return "blocked_by_dispute";
  if (input.requiresAdminApproval) return "awaiting_admin_approval";
  return null;
}

/** Human-readable explanation for the creator finance page. No jargon, no internal codes. */
export function describeRefusal(reason: ScheduleRunRefusal): string {
  switch (reason) {
    case "inactive":
      return "Automatic payouts are switched off for this account.";
    case "already_ran":
      return "This period has already been paid out.";
    case "not_due":
      return "Your next payout date has not arrived yet.";
    case "destination_unverified":
      return "Confirm your bank or mobile-money account before money can be sent.";
    case "blocked_by_restriction":
      return "Payouts are paused while our team reviews some activity on your account.";
    case "blocked_by_dispute":
      return "A payment on your account is under review, so payouts are paused.";
    case "awaiting_admin_approval":
      return "This payout needs a quick approval from our team before it is sent.";
    case "below_minimum":
      return "Your available balance is below the minimum payout amount.";
    case "attempts_exhausted":
      return "We paused this payout after several failed attempts. Check your payout details.";
  }
}

export function isoDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** ISO-8601 weekday: 1 = Monday … 7 = Sunday. */
export function isoWeekday(now: Date): number {
  return now.getUTCDay() === 0 ? 7 : now.getUTCDay();
}

/** ISO-8601 week number, `2027-W02`. Matches what a weekly schedule means to a person. */
export function isoYearWeek(now: Date): string {
  const date = new Date(now.getTime());
  date.setUTCHours(0, 0, 0, 0);
  // ISO weeks belong to the year of their Thursday.
  const thursday = new Date(date.getTime());
  thursday.setUTCDate(date.getUTCDate() + 4 - isoWeekday(date));
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** The given day of the month, clamped to the month's last day. */
export function clampDayOfMonth(year: number, monthIndex: number, day: number): number {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Math.min(day, lastDay);
}
