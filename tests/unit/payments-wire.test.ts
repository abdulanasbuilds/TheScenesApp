import { describe, expect, test } from "bun:test";
import {
  checkoutQuoteSchema,
  creatorStatementSchema,
  describeAvailability,
  formatMinorAmount,
  paymentsAvailabilitySchema,
  payoutRunSummarySchema,
  payoutScheduleSummarySchema,
  settlementConfigSummarySchema,
} from "../../src/features/commerce/commerce-wire";

describe("wire schemas reject money that is not integer minor units", () => {
  test("a quote with a fractional amount is refused", () => {
    const quote = {
      productId: "p1",
      currency: "GHS",
      provider: "paystack",
      settlementMethod: "managed",
      baseMinor: 10_000.5,
      customerFeeMinor: 0,
      totalMinor: 10_000,
      commissionMinor: 1_000,
      providerFeeMinor: 195,
      creatorNetMinor: 9_000,
      feesBorneBy: "creator",
      refundPolicy: { kind: "full_within_24h", summary: "Refundable within 24 hours." },
      chargesDisclosed: true,
      expiresAt: null,
    };
    expect(checkoutQuoteSchema.safeParse(quote).success).toBe(false);
    expect(checkoutQuoteSchema.safeParse({ ...quote, baseMinor: 10_000 }).success).toBe(true);
  });

  test("a settlement config cannot claim more than a 100 % commission", () => {
    const config = {
      settlementMethod: "managed",
      currency: "GHS",
      commissionBps: 10_500,
      commissionFlatMinor: 0,
      feesBorneBy: "creator",
      refundPolicyKind: "non_refundable",
      refundPolicySummary: "Not refundable.",
      estimatedProviderFeeMinor: 0,
      accepted: false,
      rejection: null,
    };
    expect(settlementConfigSummarySchema.safeParse(config).success).toBe(false);
    expect(
      settlementConfigSummarySchema.safeParse({ ...config, commissionBps: 1_000 }).success,
    ).toBe(true);
  });

  test("availability and statements validate their documented shapes", () => {
    expect(
      paymentsAvailabilitySchema.safeParse({
        mode: "fixture",
        providers: [],
        anyEnabled: false,
        closedReason: "Payments are running in fixture mode.",
      }).success,
    ).toBe(true);
    expect(
      creatorStatementSchema.safeParse({
        currency: "GHS",
        availableMinor: 0,
        clearingMinor: 0,
        reservedMinor: 0,
        lifetimeEarnedMinor: 0,
        summary: "You have no earnings yet.",
        accounts: [],
        journals: [],
        missing: [],
      }).success,
    ).toBe(true);
  });

  test("a payout run can never claim to be live when it was sandboxed", () => {
    const run = {
      id: "r1",
      payoutId: "p1",
      scheduleId: null,
      windowKey: "2026-W50",
      state: "paid",
      amountMinor: 5_000,
      currency: "GHS",
      executedAs: "sandbox",
      attempt: 1,
      detail: "Test mode.",
      createdAt: "2026-12-15T12:00:00.000Z",
      settledAt: null,
    };
    expect(payoutRunSummarySchema.safeParse(run).success).toBe(true);
    expect(payoutRunSummarySchema.safeParse({ ...run, executedAs: "pretend_live" }).success).toBe(
      false,
    );
  });

  test("a schedule explains its minimum and any refusal", () => {
    expect(
      payoutScheduleSummarySchema.safeParse({
        id: "s1",
        cadence: "weekly",
        weekday: 1,
        dayOfMonth: null,
        providerMinimumMinor: 10_000,
        platformMinimumMinor: 5_000,
        effectiveMinimumMinor: 10_000,
        nextRunAt: null,
        paused: false,
        refusal: null,
      }).success,
    ).toBe(true);
  });
});

describe("plain-language money helpers", () => {
  test("Ghana cedi formatting keeps the minor units exact", () => {
    expect(formatMinorAmount(12_500, "GHS")).toBe("₵125.00");
    expect(formatMinorAmount(5, "GHS")).toBe("₵0.05");
    expect(formatMinorAmount(-500, "GHS")).toBe("-₵5.00");
    expect(formatMinorAmount(1_000, "USD")).toBe("$10.00");
    expect(formatMinorAmount(1_000, "NGN")).toBe("10.00 NGN");
  });

  test("a closed checkout explains itself", () => {
    expect(
      describeAvailability({
        mode: "fixture",
        providers: [],
        anyEnabled: false,
        closedReason: "No payment processor is configured yet, so checkout is closed.",
      }),
    ).toBe("No payment processor is configured yet, so checkout is closed.");
    expect(
      describeAvailability({
        mode: "test_keys",
        providers: [],
        anyEnabled: true,
        closedReason: null,
      }),
    ).toBe("Payments are open.");
  });
});
