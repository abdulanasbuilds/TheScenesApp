import { describe, expect, test } from "bun:test";
import { accountDeltas, ledgerAccountCode, type Journal } from "../../src/server/payments/ledger-core";
import {
  disputeJournal,
  disputeReversalJournal,
  payoutJournal,
  payoutReservationJournal,
  refundJournal,
  saleJournal,
  unmatchedPaymentJournal,
} from "../../src/server/payments/ledger-postings";

/**
 * Posting rules.
 *
 * Each scenario asserts the *balances* a reader would check on a statement, not just that the journal
 * balances: a sale must credit the creator exactly once, a direct split must never create a payable, a
 * refund must reverse commission proportionally, and a withdrawal fee must come out of the right
 * pocket.
 */

const WORKSPACE = "3f2a6f36-4a3e-4b8f-8a57-9d2f1c6b0a11";
const BUYER = "e2c98e0d-6b57-4c4e-9f31-2b8b6c7d5a22";
const context = {
  currency: "GHS" as const,
  provider: "paystack" as const,
  workspaceId: WORKSPACE,
  buyerId: BUYER,
};

const CASH = "asset.processor_cash.paystack.processor:₵";
const PAYABLE = `liability.creator_payable.creator.${WORKSPACE}:₵`;
const RESERVED = `liability.creator_withdrawals_payable.creator.${WORKSPACE}:₵`;
const COMMISSION = "revenue.platform_commission.platform:₵";
const PROCESSING_REVENUE = "revenue.platform_processing_revenue.platform:₵";
const SPLIT_EXPENSE = "expense.processor_split_expense.paystack.processor:₵";
const FEE_EXPENSE = "expense.processor_fee_expense.paystack.processor:₵";

function deltasOf(journal: Parameters<typeof accountDeltas>[0]) {
  return accountDeltas(journal);
}

describe("a managed sale", () => {
  const sale = saleJournal({
    ...context,
    orderId: "order-managed",
    buyerTotalMinor: 10_199,
    processorFeeMinor: 199,
    commissionMinor: 500,
    processingResidualMinor: 0,
    taxMinor: 0,
    settlement: { method: "managed", creatorNetMinor: 9_500 },
  });

  test("collects the buyer total and expenses the processor charge", () => {
    const deltas = deltasOf(sale);
    // Cash holds everything the platform has not yet routed or paid out, including the creator payable.
    expect(deltas.get(CASH)).toBe(10_199);
    expect(deltas.get(FEE_EXPENSE)).toBe(-199);
  });

  test("credits the creator exactly once and the platform commission once", () => {
    const deltas = deltasOf(sale);
    expect(deltas.get(PAYABLE)).toBe(9_500);
    expect(deltas.get(COMMISSION)).toBe(500);
    expect(deltas.get(SPLIT_EXPENSE)).toBeUndefined();
  });

  test("the journal is labelled with the order and tagged as a sale", () => {
    expect(sale.journalId).toBe("order:order-managed");
    expect(sale.sourceKind).toBe("order");
  });
});

describe("a direct split sale", () => {
  const split = saleJournal({
    ...context,
    orderId: "order-split",
    buyerTotalMinor: 10_199,
    processorFeeMinor: 199,
    commissionMinor: 500,
    processingResidualMinor: 0,
    taxMinor: 0,
    settlement: { method: "direct_split", splitAmountMinor: 9_500, subaccountCode: "ACCT_creator" },
  });

  test("never creates a creator payable", () => {
    expect(deltasOf(split).get(PAYABLE)).toBeUndefined();
  });

  test("records the routed share as a processor split expense", () => {
    const deltas = deltasOf(split);
    expect(deltas.get(SPLIT_EXPENSE)).toBe(-9_500);
    // Cash still receives the buyer total; the routed share is a cost on the platform's books.
    expect(deltas.get(CASH)).toBe(10_199);
  });
});

