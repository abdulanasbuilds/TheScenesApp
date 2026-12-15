/**
 * The processor-independent payout lifecycle.
 *
 * A withdrawal is the riskiest thing the platform does: money leaves and, once it has left, no API call
 * brings it back. So the lifecycle is written as an explicit state machine with three rules baked in:
 *
 *   1. **One attempt, one provider call.** An ambiguous outcome (a timeout or a server error after the
 *      request left) is *never* retried with a new reference. It is resolved by asking the provider for
 *      the transfer's status. Two transfers for one payout would pay a creator twice.
 *   2. **Money is reserved before it is sent.** The ledger moves the amount out of the creator's
 *      payable into `creator_withdrawals_payable` before the provider is called, so a crash between
 *      "decided to pay" and "paid" can never leave a spendable balance that was already promised.
 *   3. **A failure returns the money.** A failed or reversed transfer posts the reversal journal that
 *      puts the amount back in the creator's payable, and the creator can try again.
 */

import type { PaymentsMode } from "./payment-capabilities";
import { TRANSFER_STATE_TRANSITIONS, type TransferState } from "./settlement-rules";
import type { PayoutStatus } from "./payment-provider.server";

/** The provider's vocabulary, mapped onto the platform's transfer states. */
export function payoutStatusToTransferState(status: PayoutStatus): TransferState {
  if (status === "paid") return "paid";
  if (status === "failed") return "failed";
  return "processing";
}

export function canAdvanceTransfer(from: TransferState, to: TransferState): boolean {
  return TRANSFER_STATE_TRANSITIONS[from].includes(to);
}

export type PayoutAttemptInput = Readonly<{
  state: TransferState;
  /** How many provider calls were already made for this payout. */
  attempts: number;
  providerReference: string | null;
  /** True when the last call was interrupted, so the outcome is unknown rather than "not sent". */
  ambiguous: boolean;
  createdAt: string;
  now: Date;
  /** A single attempt may sit in `processing` this long before an operator is told about it. */
  staleAfterHours?: number;
}>;

export type PayoutAttemptDecision = Readonly<{
  action: "send" | "poll_provider" | "settle" | "release" | "escalate" | "blocked";
  detail: string;
  /** True when the platform may call the provider's transfer endpoint. Never true twice. */
  sendMoney: boolean;
}>;

const DEFAULT_STALE_HOURS = 24;
const MAX_ATTEMPTS = 3;

/**
 * Decide what to do with a payout attempt.
 *
 * `send` happens only for a brand-new attempt, or for one whose earlier attempt provably failed before
 * the provider took it. Anything ambiguous must be polled first.
 */
export function decidePayoutAttempt(input: PayoutAttemptInput): PayoutAttemptDecision {
  switch (input.state) {
    case "paid":
      return decision("settle", "The provider confirmed the transfer; nothing to send.", false);
    case "failed":
      return decision(
        "release",
        "The transfer failed, so the money goes back to the creator.",
        false,
      );
    case "cancelled":
      return decision("blocked", "This payout was cancelled before it was sent.", false);
    case "pending":
      return decidePendingAttempt(input);
    default:
      return decideInFlightAttempt(input);
  }
}

/** Nothing has left the platform yet: the first (or a provably unsent) transfer may be created. */
function decidePendingAttempt(input: PayoutAttemptInput): PayoutAttemptDecision {
  if (input.ambiguous) {
    return decision(
      "escalate",
      "The first transfer call was interrupted before we learned its outcome. A person must check the provider dashboard before anything else is sent.",
      false,
    );
  }
  if (input.attempts >= MAX_ATTEMPTS) {
    return decision(
      "escalate",
      "This payout has used all of its attempts. It needs a person to review it.",
      false,
    );
  }
  return decision("send", "Nothing has been sent yet, so the transfer can be created.", true);
}

/** The provider may already have the money: never re-send, always ask the provider first. */
function decideInFlightAttempt(input: PayoutAttemptInput): PayoutAttemptDecision {
  const staleAfterHours = input.staleAfterHours ?? DEFAULT_STALE_HOURS;
  const ageHours = (input.now.getTime() - Date.parse(input.createdAt)) / (60 * 60 * 1000);
  const reference = (input.providerReference ?? "").trim();
  if (reference === "") {
    return decision(
      "escalate",
      "The provider has no reference we can poll, so the outcome is unknown. It needs a person to check the provider dashboard.",
      false,
    );
  }
  if (!Number.isFinite(ageHours) || ageHours < staleAfterHours) {
    return decision(
      "poll_provider",
      "Ask the provider for the transfer's status instead of sending it again.",
      false,
    );
  }
  return decision(
    "escalate",
    `The transfer has been in flight for more than ${staleAfterHours} hours; it needs a person to check the provider dashboard.`,
    false,
  );
}

function decision(
  action: PayoutAttemptDecision["action"],
  detail: string,
  sendMoney: boolean,
): PayoutAttemptDecision {
  return Object.freeze({ action, detail, sendMoney });
}

/**
 * What a provider status answer may do to a payout.
 *
 * Only these three moves are allowed. A provider status may never move a payout *back* to `pending`, and
 * it may never move a `paid` payout anywhere: a settled withdrawal is final and the books already say so.
 */
export type StatusResolution = Readonly<{
  allowed: boolean;
  advanceTo: TransferState | null;
  detail: string;
}>;

export function resolveProviderStatus(
  current: TransferState,
  reported: PayoutStatus,
): StatusResolution {
  const target = payoutStatusToTransferState(reported);
  if (current === "paid") {
    return refusal(
      "This payout is already recorded as paid; a later provider answer cannot reopen it.",
    );
  }
  if (current === "cancelled") {
    return refusal("This payout was cancelled; its provider answer is recorded but not acted on.");
  }
  if (target === current) {
    return Object.freeze({ allowed: true, advanceTo: null, detail: "No change." });
  }
  if (!canAdvanceTransfer(current, target)) {
    return refusal(`A payout cannot move from ${current} to ${target}.`);
  }
  return Object.freeze({
    allowed: true,
    advanceTo: target,
    detail: `The provider reports ${target}.`,
  });
}

function refusal(detail: string): StatusResolution {
  return Object.freeze({ allowed: false, advanceTo: null, detail });
}

/**
 * Whether a payout run may call a provider at all. Fixture mode never sends money, and a payout in
 * test-key mode is recorded as a sandbox transfer, never as live.
 */
export function payoutExecutionMode(mode: PaymentsMode): Readonly<{
  maySend: boolean;
  recordedAs: "none" | "sandbox" | "live";
  detail: string;
}> {
  if (mode === "live") {
    return Object.freeze({
      maySend: true,
      recordedAs: "live",
      detail: "Live mode: the transfer moves real money.",
    });
  }
  if (mode === "test_keys") {
    return Object.freeze({
      maySend: true,
      recordedAs: "sandbox",
      detail: "Test mode: the transfer uses sandbox keys and moves no real money.",
    });
  }
  return Object.freeze({
    maySend: false,
    recordedAs: "none",
    detail: "Fixture mode: withdrawals are recorded but no processor is contacted.",
  });
}

/** A reference the platform generates and can later find again: payout id plus attempt number. */
export function payoutReference(payoutId: string, attempt: number): string {
  return `ts-payout-${payoutId}-${attempt}`;
}
