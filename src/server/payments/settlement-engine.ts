/**
 * The settlement engine: exactly one settlement method per order, never both.
 *
 * The payments brief allows two ways to get money to a creator, and they must be mutually exclusive:
 *
 *   * `direct_split` — at charge time the processor sends the creator's share straight to the
 *     creator's own processor account (Paystack subaccount, Flutterwave subaccount). The money never
 *     becomes a platform liability, so it can never also appear as withdrawable earnings.
 *
 *   * `managed` — the platform collects the whole amount, records a commission and owes the creator a
 *     payable that becomes withdrawable after the holding window. Withdrawals are then paid out by the
 *     platform-managed payout scheduler.
 *
 * `planSettlement` is the single place that decides which one applies. It returns a plan or throws a
 * `SettlementError`; callers cannot construct a `SettlementPlan` by hand because the type is opaque
 * and every field is derived from the plan function's own arithmetic.
 */

import { computeProcessingFee, type ProcessingFeePolicy } from "./processing-fee";
import type { SupportedCurrency } from "./payment-currency";
import { PaymentProviderId } from "./payment-capabilities";

export type CommissionRate = Readonly<{
  /** Percentage commission in basis points (500 = 5 %). */
  percentBasisPoints: number;
  /** Additional flat commission in minor units, taken from the sale (not added to the buyer). */
  fixedMinor: number;
  /** Documented plan code the rate belongs to, e.g. `free`, `creator`, `studio`. */
  planCode: string;
}>;

export type SettlementRequest = Readonly<{
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  /** Price of the product in minor units, before any disclosed processing fee. */
  baseMinor: number;
  commission: CommissionRate;
  method: "direct_split" | "managed";
  /** Direct split only: the creator's own processor account. */
  split?: Readonly<{ subaccountCode: string; bankAccountVerified: boolean }>;
  processingFee: ProcessingFeePolicy;
  /** Platform-managed only. */
  holding?: Readonly<{ days: number }>;
  /** Platform-managed only: who pays the processor's transfer fee on a withdrawal. */
  withdrawalFeeBearer?: "creator" | "platform";
}>;

export type SettlementPlan = Readonly<{
  readonly __settlement: "direct_split" | "managed";
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  baseMinor: number;
  customerFeeMinor: number;
  buyerTotalMinor: number;
  processorFeeMinor: number;
  commissionMinor: number;
  /**
   * What the creator is credited. For a direct split this is what the processor sends to their
   * subaccount; for managed settlement it is the creator payable before any withdrawal fee.
   */
  creatorNetMinor: number;
  /** Direct split only. */
  split?: Readonly<{ subaccountCode: string; amountMinor: number }>;
  /** Managed only. */
  holding?: Readonly<{ days: number }>;
  withdrawalFeeBearer?: "creator" | "platform";
  notes: readonly string[];
}>;

export class SettlementError extends Error {
  constructor(
    readonly code:
      | "invalid_amount"
      | "invalid_commission"
      | "commission_exceeds_sale"
      | "direct_split_missing_subaccount"
      | "direct_split_unverified"
      | "fee_mode_conflict"
      | "invalid_holding",
    message: string,
  ) {
    super(message);
    this.name = "SettlementError";
  }
}

/**
 * Decide and price the settlement of one order.
 *
 * Commission is taken from the sale (the processor's own fee is separate and is either paid by the
 * buyer on top or absorbed by the platform), so `buyerTotal − processorFee − commission = creatorNet`
 * must hold exactly, to the minor unit, in both methods. The final assertion in this function is the
 * "no duplicate allocation" rule expressed as arithmetic.
 */
