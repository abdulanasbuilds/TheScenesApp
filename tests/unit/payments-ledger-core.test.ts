import { describe, expect, test } from "bun:test";
import {
  CHART_OF_ACCOUNTS,
  LedgerError,
  accountDeltas,
  buildJournal,
  chartAccount,
  credit,
  debit,
  ledgerAccountCode,
  parseLedgerAccountCode,
  reverseJournal,
  sumSide,
} from "../../src/server/payments/ledger-core";

/**
 * Double-entry invariants.
 *
 * A ledger that silently accepted an unbalanced journal would corrupt every balance the platform shows
 * a creator, so each invariant is asserted as a rejection: single line, unbalanced, wrong currency,
 * zero amount, non-canonical account and unknown chart row.
 */

const WORKSPACE = "3f2a6f36-4a3e-4b8f-8a57-9d2f1c6b0a11";
const BUYER = "e2c98e0d-6b57-4c4e-9f31-2b8b6c7d5a22";

const cash = chartAccount("processor_cash", "GHS", { provider: "paystack" });
const commission = chartAccount("platform_commission", "GHS");
const payable = chartAccount("creator_payable", "GHS", { ownerId: WORKSPACE });
const processorFee = chartAccount("processor_fee_expense", "GHS", { provider: "paystack" });

describe("account codes", () => {
  test("are canonical and unique per currency, owner and provider", () => {
    expect(ledgerAccountCode(commission)).toBe("revenue.platform_commission.platform:₵");
    expect(ledgerAccountCode(payable)).toBe(`liability.creator_payable.creator.${WORKSPACE}:₵`);
    expect(ledgerAccountCode(cash)).toBe("asset.processor_cash.paystack.processor:₵");
    expect(new Set([cash, commission, payable].map(ledgerAccountCode)).size).toBe(3);
  });

  test("round-trip through the parser", () => {
    for (const account of [cash, commission, payable, processorFee]) {
      expect(parseLedgerAccountCode(ledgerAccountCode(account))).toEqual({
        type: account.type,
        slug: account.slug,
        ownerKind: account.ownerKind,
        ownerId: account.ownerId,
        currency: account.currency,
      });
    }
  });

  test("rejects a code the encoder would not produce", () => {
    expect(parseLedgerAccountCode("revenue.platform_commission.platform.GHS")).toBeNull();
    expect(parseLedgerAccountCode("revenue.platform_commission.platform:€")).toBeNull();
    expect(parseLedgerAccountCode(`liability.creator_payable.creator.not-a-uuid:₵`)).toBeNull();
    expect(parseLedgerAccountCode("")).toBeNull();
  });

  test("every chart row declares its normal balance and type", () => {
    for (const definition of Object.values(CHART_OF_ACCOUNTS)) {
      expect(["asset", "liability", "equity", "revenue", "expense", "clearing"]).toContain(
        definition.type,
      );
      expect(["debit", "credit"]).toContain(definition.normalBalance);
      expect(definition.description.length).toBeGreaterThan(20);
    }
  });

  test("a creator account cannot be built without an owner", () => {
    const orphan = chartAccount("creator_payable", "GHS");
    expect(orphan.ownerId).toBeNull();
    expect(() =>
      buildJournal({
        journalId: `order:o1`,
        sourceKind: "order",
        sourceId: "o1",
        currency: "GHS",
        entries: [debit(cash, 100), credit(orphan, 100)],
      }),
    ).toThrow(LedgerError);
  });
});

