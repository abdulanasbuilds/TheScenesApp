import { describe, expect, test } from "bun:test";
import {
  adminBalances,
  creatorStatement,
  describeStatement,
} from "../../src/server/payments/ledger-statement";

const WS = "11111111-1111-4111-8111-111111111111";
const BUYER = "22222222-2222-4222-8222-222222222222";

function balance(slug: string, balanceMinor: number, ownerId: string | null = WS) {
  return {
    accountCode: `liability.${slug}.creator.${ownerId}:₵`,
    slug,
    ownerId,
    currency: "GHS" as const,
    balanceMinor,
  };
}

describe("creator statement", () => {
  test("available is the payable balance and clearing is separate", () => {
    const statement = creatorStatement({
      accounts: [balance("creator_payable", 12_500), balance("creator_unsettled", 4_000)],
      journals: [],
    });
    expect(statement.availableMinor).toBe(12_500);
    expect(statement.clearingMinor).toBe(4_000);
    expect(statement.reservedMinor).toBe(0);
    expect(statement.lifetimeEarnedMinor).toBe(16_500);
    expect(statement.missing).toEqual([]);
    expect(describeStatement(statement)).toBe(
      "₵125.00 is ready to withdraw. Another ₵40.00 is still clearing.",
    );
  });

  test("only clearing money explains the wait instead of claiming a balance", () => {
    const statement = creatorStatement({
      accounts: [balance("creator_unsettled", 4_000)],
      journals: [],
    });
    expect(statement.availableMinor).toBe(0);
    expect(statement.missing).toEqual(["creator_payable"]);
    expect(describeStatement(statement)).toContain("on its way");
  });

  test("a reserved withdrawal is reported, never counted as available", () => {
    const statement = creatorStatement({
      accounts: [balance("creator_payable", 0), balance("creator_withdrawals_payable", 9_900)],
      journals: [],
    });
    expect(statement.availableMinor).toBe(0);
    expect(statement.reservedMinor).toBe(9_900);
    expect(statement.lifetimeEarnedMinor).toBe(9_900);
    expect(describeStatement(statement)).toContain("reserved for a withdrawal");
  });

  test("a negative payable is reported as it is, not clamped to zero", () => {
    const statement = creatorStatement({
      accounts: [balance("creator_payable", -500)],
      journals: [],
    });
    expect(statement.availableMinor).toBe(-500);
    expect(statement.lifetimeEarnedMinor).toBe(0);
  });

  test("journals are labelled from the creator's own line", () => {
    const statement = creatorStatement({
      accounts: [balance("creator_payable", 500)],
      journals: [
        {
          journalId: `order:abc`,
          currency: "GHS",
          entries: [
            {
              accountCode: "asset.processor_cash.processor.paystack:₵",
              side: "debit",
              amountMinor: 10_000,
            },
            {
              accountCode: `liability.creator_payable.creator.${WS}:₵`,
              side: "credit",
              amountMinor: 9_000,
            },
            {
              accountCode: "revenue.platform_commission.platform:₵",
              side: "credit",
              amountMinor: 1_000,
            },
          ],
        },
        {
          journalId: `payout:xyz`,
          currency: "GHS",
          entries: [
            {
              accountCode: `liability.creator_payable.creator.${WS}:₵`,
              side: "debit",
              amountMinor: 8_500,
            },
            {
              accountCode: "asset.processor_cash.processor.paystack:₵",
              side: "credit",
              amountMinor: 8_500,
            },
          ],
        },
      ],
    });
    expect(statement.journals.map((entry) => entry.label)).toEqual(["Sale", "Withdrawal"]);
    expect(statement.journals.map((entry) => entry.direction)).toEqual(["in", "out"]);
    expect(statement.journals.map((entry) => entry.amountMinor)).toEqual([9_000, 8_500]);
  });

  test("a journal that does not touch the creator is labelled internal", () => {
    const statement = creatorStatement({
      accounts: [],
      journals: [
        {
          journalId: "adjustment:abc",
          currency: "GHS",
          entries: [
            {
              accountCode: "asset.processor_cash.processor.paystack:₵",
              side: "debit",
              amountMinor: 100,
            },
            {
              accountCode: "revenue.platform_commission.platform:₵",
              side: "credit",
              amountMinor: 100,
            },
          ],
        },
      ],
    });
    expect(statement.journals[0]?.direction).toBe("internal");
    expect(statement.journals[0]?.label).toBe("Adjustment");
  });
});

describe("platform balances", () => {
  test("sums the accounts it was given", () => {
    const totals = adminBalances([
      {
        workspaceId: WS,
        accounts: [
          balance("creator_payable", 10_000),
          balance("creator_unsettled", 2_000),
          {
            accountCode: "revenue.platform_commission.platform:₵",
            slug: "platform_commission",
            ownerId: null,
            currency: "GHS",
            balanceMinor: 1_500,
          },
          {
            accountCode: "expense.processor_fee_expense.processor.paystack:₵",
            slug: "processor_fee_expense.paystack",
            ownerId: null,
            currency: "GHS",
            balanceMinor: 350,
          },
          {
            accountCode: "asset.processor_cash.processor.paystack:₵",
            slug: "processor_cash.paystack",
            ownerId: null,
            currency: "GHS",
            balanceMinor: 11_850,
          },
        ],
      },
      { workspaceId: BUYER, accounts: [balance("creator_payable", 5, BUYER)] },
    ]);
    expect(totals.totalCreatorPayableMinor).toBe(10_005);
    expect(totals.totalCreatorUnsettledMinor).toBe(2_000);
    expect(totals.totalCommissionMinor).toBe(1_500);
    expect(totals.totalProcessorFeesMinor).toBe(350);
    expect(totals.processorCashMinor).toBe(11_850);
    expect(totals.accountsRead).toBe(6);
  });

  test("no accounts reads as no accounts, not as a zero balance", () => {
    const totals = adminBalances([]);
    expect(totals.accountsRead).toBe(0);
    expect(totals.totalCreatorPayableMinor).toBe(0);
  });
});