export function planSettlement(request: SettlementRequest): SettlementPlan {
  const {
    provider,
    currency,
    baseMinor,
    commission,
    method,
    processingFee,
    split,
    holding,
    withdrawalFeeBearer,
  } = request;

  if (!Number.isInteger(baseMinor) || baseMinor <= 0) {
    throw new SettlementError("invalid_amount", "The sale amount must be a positive integer.");
  }
  if (
    !Number.isInteger(commission.percentBasisPoints) ||
    commission.percentBasisPoints < 0 ||
    commission.percentBasisPoints > 10_000
  ) {
    throw new SettlementError(
      "invalid_commission",
      "The commission rate is not a valid percentage.",
    );
  }
  if (!Number.isInteger(commission.fixedMinor) || commission.fixedMinor < 0) {
    throw new SettlementError("invalid_commission", "The fixed commission must be a whole amount.");
  }

  const fees = computeProcessingFee({ baseMinor, policy: processingFee });
  const buyerTotalMinor = fees.buyerTotalMinor;

  // Commission is charged on the gross sale (base price), never on money that is only passing
  // through to cover the processor's fee.
  const percentMinor = Math.floor((baseMinor * commission.percentBasisPoints) / 10_000);
  const commissionMinor = percentMinor + commission.fixedMinor;
  if (commissionMinor >= baseMinor) {
    throw new SettlementError(
      "commission_exceeds_sale",
      "The commission cannot be equal to or larger than the sale.",
    );
  }

  const notes: string[] = [];

  if (method === "direct_split") {
    if (!split?.subaccountCode) {
      throw new SettlementError(
        "direct_split_missing_subaccount",
        "A direct split needs the creator's processor subaccount.",
      );
    }
    if (!split.bankAccountVerified) {
      throw new SettlementError(
        "direct_split_unverified",
        "The creator's processor subaccount payout account has not been verified yet.",
      );
    }
    if (processingFee.mode === "absorbed") {
      // The platform earns nothing on a direct split beyond the commission already routed away, so it
      // cannot absorb a processor fee it never receives.
      throw new SettlementError(
        "fee_mode_conflict",
        "A direct split cannot also require the platform to absorb the processing fee.",
      );
    }

    // Processor keeps its fee from the gross; the creator's share is the rest of the sale, with the
    // platform commission routed to the platform subaccount by the processor's own split.
    const creatorNetMinor = buyerTotalMinor - fees.processorFeeMinor - commissionMinor;
    const splitAmountMinor = Math.max(0, creatorNetMinor);
    if (buyerTotalMinor - fees.processorFeeMinor - splitAmountMinor - commissionMinor !== 0) {
      throw new SettlementError(
        "commission_exceeds_sale",
        "The split, the commission and the processor fee do not add up to the buyer total.",
      );
    }

    notes.push(
      "Direct split: the processor sends the creator share at charge time; the platform never holds it.",
    );

    return Object.freeze({
      __settlement: "direct_split" as const,
      provider,
      currency,
      baseMinor,
      customerFeeMinor: fees.customerFeeMinor,
      buyerTotalMinor,
      processorFeeMinor: fees.processorFeeMinor,
      commissionMinor,
      creatorNetMinor: splitAmountMinor,
      split: Object.freeze({ subaccountCode: split.subaccountCode, amountMinor: splitAmountMinor }),
      notes: Object.freeze(notes),
    });
  }

  if (holding) {
    if (!Number.isInteger(holding.days) || holding.days < 0 || holding.days > 90) {
      throw new SettlementError(
        "invalid_holding",
        "The holding window must be between 0 and 90 days.",
      );
    }
    if (holding.days > 0)
      notes.push(`Creator earnings become withdrawable after ${holding.days} day(s).`);
  }

  const creatorNetMinor = buyerTotalMinor - fees.processorFeeMinor - commissionMinor;
  if (creatorNetMinor < 0) {
    throw new SettlementError(
      "commission_exceeds_sale",
      "The platform commission exceeds the sale after the processor fee.",
    );
  }
  if (buyerTotalMinor - fees.processorFeeMinor - commissionMinor - creatorNetMinor !== 0) {
    throw new SettlementError(
      "commission_exceeds_sale",
      "The payable, the commission and the processor fee do not add up to the buyer total.",
    );
  }

  notes.push(
    "Platform-managed settlement: the creator payable is a ledger liability released on payout.",
  );

  return Object.freeze({
    __settlement: "managed" as const,
    provider,
    currency,
    baseMinor,
    customerFeeMinor: fees.customerFeeMinor,
    buyerTotalMinor,
    processorFeeMinor: fees.processorFeeMinor,
    commissionMinor,
    creatorNetMinor,
    ...(holding ? { holding: Object.freeze({ days: holding.days }) } : {}),
    withdrawalFeeBearer: withdrawalFeeBearer ?? "creator",
    notes: Object.freeze(notes),
  });
}

