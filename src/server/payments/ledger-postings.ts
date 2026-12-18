/**
 * Ledger posting: turn a business event into exactly one balanced journal.
 *
 * This module is the only place that decides *which* accounts a payment, refund, dispute, payout or
 * subscription touches. It is pure: the database adapter validates and stores what it returns, so the
 * arithmetic can be unit-tested without a database.
 *
 * The chart of accounts supports every processor the platform may use. The posting below assumes the
 * platform-managed processor account is the one holding the money; a direct split posts the
 * `processor_split_expense` instead of a creator payable, which is what makes the two settlement
 * methods mutually exclusive at the ledger level as well as at the pricing level.
 */

import {
  buildJournal,
  chartAccount,
  credit,
  debit,
  type Journal,
  type LedgerEntry,
} from "./ledger-core";
import type { SupportedCurrency } from "./payment-currency";
import type { PaymentProviderId } from "./payment-capabilities";

type PostingContext = Readonly<{
  currency: SupportedCurrency;
  provider: PaymentProviderId;
  /** Creator workspace that earns (or owes) the money. */
  workspaceId: string;
  /** Buyer, or the profile a refund belongs to. */
  buyerId: string;
  now?: Date;
}>;

// -------------------------------------------------------------------------------------------------
// Sale.
// -------------------------------------------------------------------------------------------------

export type SaleJournalInput = PostingContext &
  Readonly<{
    orderId: string;
    /** What the processor collected from the buyer. */
    buyerTotalMinor: number;
    /** Processor charge recognised as an expense. */
    processorFeeMinor: number;
    /** Platform commission. */
    commissionMinor: number;
    /** Platform margin created by a disclosed fee larger than the processor charge. */
    processingResidualMinor: number;
    /** Sales tax collected from the buyer (zero until a jurisdiction is enabled). */
    taxMinor: number;
    settlement:
      | Readonly<{ method: "managed"; creatorNetMinor: number }>
      | Readonly<{ method: "direct_split"; splitAmountMinor: number; subaccountCode: string }>;
  }>;

/**
 * A settled sale.
 *
 *   processor_cash        debit  buyerTotal      money the processor collected from the buyer
 *   customer_sales_tax    credit tax             collected, not yet remitted (empty today)
 *   processor_fee_expense credit processorFee    the processor's charge, a cost of the platform
 *   platform_processing   credit residual        platform margin on a disclosed processing fee
 *   platform_commission   credit commission      platform commission
 *   creator_payable       credit creatorShare    managed: creator earnings
 *   OR processor_split    credit creatorShare    direct split: the processor routed it at charge time
 *
 * The cash account only keeps what the platform itself earned; the processor charge is a cost, not a
 * cash withdrawal, and the creator share is a liability (managed) or a cost (direct split). The journal
 * balances because
 *   buyerTotal = tax + processorFee + residual + commission + creatorShare.
 */
export function saleJournal(input: SaleJournalInput): Journal {
  const { currency, provider, workspaceId, buyerId } = input;
  const cash = chartAccount("processor_cash", currency, { provider });
  const processorFee = chartAccount("processor_fee_expense", currency, { provider });
  const residual = chartAccount("platform_processing_revenue", currency);
  const commission = chartAccount("platform_commission", currency);
  const tax = chartAccount("customer_sales_tax_payable", currency, { ownerId: buyerId });
  const payable = chartAccount("creator_payable", currency, { ownerId: workspaceId });
  const split = chartAccount("processor_split_expense", currency, { provider });

  const creatorShare =
    input.settlement.method === "managed"
      ? input.settlement.creatorNetMinor
      : input.settlement.splitAmountMinor;

  const accounted =
    input.processorFeeMinor +
    input.processingResidualMinor +
    input.commissionMinor +
    creatorShare +
    input.taxMinor;
  if (accounted !== input.buyerTotalMinor) {
    throw new Error(
      `sale_journal_unbalanced: charges ${accounted} do not add up to the buyer total ${input.buyerTotalMinor}`,
    );
  }

  const entries: LedgerEntry[] = [debit(cash, input.buyerTotalMinor, "buyer payment")];

  if (input.taxMinor > 0) entries.push(credit(tax, input.taxMinor, "sales tax collected"));
  if (input.processorFeeMinor > 0) {
    entries.push(credit(processorFee, input.processorFeeMinor, `${provider} charge`));
  }
  if (input.processingResidualMinor > 0) {
    entries.push(credit(residual, input.processingResidualMinor, "processing fee margin"));
  }
  if (input.commissionMinor > 0) {
    entries.push(credit(commission, input.commissionMinor, "platform commission"));
  }
  if (creatorShare > 0) {
    entries.push(
      input.settlement.method === "managed"
        ? credit(payable, creatorShare, "creator earnings")
        : credit(split, creatorShare, `direct split to ${input.settlement.subaccountCode}`),
    );
  }

  return buildJournal({
    journalId: `order:${input.orderId}`,
    sourceKind: "order",
    sourceId: input.orderId,
    currency,
    entries,
  });
}

