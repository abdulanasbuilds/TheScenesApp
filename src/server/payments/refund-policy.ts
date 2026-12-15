/**
 * Refunds, disputes and the money rules around them.
 *
 * A refund is a decision the platform can explain: the policy attached to the order, when the order was
 * paid, whether the buyer consumed the product, and how much has already been refunded. This module
 * turns those facts into an allowed/refused answer plus the exact amount, so the service layer never
 * invents eligibility and the UI can tell the buyer why.
 *
 * Disputes follow the provider's clock, which differs per provider: Paystack gives the merchant 16 hours
 * and up to 3 responses, Flutterwave routes chargebacks through its support team. The engine models the
 * deadline rather than promising a self-service flow the provider does not offer.
 */

import type { RefundPolicyKind } from "./settlement-rules";

export type RefundRequestState =
  "requested" | "approved" | "processing" | "refunded" | "refused" | "failed";

/**
 * How a refund request may move. `refunded` and `refused` are terminal; a `failed` provider refund is
 * retried as a *new* attempt rather than reopening a terminal refusal.
 */
export const REFUND_STATE_TRANSITIONS: Readonly<
  Record<RefundRequestState, readonly RefundRequestState[]>
> = Object.freeze({
  requested: Object.freeze<RefundRequestState[]>(["approved", "refused"]),
  approved: Object.freeze<RefundRequestState[]>(["processing", "refused"]),
  processing: Object.freeze<RefundRequestState[]>(["refunded", "failed"]),
  failed: Object.freeze<RefundRequestState[]>(["processing", "refused"]),
  refunded: Object.freeze<RefundRequestState[]>([]),
  refused: Object.freeze<RefundRequestState[]>([]),
});

export function canTransitionRefund(from: RefundRequestState, to: RefundRequestState): boolean {
  return REFUND_STATE_TRANSITIONS[from].includes(to);
}

export type RefundEligibilityInput = Readonly<{
  policyKind: RefundPolicyKind;
  paidAt: string;
  /** When the event starts, for `full_before_start` policies. */
  startsAt: string | null;
  now: Date;
  amountMinor: number;
  refundedMinor: number;
  /** Whether the buyer has started the course, opened the file or joined the community. */
  consumed: boolean;
  /** A buyer may never refund more than they paid. */
  requestedMinor?: number;
  /** Requests are refused while a dispute is open, to avoid paying twice. */
  openDisputes: number;
}>;

export type RefundEligibility =
  | Readonly<{ allowed: true; amountMinor: number; reason: "within_policy" }>
  | Readonly<{
      allowed: false;
      reason:
        | "non_refundable"
        | "outside_window"
        | "already_started"
        | "product_consumed"
        | "nothing_left_to_refund"
        | "amount_exceeds_remaining"
        | "dispute_open"
        | "invalid_amount";
      message: string;
    }>;

const HOUR_MS = 60 * 60 * 1000;

/**
 * Decide whether a refund is allowed and for how much.
 *
 * The maximum refundable amount is what is left of the order, so a partial refund can be followed by
 * another partial refund but the total can never exceed the sale.
 */
export function evaluateRefund(input: RefundEligibilityInput): RefundEligibility {
  const remaining = input.amountMinor - input.refundedMinor;
  if (input.openDisputes > 0) {
    return refuse(
      "dispute_open",
      "This payment is under review by the payment provider, so no refund can be issued right now.",
    );
  }
  if (input.policyKind === "non_refundable") {
    return refuse("non_refundable", "This purchase is not refundable.");
  }
  if (remaining <= 0) {
    return refuse("nothing_left_to_refund", "This payment has already been fully refunded.");
  }

  const paidAt = Date.parse(input.paidAt);
  if (!Number.isFinite(paidAt)) {
    return refuse("outside_window", "We could not confirm when this payment was made.");
  }

  switch (input.policyKind) {
    case "full_before_start": {
      const startsAt = input.startsAt ? Date.parse(input.startsAt) : Number.NaN;
      if (Number.isFinite(startsAt) && input.now.getTime() >= startsAt) {
        return refuse(
          "already_started",
          "This event has already started, so tickets are no longer refundable.",
        );
      }
      break;
    }
    case "full_within_24h": {
      if (input.now.getTime() - paidAt > 24 * HOUR_MS) {
        return refuse("outside_window", "The 24-hour refund window for this purchase has passed.");
      }
      if (input.consumed) {
        return refuse(
          "product_consumed",
          "You have already used this purchase, so it is no longer refundable.",
        );
      }
      break;
    }
    case "full_within_7d_no_consumption": {
      if (input.now.getTime() - paidAt > 7 * 24 * HOUR_MS) {
        return refuse("outside_window", "The 7-day refund window for this course has passed.");
      }
      if (input.consumed) {
        return refuse(
          "product_consumed",
          "You have started this course, so it is no longer refundable.",
        );
      }
      break;
    }
  }

  const requested = input.requestedMinor ?? remaining;
  if (!Number.isInteger(requested) || requested <= 0) {
    return refuse("invalid_amount", "Enter an amount greater than zero.");
  }
  if (requested > remaining) {
    return refuse(
      "amount_exceeds_remaining",
      `Only ${formatMoney(remaining)} can still be refunded on this payment.`,
    );
  }

  return Object.freeze({ allowed: true, amountMinor: requested, reason: "within_policy" });
}

