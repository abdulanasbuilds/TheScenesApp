/**
 * Settlement rules: product-specific defaults and the pure decisions shared by the checkout quote, the
 * payout scheduler and the reconciliation engine.
 *
 * Nothing here touches the database or a provider. The defaults are the platform policy a creator may
 * tighten for their own product; the database stores the effective values per product so a change of
 * default never silently re-prices an existing product.
 */

import type { PaymentProductSurface } from "./payment-capabilities";

/** Refund and cancellation policy attached to a product. */
export type RefundPolicyKind =
  | "full_before_start"
  | "full_within_24h"
  | "full_within_7d_no_consumption"
  | "non_refundable";

export type RefundPolicy = Readonly<{
  kind: RefundPolicyKind;
  /** Customer-facing text rendered on the product page and the receipt. */
  summary: string;
}>;

export type PaymentProductKind =
  | "course"
  | "community_membership"
  | "digital_product"
  | "event_ticket"
  | "platform_membership";
/** The sales channels a product can be sold through, which decide the allowed payment channels. */
export type ProductSettlementDefaults = Readonly<{
  surface: PaymentProductSurface;
  refundPolicy: RefundPolicy;
  /** Days the creator payable stays unsettled before it becomes withdrawable. */
  holdingDays: number;
  /** Whether the buyer may pay in instalments (only for long, consumable programmes). */
  instalments: "none" | "two_equal";
  /** Days before the product starts after which a sale is closed, if any. */
  closesBeforeStartDays: number | null;
  /** Who pays the processor's transfer fee when earnings are withdrawn. */
  withdrawalFeeBearer: "creator" | "platform";
}>;

/**
 * Launch defaults per surface.
 *
 * A live event ticket must be refundable until it starts, a downloadable product refunds only while it
 * has not been downloaded, a course refunds in full before its first live session, and a community
 * membership is discretionary because seats are provisioned immediately.
 */
export const PRODUCT_SETTLEMENT_DEFAULTS: Readonly<
  Record<PaymentProductSurface, ProductSettlementDefaults>
> = Object.freeze({
  course: Object.freeze({
    surface: "course",
    refundPolicy: Object.freeze({
      kind: "full_within_7d_no_consumption",
      summary: "Full refund within 7 days if you have not started the course.",
    }),
    holdingDays: 7,
    instalments: "two_equal",
    closesBeforeStartDays: null,
    withdrawalFeeBearer: "creator",
  }),
  community_membership: Object.freeze({
    surface: "community_membership",
    refundPolicy: Object.freeze({
      kind: "full_within_24h",
      summary: "Full refund within 24 hours, before you join the community.",
    }),
    holdingDays: 14,
    instalments: "none",
    closesBeforeStartDays: null,
    withdrawalFeeBearer: "creator",
  }),
  digital_product: Object.freeze({
    surface: "digital_product",
    refundPolicy: Object.freeze({
      kind: "full_within_24h",
      summary: "Full refund within 24 hours if the file has not been downloaded.",
    }),
    holdingDays: 7,
    instalments: "none",
    closesBeforeStartDays: null,
    withdrawalFeeBearer: "creator",
  }),
  event_ticket: Object.freeze({
    surface: "event_ticket",
    refundPolicy: Object.freeze({
      kind: "full_before_start",
      summary: "Full refund until the event starts.",
    }),
    holdingDays: 3,
    instalments: "none",
    closesBeforeStartDays: 1,
    withdrawalFeeBearer: "creator",
  }),
  platform_membership: Object.freeze({
    surface: "platform_membership",
    refundPolicy: Object.freeze({
      kind: "non_refundable",
      summary: "Subscriptions renew automatically; cancel any time before the next renewal.",
    }),
    holdingDays: 0,
    instalments: "none",
    closesBeforeStartDays: null,
    withdrawalFeeBearer: "platform",
  }),
});

/** Map a commerce product kind onto the payment surface whose policy it inherits. */
export function surfaceForCommerceKind(kind: string): PaymentProductSurface {
  switch (kind) {
    case "course":
    case "lesson":
      return "course";
    case "community":
      return "community_membership";
    case "live":
      return "event_ticket";
    default:
      return "digital_product";
  }
}

// -------------------------------------------------------------------------------------------------
// Payout eligibility.
// -------------------------------------------------------------------------------------------------

export type PayoutSource = Readonly<{
  /** When the earning became settled and the holding window starts. */
  settledAt: string;
  /** Creator payable in minor units, already net of commission and processor fee. */
  payableMinor: number;
}>;

export type PayoutCandidate = Readonly<{
  settledAt: string;
  amountMinor: number;
}>;

export type PayoutEligibility = Readonly<{
  eligible: readonly PayoutCandidate[];
  stillHoldingMinor: number;
  eligibleMinor: number;
  nextReleaseAt: string | null;
}>;

/**
 * Partition a creator's unsettled payables into "releasable now" and "still holding".
 *
 * A payout is only eligible when the whole amount is settled; the caller decides the amount, so this
 * function reports both the eligible total and the earliest future release so the UI can say exactly
 * when money becomes withdrawable instead of a vague "pending".
 */