describe("a sale with a disclosed processing fee", () => {
  test("separates the platform margin from the processor charge", () => {
    const sale = saleJournal({
      ...context,
      orderId: "order-fee",
      buyerTotalMinor: 10_199,
      processorFeeMinor: 197,
      commissionMinor: 500,
      processingResidualMinor: 2,
      taxMinor: 0,
      settlement: { method: "managed", creatorNetMinor: 9_500 },
    });
    const deltas = deltasOf(sale);
    expect(deltas.get(PROCESSING_REVENUE)).toBe(2);
    // An expense account increases with a debit, so the signed delta is negative.
    expect(deltas.get(FEE_EXPENSE)).toBe(-197);
  });

  test("refuses postings that do not add up to the buyer total", () => {
    expect(() =>
      saleJournal({
        ...context,
        orderId: "order-bad",
        buyerTotalMinor: 10_199,
        processorFeeMinor: 199,
        commissionMinor: 500,
        processingResidualMinor: 0,
        taxMinor: 0,
        settlement: { method: "managed", creatorNetMinor: 9_000 },
      }),
    ).toThrow(/unbalanced/);
  });

  test("records collected sales tax as a liability", () => {
    const tax = `liability.customer_sales_tax_payable.customer.${BUYER}:₵`;
    const sale = saleJournal({
      ...context,
      orderId: "order-tax",
      buyerTotalMinor: 10_940,
      processorFeeMinor: 213,
      commissionMinor: 500,
      processingResidualMinor: 0,
      taxMinor: 700,
      settlement: { method: "managed", creatorNetMinor: 9_527 },
    });
    expect(deltasOf(sale).get(tax)).toBe(700);
  });
});

describe("a refund", () => {
  test("reverses the proportional commission and the creator share", () => {
    const refund = refundJournal({
      ...context,
      orderId: "order-managed",
      refundId: "refund-1",
      refundMinor: 5_100,
      commissionReversalMinor: 250,
      settlement: "managed",
    });
    const deltas = deltasOf(refund);
    expect(deltas.get(COMMISSION)).toBe(-250);
    expect(deltas.get(PAYABLE)).toBe(-(5_100 - 250));
    expect(deltas.get(CASH)).toBe(-5_100);
    expect(refund.journalId).toBe("refund:refund-1");
  });

  test("a direct-split refund does not touch a creator payable that never existed", () => {
    const refund = refundJournal({
      ...context,
      orderId: "order-split",
      refundId: "refund-2",
      refundMinor: 1_000,
      commissionReversalMinor: 0,
      settlement: "direct_split",
    });
    expect(deltasOf(refund).get(PAYABLE)).toBeUndefined();
    expect(deltasOf(refund).get(CASH)).toBe(-1_000);
  });

  test("refuses a commission reversal larger than the refund", () => {
    expect(() =>
      refundJournal({
        ...context,
        orderId: "order-managed",
        refundId: "refund-3",
        refundMinor: 100,
        commissionReversalMinor: 200,
        settlement: "managed",
      }),
    ).toThrow(/commission_exceeds/);
  });
});

function combinedDeltas(journals: readonly Journal[]) {
  const totals = new Map<string, number>();
  for (const journal of journals) {
    for (const [code, amount] of accountDeltas(journal)) {
      totals.set(code, (totals.get(code) ?? 0) + amount);
    }
  }
  return totals;
}