// -------------------------------------------------------------------------------------------------
// Refund.
// -------------------------------------------------------------------------------------------------

export type RefundJournalInput = PostingContext &
  Readonly<{
    orderId: string;
    refundId: string;
    refundMinor: number;
    /** Commission given back proportionally, so the creator is not charged for a refunded sale. */
    commissionReversalMinor: number;
    settlement: "managed" | "direct_split";
  }>;

/**
 * A refund.
 *
 * The processor sends the money back to the buyer, so the platform's cash falls by the refund and the
 * creator share the platform had credited is reversed. The proportional commission is reversed too, so
 * a creator is never charged commission on a sale the buyer got back. A direct-split refund is paid by
 * the platform and recovered from the creator through `creator_withdrawals_payable` accounting, which
 * the reconciliation report tracks; it never re-credits a payable that was not used.
 */
export function refundJournal(input: RefundJournalInput): Journal {
  const { currency, provider, workspaceId, buyerId } = input;
  const cash = chartAccount("processor_cash", currency, { provider });
  const payable = chartAccount("creator_payable", currency, { ownerId: workspaceId });
  const commission = chartAccount("platform_commission", currency);

  const creatorShareMinor =
    input.settlement === "managed" ? input.refundMinor - input.commissionReversalMinor : 0;

  const entries: LedgerEntry[] = [credit(cash, input.refundMinor, "refund sent to buyer")];

  if (input.commissionReversalMinor > 0) {
    if (input.commissionReversalMinor > input.refundMinor) {
      throw new Error("refund_commission_exceeds_refund");
    }
    entries.push(debit(commission, input.commissionReversalMinor, "commission reversed"));
  }
  if (creatorShareMinor > 0) {
    entries.push(debit(payable, creatorShareMinor, "creator share reversed"));
  }
  if (creatorShareMinor + input.commissionReversalMinor < input.refundMinor) {
    // The remainder is the processor charge that is not returned on a refund: a platform cost.
    const processorShare = input.refundMinor - creatorShareMinor - input.commissionReversalMinor;
    entries.push(
      debit(
        chartAccount("processor_fee_expense", currency, { provider }),
        processorShare,
        "processor charge on refund",
      ),
    );
  }

  // The buyer's refundable balance is only used when a processor cannot return money directly; the
  // refund above is a direct processor refund, so no customer liability is created here.
  void buyerId;

  return buildJournal({
    journalId: `refund:${input.refundId}`,
    sourceKind: "refund",
    sourceId: input.refundId,
    currency,
    entries,
  });
}

// -------------------------------------------------------------------------------------------------
// Payout (withdrawal).
// -------------------------------------------------------------------------------------------------

export type PayoutJournalInput = PostingContext &
  Readonly<{
    payoutId: string;
    payoutMinor: number;
    feeMinor: number;
    /** Who bears the withdrawal fee: the creator, or the platform absorbing it as a cost. */
    feeBearer: "creator" | "platform";
  }>;

/** The amount taken out of `creator_payable` when an attempt is opened: the transfer plus any creator fee. */
function reservedTotalMinor(input: PayoutJournalInput): number {
  if (!Number.isInteger(input.payoutMinor) || input.payoutMinor <= 0) {
    throw new Error("payout_amount_required");
  }
  if (!Number.isInteger(input.feeMinor) || input.feeMinor < 0) {
    throw new Error("payout_fee_invalid");
  }
  if (input.feeBearer === "creator" && input.feeMinor >= input.payoutMinor) {
    throw new Error("payout_fee_consumes_amount");
  }
  return input.payoutMinor + (input.feeBearer === "creator" ? input.feeMinor : 0);
}