function refuse(
  reason: Extract<RefundEligibility, { allowed: false }>["reason"],
  message: string,
): RefundEligibility {
  return Object.freeze({ allowed: false, reason, message });
}

function formatMoney(minor: number): string {
  return `GHS ${(minor / 100).toFixed(2)}`;
}

// -------------------------------------------------------------------------------------------------
// Disputes.
// -------------------------------------------------------------------------------------------------

export type DisputeProvider = "paystack" | "flutterwave";

export type DisputeState = "open" | "under_review" | "won" | "lost" | "expired";

export const DISPUTE_STATE_TRANSITIONS: Readonly<Record<DisputeState, readonly DisputeState[]>> =
  Object.freeze({
    open: Object.freeze<DisputeState[]>(["under_review", "expired"]),
    under_review: Object.freeze<DisputeState[]>(["won", "lost"]),
    won: Object.freeze<DisputeState[]>([]),
    lost: Object.freeze<DisputeState[]>([]),
    expired: Object.freeze<DisputeState[]>([]),
  });

export function canTransitionDispute(from: DisputeState, to: DisputeState): boolean {
  return DISPUTE_STATE_TRANSITIONS[from].includes(to);
}

/**
 * The answer window each provider documents. A response inside the window keeps the dispute with the
 * merchant; missing it usually loses the dispute automatically.
 */
export const DISPUTE_RESPONSE_WINDOWS: Readonly<
  Record<
    DisputeProvider,
    Readonly<{ hours: number; maxResponses: number; selfService: boolean; note: string }>
  >
> = Object.freeze({
  paystack: Object.freeze({
    hours: 16,
    maxResponses: 3,
    selfService: true,
    note: "Paystack gives 16 hours and up to 3 responses before the dispute is auto-accepted.",
  }),
  flutterwave: Object.freeze({
    hours: 0,
    maxResponses: 0,
    selfService: false,
    note: "Flutterwave chargebacks are handled by its support team; the platform cannot answer them in-product.",
  }),
});

export type DisputeDeadline = Readonly<{
  /** False when the provider gives the merchant no in-product answer channel. */
  selfService: boolean;
  dueAt: string | null;
  hoursLeft: number | null;
  urgent: boolean;
  message: string;
}>;

/**
 * Turn a dispute's opening time into the deadline the admin queue sorts by. Urgent becomes true in the
 * last 25 % of the window, which is when an unanswered Paystack dispute is close to auto-acceptance.
 */
export function disputeDeadline(input: {
  provider: DisputeProvider;
  openedAt: string;
  now: Date;
  responsesUsed: number;
}): DisputeDeadline {
  const window = DISPUTE_RESPONSE_WINDOWS[input.provider];
  if (!window.selfService) {
    return Object.freeze({
      selfService: false,
      dueAt: null,
      hoursLeft: null,
      urgent: true,
      message: window.note,
    });
  }
  const openedAt = Date.parse(input.openedAt);
  if (!Number.isFinite(openedAt)) {
    return Object.freeze({
      selfService: true,
      dueAt: null,
      hoursLeft: null,
      urgent: true,
      message: "The dispute opening time is unknown, so treat this as urgent.",
    });
  }
  const dueAt = openedAt + window.hours * HOUR_MS;
  const hoursLeft = (dueAt - input.now.getTime()) / HOUR_MS;
  const expired = hoursLeft <= 0;
  const responsesExhausted = input.responsesUsed >= window.maxResponses;
  return Object.freeze({
    selfService: true,
    dueAt: new Date(dueAt).toISOString(),
    hoursLeft: Math.max(0, Math.round(hoursLeft * 10) / 10),
    urgent: expired || responsesExhausted || hoursLeft <= window.hours * 0.25,
    message: expired
      ? "The answer window has closed; the payment provider will decide the dispute."
      : responsesExhausted
        ? "All responses have been used; the payment provider will decide the dispute."
        : `Answer within ${Math.max(0, Math.floor(hoursLeft))} hour(s).`,
  });
}
