import { describe, expect, test } from "bun:test";
import {
  describeReconciliation,
  reconcileRecords,
  type LedgerRecord,
  type SettlementRecord,
} from "../../src/server/payments/reconciliation";

const WINDOW = { from: "2027-01-01T00:00:00.000Z", to: "2027-01-31T23:59:59.000Z" };

function processor(overrides: Partial<SettlementRecord> & { reference: string }): SettlementRecord {
  return {
    amountMinor: 10_199,
    currency: "GHS",
    processorFeeMinor: 199,
    state: "success",
    ...overrides,
  };
}

function ledger(overrides: Partial<LedgerRecord> & { reference: string }): LedgerRecord {
  return {
    amountMinor: 10_199,
    currency: "GHS",
    processorFeeMinor: 199,
    state: "settled",
    ...overrides,
  };
}

describe("reconciliation", () => {
  test("two matching records balance without variances", () => {
    const report = reconcileRecords({
      provider: "paystack",
      currency: "GHS",
      window: WINDOW,
      processor: [processor({ reference: "TSC-1" })],
      ledger: [ledger({ reference: "TSC-1" })],
    });
    expect(report.balanced).toBe(true);
    expect(report.variances).toHaveLength(0);
    expect(report.counts).toEqual({
      processorRecords: 1,
      ledgerRecords: 1,
      matched: 1,
      variances: 0,
    });
    expect(report.totals.differenceMinor).toBe(0);
  });

  test("a payment the processor holds but the ledger missed is a missing_in_ledger variance", () => {
    const report = reconcileRecords({
      provider: "paystack",
      currency: "GHS",
      window: WINDOW,
      processor: [processor({ reference: "TSC-1" }), processor({ reference: "TSC-2" })],
      ledger: [ledger({ reference: "TSC-1" })],
    });
    expect(report.balanced).toBe(false);
    expect(report.variances).toEqual([
      {
        kind: "missing_in_ledger",
        reference: "TSC-2",
        differenceMinor: 10_199,
        explanation: "The processor holds a payment TSC-2 that the ledger does not know about.",
        correctiveAction: "post_journal",
      },
    ]);
    expect(report.totals.differenceMinor).toBe(10_199);
  });

  test("a ledger entry the processor does not know must be queried, never corrected blindly", () => {
    const report = reconcileRecords({
      provider: "flutterwave",
      currency: "GHS",
      window: WINDOW,
      processor: [],
      ledger: [ledger({ reference: "TSC-9" })],
    });
    expect(report.variances[0]).toMatchObject({
      kind: "missing_at_processor",
      correctiveAction: "query_provider",
    });
  });

  test("an amount the processor collected differently is reported with the signed difference", () => {
    const report = reconcileRecords({
      provider: "paystack",
      currency: "GHS",
      window: WINDOW,
      processor: [processor({ reference: "TSC-1", amountMinor: 10_199 })],
      ledger: [ledger({ reference: "TSC-1", amountMinor: 10_000 })],
    });
    expect(report.variances[0]).toMatchObject({ kind: "amount_mismatch", differenceMinor: 199 });
  });

  test("a processor fee that differs can be corrected by a journal", () => {
    const report = reconcileRecords({
      provider: "paystack",
      currency: "GHS",
      window: WINDOW,
      processor: [processor({ reference: "TSC-1", processorFeeMinor: 197 })],
      ledger: [ledger({ reference: "TSC-1", processorFeeMinor: 199 })],
    });
    expect(report.variances[0]).toMatchObject({
      kind: "fee_mismatch",
      correctiveAction: "post_journal",
    });
  });

  test("a payment the processor has not settled is a state mismatch", () => {
    const report = reconcileRecords({
      provider: "paystack",
      currency: "GHS",
      window: WINDOW,
      processor: [processor({ reference: "TSC-1", state: "pending" })],
      ledger: [ledger({ reference: "TSC-1" })],
    });
    expect(report.variances[0]).toMatchObject({
      kind: "state_mismatch",
      correctiveAction: "query_provider",
    });
  });

  test("a duplicate ledger entry is flagged instead of summed", () => {
    const report = reconcileRecords({
      provider: "paystack",
      currency: "GHS",
      window: WINDOW,
      processor: [processor({ reference: "TSC-1" })],
      ledger: [ledger({ reference: "TSC-1" }), ledger({ reference: "TSC-1" })],
    });
    expect(report.variances[0]).toMatchObject({
      kind: "duplicate_in_ledger",
      correctiveAction: "manual_review",
    });
  });

  test("a different currency is a variance, not silently ignored", () => {
    const report = reconcileRecords({
      provider: "paystack",
      currency: "GHS",
      window: WINDOW,
      processor: [processor({ reference: "TSC-1" })],
      ledger: [ledger({ reference: "TSC-1", currency: "NGN" })],
    });
    // The NGN ledger entry is out of this report's currency scope, so the GHS payment looks unrecorded.
    expect(report.variances[0].kind).toBe("missing_in_ledger");
  });

  test("an empty window is not balanced, it is empty", () => {
    const report = reconcileRecords({
      provider: "paystack",
      currency: "GHS",
      window: WINDOW,
      processor: [],
      ledger: [],
    });
    expect(report.balanced).toBe(false);
    expect(describeReconciliation(report)).toBe(
      "No payments were made in this period, so there is nothing to compare.",
    );
  });

  test("the summary sentence is what an admin reads", () => {
    const report = reconcileRecords({
      provider: "paystack",
      currency: "GHS",
      window: WINDOW,
      processor: [processor({ reference: "TSC-1" })],
      ledger: [ledger({ reference: "TSC-1" })],
    });
    expect(describeReconciliation(report)).toBe(
      "All 1 payments in this period match the paystack statement.",
    );
  });
});