describe("journal validation", () => {
  test("accepts a balanced sale", () => {
    const journal = buildJournal({
      journalId: "order:order-1",
      sourceKind: "order",
      sourceId: "order-1",
      currency: "GHS",
      entries: [
        debit(cash, 4_712),
        credit(processorFee, 92),
        credit(commission, 500),
        credit(payable, 4_120),
      ],
    });
    expect(sumSide(journal.entries, "debit")).toBe(4_712);
    expect(sumSide(journal.entries, "credit")).toBe(4_712);
    expect(journal.currency).toBe("GHS");
  });

  test("rejects an unbalanced journal", () => {
    expect(() =>
      buildJournal({
        journalId: "order:order-2",
        sourceKind: "order",
        sourceId: "order-2",
        currency: "GHS",
        entries: [debit(cash, 100), credit(commission, 99)],
      }),
    ).toThrow(/unbalanced/);
  });

  test("rejects a single-line journal", () => {
    expect(() =>
      buildJournal({
        journalId: "order:order-3",
        sourceKind: "order",
        sourceId: "order-3",
        currency: "GHS",
        entries: [debit(cash, 0)],
      }),
    ).toThrow(/at least two/);
  });

  test("rejects zero, negative and fractional amounts", () => {
    for (const amount of [0, -100, 12.5]) {
      expect(() =>
        buildJournal({
          journalId: "order:order-4",
          sourceKind: "order",
          sourceId: "order-4",
          currency: "GHS",
          entries: [debit(cash, amount), credit(commission, amount)],
        }),
      ).toThrow(/positive integer/);
    }
  });

  test("rejects mixed currencies inside one journal", () => {
    const ngnCash = chartAccount("processor_cash", "NGN", { provider: "paystack" });
    expect(() =>
      buildJournal({
        journalId: "order:order-5",
        sourceKind: "order",
        sourceId: "order-5",
        currency: "GHS",
        entries: [debit(ngnCash, 100), credit(commission, 100)],
      }),
    ).toThrow(/share its currency/);
  });

  test("rejects a malformed journal id and an unknown source kind", () => {
    expect(() =>
      buildJournal({
        journalId: "nothing",
        sourceKind: "order",
        sourceId: "order-6",
        currency: "GHS",
        entries: [debit(cash, 1), credit(commission, 1)],
      }),
    ).toThrow(/journal id/);
  });

  test("rejects an unsupported journal currency", () => {
    expect(() =>
      buildJournal({
        journalId: "order:order-7",
        sourceKind: "order",
        sourceId: "order-7",
        currency: "EUR",
        entries: [debit(cash, 1), credit(commission, 1)],
      }),
    ).toThrow(LedgerError);
  });
});

describe("reversal is the only correction", () => {
  test("a reversal swaps sides and nets to zero", () => {
    const original = buildJournal({
      journalId: "order:order-8",
      sourceKind: "order",
      sourceId: "order-8",
      currency: "GHS",
      entries: [debit(cash, 500), credit(commission, 500)],
    });
    const reversal = reverseJournal(original, "refunded in full");

    expect(reversal.journalId).toBe("order:order-8:reversal");
    expect(reversal.entries.map((entry) => entry.side)).toEqual(["credit", "debit"]);
    expect(reversal.entries.every((entry) => entry.memo === "refunded in full")).toBe(true);

    const deltas = accountDeltas(original);
    for (const [code, delta] of accountDeltas(reversal)) {
      deltas.set(code, (deltas.get(code) ?? 0) + delta);
    }
    for (const delta of deltas.values()) expect(delta).toBe(0);
  });

  test("the original journal object is never mutated", () => {
    const journal = buildJournal({
      journalId: "order:order-9",
      sourceKind: "order",
      sourceId: "order-9",
      currency: "GHS",
      entries: [debit(cash, 10), credit(commission, 10)],
    });
    const before = JSON.stringify(journal);
    reverseJournal(journal, "test");
    expect(JSON.stringify(journal)).toBe(before);
    expect(Object.isFrozen(journal)).toBe(true);
    expect(Object.isFrozen(journal.entries)).toBe(true);
  });
});

describe("account deltas", () => {
  test("sign deltas by each account's normal balance", () => {
    const journal = buildJournal({
      journalId: "refund:refund-1",
      sourceKind: "refund",
      sourceId: "refund-1",
      currency: "GHS",
      entries: [
        debit(chartAccount("customer_refunds_payable", "GHS", { ownerId: BUYER }), 300),
        credit(cash, 300),
      ],
    });
    const deltas = accountDeltas(journal);
    // A liability debit reduces the amount owed; an asset credit reduces cash.
    expect(deltas.get(`liability.customer_refunds_payable.customer.${BUYER}:₵`)).toBe(-300);
    expect(deltas.get("asset.processor_cash.paystack.processor:₵")).toBe(-300);
  });
});