/**
 * Reservation: parks the money before the provider is called.
 *
 *   creator_payable               debit  payoutMinor + creator-borne fee
 *   creator_withdrawals_payable   credit payoutMinor + creator-borne fee
 *
 * The journal key is `payout:<id>:reserved`. It is posted before the transfer leaves, so an
 * interrupted request leaves an open attempt whose money is already out of the spendable balance. The
 * database refuses a duplicate key, which makes re-running this for repair safe.
 */
export function payoutReservationJournal(input: PayoutJournalInput): Journal {
  const { currency, workspaceId } = input;
  const reserved = chartAccount("creator_withdrawals_payable", currency, {
    ownerId: workspaceId,
  });
  const payable = chartAccount("creator_payable", currency, { ownerId: workspaceId });
  const total = reservedTotalMinor(input);

  return buildJournal({
    journalId: `payout:${input.payoutId}:reserved`,
    sourceKind: "payout",
    sourceId: input.payoutId,
    currency,
    entries: [
      debit(payable, total, "withdrawal reserved"),
      credit(reserved, total, "withdrawal reserved"),
    ],
  });
}

/**
 * A creator withdrawal that the processor has accepted. This settles the reservation posted before the
 * transfer: the money leaves `creator_withdrawals_payable` (where it was parked) and the transfer is
 * recorded against `processor_cash`.
 *
 *   creator_withdrawals_payable  debit  payoutMinor + creator-borne fee
 *   processor_cash               credit payoutMinor (plus the platform-borne fee, if any)
 *   platform_commission          credit creator-borne fee (platform income)
 *   processor_fee_expense        debit  platform-borne fee (a platform cost, never a creator charge)
 */
export function payoutJournal(input: PayoutJournalInput): Journal {
  const { currency, provider, workspaceId } = input;
  const cash = chartAccount("processor_cash", currency, { provider });
  const reserved = chartAccount("creator_withdrawals_payable", currency, {
    ownerId: workspaceId,
  });
  const commission = chartAccount("platform_commission", currency);
  const total = reservedTotalMinor(input);

  const entries: LedgerEntry[] = [
    debit(reserved, total, "withdrawal settled from reserved balance"),
    credit(cash, input.payoutMinor, "withdrawal sent to creator"),
  ];

  if (input.feeMinor > 0) {
    if (input.feeBearer === "creator") {
      entries.push(credit(commission, input.feeMinor, "withdrawal fee income"));
    } else {
      entries.push(
        debit(
          chartAccount("processor_fee_expense", currency, { provider }),
          input.feeMinor,
          "transfer fee borne by platform",
        ),
      );
      entries.push(credit(cash, input.feeMinor, "transfer fee paid from platform revenue"));
    }
  }

  return buildJournal({
    journalId: `payout:${input.payoutId}`,
    sourceKind: "payout",
    sourceId: input.payoutId,
    currency,
    entries,
  });
}

/**
 * A withdrawal the processor refused, or a transfer that provably never left.
 *
 * The money is not lost: it moves out of `creator_withdrawals_payable` — where it was parked while the
 * transfer's fate was unknown — and back into `creator_payable`, so the creator can withdraw it again.
 * The full reserved amount is returned, including any creator-borne fee: a transfer that did not
 * happen is not charged a fee.
 *
 * The journal key is `payout:<id>:rejected`; a duplicate key is refused by the database, so posting
 * this again during reconciliation repair is safe.
 */
export function rejectionJournal(
  input: PayoutJournalInput & Readonly<{ reason: string }>,
): Journal {
  const { currency, workspaceId } = input;
  const reserved = chartAccount("creator_withdrawals_payable", currency, {
    ownerId: workspaceId,
  });
  const payable = chartAccount("creator_payable", currency, { ownerId: workspaceId });
  const total = reservedTotalMinor(input);

  return buildJournal({
    journalId: `payout:${input.payoutId}:rejected`,
    sourceKind: "payout",
    sourceId: input.payoutId,
    currency,
    entries: [
      debit(reserved, total, "withdrawal cancelled"),
      credit(payable, total, input.reason),
    ],
  });
}

// -------------------------------------------------------------------------------------------------
// Dispute.
// -------------------------------------------------------------------------------------------------

export type DisputeJournalInput = PostingContext &
  Readonly<{
    /** The disputed sale, when the processor told us which one it is. */
    orderId: string | null;
    disputeId: string;
    amountMinor: number;
  }>;

/**
 * A dispute that has just been opened.
 *
 * The disputed amount is held against the creator payable and booked as a buyer chargeback, so the
 * creator cannot withdraw money that the processor may still take back. The processor debits its own
 * balance when the dispute is decided, not when it opens, so no cash moves here.
 */