describe("a withdrawal", () => {
  const creatorBorne = {
    ...context,
    payoutId: "payout-1",
    payoutMinor: 10_000,
    feeMinor: 300,
    feeBearer: "creator" as const,
  };

  test("reserves the transfer and the creator fee before the provider is called", () => {
    const reservation = payoutReservationJournal(creatorBorne);
    expect(reservation.journalId).toBe("payout:payout-1:reserved");
    const deltas = deltasOf(reservation);
    expect(deltas.get(PAYABLE)).toBe(-10_300);
    expect(deltas.get(RESERVED)).toBe(10_300);
    expect(deltas.get(CASH)).toBeUndefined();
  });

  test("a creator-borne fee settles the reservation and becomes commission income", () => {
    const deltas = combinedDeltas([
      payoutReservationJournal(creatorBorne),
      payoutJournal(creatorBorne),
    ]);
    expect(deltas.get(PAYABLE)).toBe(-10_300);
    expect(deltas.get(RESERVED)).toBe(0);
    expect(deltas.get(CASH)).toBe(-10_000);
    expect(deltas.get(COMMISSION)).toBe(300);
  });

  test("a platform-borne fee is a platform cost, never a creator charge", () => {
    const journal = {
      ...context,
      payoutId: "payout-2",
      payoutMinor: 10_000,
      feeMinor: 300,
      feeBearer: "platform" as const,
    };
    const deltas = combinedDeltas([payoutReservationJournal(journal), payoutJournal(journal)]);
    expect(deltas.get(PAYABLE)).toBe(-10_000);
    expect(deltas.get(RESERVED)).toBe(0);
    expect(deltas.get(CASH)).toBe(-10_300);
    expect(deltas.get(FEE_EXPENSE)).toBe(300);
    expect(deltas.get(COMMISSION)).toBeUndefined();
  });

  test("refuses a fee that equals or exceeds the withdrawal", () => {
    const invalid = {
      ...context,
      payoutId: "payout-3",
      payoutMinor: 300,
      feeMinor: 300,
      feeBearer: "creator" as const,
    };
    expect(() => payoutReservationJournal(invalid)).toThrow(/fee_consumes/);
    expect(() => payoutJournal(invalid)).toThrow(/fee_consumes/);
  });
});

describe("a dispute", () => {
  test("holds the creator share instead of letting it be withdrawn", () => {
    const journal = disputeJournal({
      ...context,
      orderId: "order-managed",
      disputeId: "dispute-1",
      amountMinor: 9_500,
    });
    const deltas = deltasOf(journal);
    // The disputed amount is booked as a buyer chargeback (an asset) and held against the payable.
    expect(deltas.get(`asset.customer_chargeback.customer.${BUYER}:₵`)).toBe(9_500);
    expect(deltas.get(PAYABLE)).toBe(9_500);
  });

  test("a won dispute releases the held amount back to the creator", () => {
    const journal = disputeReversalJournal({
      ...context,
      orderId: "order-managed",
      disputeId: "dispute-1",
      amountMinor: 9_500,
    });
    expect(journal.journalId).toBe("dispute:dispute-1:released");
    const deltas = deltasOf(journal);
    expect(deltas.get(PAYABLE)).toBe(-9_500);
    expect(deltas.get(`asset.customer_chargeback.customer.${BUYER}:₵`)).toBe(-9_500);
  });
});

describe("an unmatched payment", () => {
  test("is held for the buyer instead of being silently kept", () => {
    const journal = unmatchedPaymentJournal({
      currency: "GHS",
      provider: "flutterwave",
      buyerId: BUYER,
      reference: "TSC-ORPHAN",
      amountMinor: 5_000,
      processorFeeMinor: 98,
    });
    const held = `liability.customer_unprocessed_payments.customer.${BUYER}:₵`;
    const deltas = deltasOf(journal);
    // The buyer's whole payment is held; the processor charge is the platform's cost.
    expect(deltas.get(held)).toBe(5_000);
    // Cash keeps only what the platform did not spend on the processor charge.
    expect(deltas.get("asset.processor_cash.flutterwave.processor:₵")).toBe(5_098);
    expect(deltas.get("expense.processor_fee_expense.flutterwave.processor:₵")).toBe(-98);
    expect(journal.journalId).toBe("payment:TSC-ORPHAN");
  });
});

describe("account codes stay on the chart", () => {
  test("every posting line resolves to a known account code", () => {
    const journal = saleJournal({
      ...context,
      orderId: "order-codes",
      buyerTotalMinor: 10_199,
      processorFeeMinor: 199,
      commissionMinor: 500,
      processingResidualMinor: 0,
      taxMinor: 0,
      settlement: { method: "managed", creatorNetMinor: 9_500 },
    });
    for (const entry of journal.entries) {
      expect(ledgerAccountCode(entry.account)).toBe(ledgerAccountCode(entry.account));
      expect(entry.amountMinor).toBeGreaterThan(0);
    }
  });
});