export function selectReleasableEarnings(
  sources: readonly PayoutSource[],
  holdingDays: number,
  now: Date,
): PayoutEligibility {
  const cutoff = new Date(now.getTime() - holdingDays * 24 * 60 * 60 * 1000);
  const eligible: PayoutCandidate[] = [];
  let stillHoldingMinor = 0;
  let eligibleMinor = 0;
  let nextReleaseAt: string | null = null;

  for (const source of sources) {
    const settledAt = new Date(source.settledAt);
    if (Number.isNaN(settledAt.getTime())) continue;
    if (settledAt <= cutoff) {
      eligible.push({ settledAt: source.settledAt, amountMinor: source.payableMinor });
      eligibleMinor += source.payableMinor;
    } else {
      stillHoldingMinor += source.payableMinor;
      const releaseAt = new Date(settledAt.getTime() + holdingDays * 24 * 60 * 60 * 1000);
      if (!nextReleaseAt || releaseAt < new Date(nextReleaseAt)) {
        nextReleaseAt = releaseAt.toISOString();
      }
    }
  }

  return Object.freeze({
    eligible: Object.freeze(eligible),
    stillHoldingMinor,
    eligibleMinor,
    nextReleaseAt,
  });
}

// -------------------------------------------------------------------------------------------------
// Transfer (payout) status reconciliation.
// -------------------------------------------------------------------------------------------------

export type TransferState = "pending" | "processing" | "paid" | "failed" | "cancelled";

/**
 * How a platform payout row may move.
 *
 * `paid` and `cancelled` are terminal. `failed` is terminal for a *confirmed* provider failure and its
 * value returns to the creator's available balance; an unknown outcome must stay `processing` so it can
 * never be retried blindly.
 */
export const TRANSFER_STATE_TRANSITIONS: Readonly<Record<TransferState, readonly TransferState[]>> =
  Object.freeze({
    pending: Object.freeze<TransferState[]>(["processing", "paid", "failed", "cancelled"]),
    processing: Object.freeze<TransferState[]>(["paid", "failed"]),
    paid: Object.freeze<TransferState[]>([]),
    failed: Object.freeze<TransferState[]>([]),
    cancelled: Object.freeze<TransferState[]>([]),
  });

export function canTransitionTransfer(from: TransferState, to: TransferState): boolean {
  return TRANSFER_STATE_TRANSITIONS[from].includes(to);
}

// -------------------------------------------------------------------------------------------------
// Order status reconciliation.
// -------------------------------------------------------------------------------------------------

export type OrderState = "pending" | "paid" | "failed" | "refunded";

export const ORDER_STATE_TRANSITIONS: Readonly<Record<OrderState, readonly OrderState[]>> =
  Object.freeze({
    pending: Object.freeze<OrderState[]>(["paid", "failed"]),
    paid: Object.freeze<OrderState[]>(["refunded"]),
    refunded: Object.freeze<OrderState[]>([]),
    failed: Object.freeze<OrderState[]>([]),
  });

export function canTransitionOrder(from: OrderState, to: OrderState): boolean {
  return ORDER_STATE_TRANSITIONS[from].includes(to);
}

/**
 * Partial refunds, disputes and subscriptions live in their own tables instead of overloading the order
 * status the checkout and entitlement code already depends on. `orderFinancialState` derives the
 * finer-grained state the finance dashboard shows, from the order plus its refunds and disputes.
 */
export type FinancialState =
  | "pending"
  | "paid"
  | "partially_refunded"
  | "refunded"
  | "failed"
  | "disputed";

export function orderFinancialState(input: {
  status: OrderState;
  refundedMinor: number;
  amountMinor: number;
  openDisputes: number;
}): FinancialState {
  if (input.openDisputes > 0 && input.status === "paid") return "disputed";
  if (input.status !== "paid" && input.status !== "refunded") return input.status;
  if (input.refundedMinor <= 0) return "paid";
  if (input.refundedMinor >= input.amountMinor) return "refunded";
  return "partially_refunded";
}

/**
 * Provider-led verification policy.
 *
 * A creator (or the platform) may not touch money before the processor confirms it. This function
 * encodes the rule that a webhook body alone is a *hint*: the amount and currency must match what the
 * order recorded, the processor must be reachable to confirm it, and the verification result must be
 * for the same reference.
 */
export type VerificationPolicyInput = Readonly<{
  expectedReference: string;
  expectedAmountMinor: number;
  expectedCurrency: string;
  verifiedReference: string;
  verifiedAmountMinor: number;
  verifiedCurrency: string;
  verifiedStatus: "paid" | "pending" | "failed";
}>;

export type VerificationPolicyResult =
  | Readonly<{ ok: true }>
  | Readonly<{
      ok: false;
      reason: "reference_mismatch" | "amount_mismatch" | "currency_mismatch" | "not_paid";
    }>;

export function verifyPaymentAgainstOrder(input: VerificationPolicyInput): VerificationPolicyResult {
  if (input.verifiedReference !== input.expectedReference) {
    return Object.freeze({ ok: false, reason: "reference_mismatch" });
  }
  if (input.verifiedStatus !== "paid") {
    return Object.freeze({ ok: false, reason: "not_paid" });
  }
  if (input.verifiedAmountMinor !== input.expectedAmountMinor) {
    return Object.freeze({ ok: false, reason: "amount_mismatch" });
  }
  if (input.verifiedCurrency.toUpperCase() !== input.expectedCurrency.toUpperCase()) {
    return Object.freeze({ ok: false, reason: "currency_mismatch" });
  }
  return Object.freeze({ ok: true });
}