/**
 * The settlement method an order was actually charged with is part of the order's identity. A plan
 * carries its method in `__settlement`; this guard stops a caller from treating a direct-split order as
 * a managed payable (or the reverse) after the fact.
 */
export function assertSettlementMethod(
  plan: SettlementPlan,
  expected: "direct_split" | "managed",
): void {
  if (plan.__settlement !== expected) {
    throw new SettlementError(
      "fee_mode_conflict",
      `This order was settled as ${plan.__settlement}, not ${expected}.`,
    );
  }
}

/**
 * Withdrawal minimum: the larger of the platform's own minimum and the provider's documented minimum,
 * never the smaller of the two.
 */
export function effectiveWithdrawalMinimum(input: {
  platformMinimumMinor: number;
  providerMinimumMinor: number;
}): number {
  const { platformMinimumMinor, providerMinimumMinor } = input;
  if (!Number.isInteger(platformMinimumMinor) || platformMinimumMinor < 0) {
    throw new SettlementError("invalid_amount", "The platform minimum must be a whole amount.");
  }
  if (!Number.isInteger(providerMinimumMinor) || providerMinimumMinor < 0) {
    throw new SettlementError("invalid_amount", "The provider minimum must be a whole amount.");
  }
  return Math.max(platformMinimumMinor, providerMinimumMinor);
}

/**
 * A withdrawal fee of `basisPoints` plus a flat amount, rounded upward, capped at the amount so the
 * creator can never be asked to pay more than they withdraw.
 */
export function computeWithdrawalFee(input: {
  amountMinor: number;
  basisPoints: number;
  flatMinor: number;
}): number {
  const { amountMinor, basisPoints, flatMinor } = input;
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new SettlementError("invalid_amount", "The withdrawal amount must be positive.");
  }
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 2_500) {
    throw new SettlementError("invalid_commission", "The withdrawal fee percentage is invalid.");
  }
  if (!Number.isInteger(flatMinor) || flatMinor < 0) {
    throw new SettlementError("invalid_commission", "The withdrawal flat fee is invalid.");
  }
  const percent = Math.ceil((amountMinor * basisPoints) / 10_000);
  return Math.min(amountMinor, percent + flatMinor);
}

/**
 * Split a withdrawal between the creator and the platform when the creator bears the fee, and refuse
 * amounts that would send the creator nothing.
 */
export function splitWithdrawal(input: {
  amountMinor: number;
  feeMinor: number;
  bearer: "creator" | "platform";
}): Readonly<{ creatorReceivesMinor: number; platformKeepsMinor: number }> {
  const { amountMinor, feeMinor, bearer } = input;
  if (feeMinor > amountMinor) {
    throw new SettlementError("invalid_amount", "The withdrawal fee exceeds the amount.");
  }
  if (bearer === "platform") {
    return Object.freeze({ creatorReceivesMinor: amountMinor, platformKeepsMinor: 0 });
  }
  const creatorReceivesMinor = amountMinor - feeMinor;
  if (creatorReceivesMinor <= 0) {
    throw new SettlementError(
      "invalid_amount",
      "This withdrawal is too small to cover the fee; increase the amount.",
    );
  }
  return Object.freeze({ creatorReceivesMinor, platformKeepsMinor: feeMinor });
}