export function disputeJournal(input: DisputeJournalInput): Journal {
  const { currency, workspaceId, buyerId } = input;
  const payable = chartAccount("creator_payable", currency, { ownerId: workspaceId });
  const chargeback = chartAccount("customer_chargeback", currency, { ownerId: buyerId });

  return buildJournal({
    journalId: `dispute:${input.disputeId}`,
    sourceKind: "dispute",
    sourceId: input.disputeId,
    currency,
    entries: [
      debit(chargeback, input.amountMinor, "amount under dispute"),
      credit(payable, input.amountMinor, "creator earnings held while disputed"),
    ],
  });
}

/**
 * A dispute the platform won (the charge stands). The hold is released: the creator payable keeps the
 * money and the buyer-chargeback row closes. No cash moves, because the processor never debited it.
 */
export function disputeReversalJournal(input: DisputeJournalInput): Journal {
  const payable = chartAccount("creator_payable", input.currency, { ownerId: input.workspaceId });
  const chargeback = chartAccount("customer_chargeback", input.currency, {
    ownerId: input.buyerId,
  });

  return buildJournal({
    journalId: `dispute:${input.disputeId}:released`,
    sourceKind: "dispute",
    sourceId: input.disputeId,
    currency: input.currency,
    entries: [
      credit(chargeback, input.amountMinor, "dispute released"),
      debit(payable, input.amountMinor, "creator earnings released"),
    ],
  });
}

/**
 * A dispute the platform lost. The bank has taken the money back, so the hold becomes a real refund of
 * the sale: the money leaves the creator's payable and the customer is credited.
 *
 * The processor's own fee is not refunded to the platform when a chargeback is lost, but it is not
 * booked a second time here either — it was expensed when the sale settled. Only the sale money moves.
 */
export function disputeSettlementJournal(input: DisputeJournalInput): Journal {
  const payable = chartAccount("creator_payable", input.currency, { ownerId: input.workspaceId });
  const chargeback = chartAccount("customer_chargeback", input.currency, {
    ownerId: input.buyerId,
  });

  return buildJournal({
    journalId: `dispute:${input.disputeId}:charged_back`,
    sourceKind: "dispute",
    sourceId: input.disputeId,
    currency: input.currency,
    entries: [
      debit(payable, input.amountMinor, "chargeback taken from the creator"),
      credit(chargeback, input.amountMinor, "chargeback paid back to the buyer"),
    ],
  });
}

// -------------------------------------------------------------------------------------------------
// Unmatched payment and subscription renewal.
// -------------------------------------------------------------------------------------------------

/**
 * A verified payment that no order claims. It is held as a customer balance instead of being silently
 * kept, and appears in the reconciliation report until an admin resolves it. The processor charge is a
 * cost the platform already bore, so the held balance is the full collected amount.
 */
export function unmatchedPaymentJournal(input: {
  currency: SupportedCurrency;
  provider: PaymentProviderId;
  buyerId: string;
  reference: string;
  amountMinor: number;
  processorFeeMinor: number;
}): Journal {
  const cash = chartAccount("processor_cash", input.currency, { provider: input.provider });
  const unprocessed = chartAccount("customer_unprocessed_payments", input.currency, {
    ownerId: input.buyerId,
  });
  const fee = chartAccount("processor_fee_expense", input.currency, { provider: input.provider });

  if (input.processorFeeMinor > input.amountMinor) {
    throw new Error("unmatched_payment_fee_exceeds_amount");
  }

  const entries: LedgerEntry[] = [
    debit(cash, input.amountMinor, "unmatched verified payment"),
    credit(unprocessed, input.amountMinor, "held for the buyer"),
  ];
  if (input.processorFeeMinor > 0) {
    entries.push(credit(fee, input.processorFeeMinor, `${input.provider} charge`));
    entries.push(debit(cash, input.processorFeeMinor, `${input.provider} charge withheld`));
  }

  return buildJournal({
    journalId: `payment:${input.reference}`,
    sourceKind: "payment",
    sourceId: input.reference,
    currency: input.currency,
    entries,
  });
}

/** A subscription renewal is economically a new sale, so it reuses the sale posting. */
export function subscriptionRenewalJournal(
  input: SaleJournalInput & Readonly<{ periodStart: string }>,
): Journal {
  const journal = saleJournal({ ...input, orderId: `${input.orderId}:${input.periodStart}` });
  return Object.freeze({ ...journal });
}
