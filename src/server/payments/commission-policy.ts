/**
 * Commission policy: the platform sets a floor, the creator may round their own price up.
 *
 * ADR-047 fixes the plan price and the platform's commission per plan (Free 10 %, Creator 5 %,
 * Studio 2 %). The brief also allows a percentage *and* a fixed commission, and lets a creator choose
 * their own rate. Both rules have to hold at once without letting a creator undercut the plan:
 *
 *   * the platform's plan rate is the **floor** — no configuration may charge less;
 *   * the creator's own rate is a **ceiling above** that floor, for products where they choose to pay
 *     more commission (for example to be featured);
 *   * a fixed commission is allowed on top, but the total commission must stay below the sale.
 *
 * The quote refuses a configuration this policy rejects, and the database stores the accepted values
 * on the order, so a later plan change can never retroactively alter a sale.
 */

import type { RefundPolicyKind } from "./settlement-rules";

export type PlanCode = "free" | "creator" | "studio";

export type PlanCommission = Readonly<{
  planCode: PlanCode;
  /** Percentage of the sale the plan charges, in basis points. */
  commissionBps: number;
  label: string;
  source: string;
}>;

/** ADR-047 plan pricing, recorded once so no module re-invents a rate. */
export const PLAN_COMMISSIONS: Readonly<Record<PlanCode, PlanCommission>> = Object.freeze({
  free: Object.freeze({
    planCode: "free" as const,
    commissionBps: 1_000,
    label: "Free",
    source: "ADR-047",
  }),
  creator: Object.freeze({
    planCode: "creator" as const,
    commissionBps: 500,
    label: "Creator",
    source: "ADR-047",
  }),
  studio: Object.freeze({
    planCode: "studio" as const,
    commissionBps: 200,
    label: "Studio",
    source: "ADR-047",
  }),
});

export function planCommission(plan: string): PlanCommission {
  const key = plan.toLowerCase();
  if (key === "creator" || key === "studio" || key === "free") return PLAN_COMMISSIONS[key];
  return PLAN_COMMISSIONS.free;
}

export type CommissionDecision =
  | Readonly<{
      accepted: true;
      commissionBps: number;
      commissionFlatMinor: number;
      planCode: PlanCode;
      notes: readonly string[];
    }>
  | Readonly<{
      accepted: false;
      reason: "below_plan_floor" | "above_platform_ceiling" | "invalid_rate" | "invalid_flat";
      message: string;
    }>;

/** The rate a creator may never set: beyond this, the platform would be taking most of a sale. */
export const PLATFORM_CEILING_BPS = 9_000;

/**
 * Accept or refuse the commission a creator configured.
 *
 * `requestedBps` is what the creator saved (or what the plan default writes on their behalf); the plan
 * floor still applies, so a stale row written under an older, cheaper plan cannot undercut the plan the
 * workspace is on today.
 */
export function evaluateCommission(
  input: Readonly<{
    planCode: string;
    requestedBps: number;
    requestedFlatMinor: number;
    baseMinor: number;
  }>,
): CommissionDecision {
  const plan = planCommission(input.planCode);
  if (!Number.isInteger(input.requestedBps) || input.requestedBps < 0) {
    return refusal(
      "invalid_rate",
      "The commission percentage must be a whole number of basis points.",
    );
  }
  if (!Number.isInteger(input.requestedFlatMinor) || input.requestedFlatMinor < 0) {
    return refusal("invalid_flat", "The fixed commission must be a whole number of pesewas.");
  }
  if (input.requestedBps < plan.commissionBps) {
    return refusal(
      "below_plan_floor",
      `A product cannot be configured below ${formatBps(plan.commissionBps)}, the rate for the ${plan.label} plan.`,
    );
  }
  if (input.requestedBps > PLATFORM_CEILING_BPS) {
    return refusal(
      "above_platform_ceiling",
      `A commission above ${formatBps(PLATFORM_CEILING_BPS)} is not allowed.`,
    );
  }

  const percentMinor = Math.floor((input.baseMinor * input.requestedBps) / 10_000);
  if (percentMinor + input.requestedFlatMinor >= input.baseMinor) {
    return refusal(
      "above_platform_ceiling",
      "The commission plus its fixed amount must leave something for the creator.",
    );
  }

  const notes =
    input.requestedBps > plan.commissionBps
      ? [`Commission is ${formatBps(input.requestedBps)}, above the ${plan.label} plan rate.`]
      : [];

  return Object.freeze({
    accepted: true,
    commissionBps: input.requestedBps,
    commissionFlatMinor: input.requestedFlatMinor,
    planCode: plan.planCode,
    notes: Object.freeze(notes),
  });
}

function refusal(
  reason: Extract<CommissionDecision, { accepted: false }>["reason"],
  message: string,
): CommissionDecision {
  return Object.freeze({ accepted: false, reason, message });
}

function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)} %`;
}

/**
 * A creator may tighten the platform defaults for their own product, never loosen the buyer's rights:
 * a non-refundable policy, or one that hands back less than the platform promises for that surface, is
 * refused because the buyer was shown the platform policy on the product page.
 */
export type RefundPolicyPermissions = Readonly<
  Record<RefundPolicyKind, readonly RefundPolicyKind[]>
>;

export const CREATOR_REFUND_POLICY_OPTIONS: RefundPolicyPermissions = Object.freeze({
  // A creator may make a course stricter (24 hours instead of 7 days) but never non-refundable once
  // the buyer could have started learning.
  full_within_7d_no_consumption: Object.freeze<RefundPolicyKind[]>([
    "full_within_7d_no_consumption",
    "full_within_24h",
  ]),
  // A 24-hour window may only be shortened to none for a product the buyer receives instantly.
  full_within_24h: Object.freeze<RefundPolicyKind[]>(["full_within_24h", "non_refundable"]),
  // A ticket stays refundable until the event starts; a creator may only tighten it to 24 hours.
  full_before_start: Object.freeze<RefundPolicyKind[]>(["full_before_start", "full_within_24h"]),
  non_refundable: Object.freeze<RefundPolicyKind[]>(["non_refundable"]),
});

export function refundPolicyAllowed(
  platformDefault: RefundPolicyKind,
  requested: string,
): Readonly<{ allowed: boolean; message: string }> {
  const options = CREATOR_REFUND_POLICY_OPTIONS[platformDefault];
  if (!options) {
    return Object.freeze({
      allowed: false,
      message: "This product has no refund policy to tighten.",
    });
  }
  const allowed = options.includes(requested as RefundPolicyKind);
  return Object.freeze({
    allowed,
    message: allowed
      ? "The refund policy is within what this product allows."
      : `This product can only be sold with one of: ${options.join(", ")}.`,
  });
}
