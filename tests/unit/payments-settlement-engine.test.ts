import { describe, expect, test } from "bun:test";
import {
  SettlementError,
  assertSettlementMethod,
  computeWithdrawalFee,
  effectiveWithdrawalMinimum,
  planSettlement,
  splitWithdrawal,
} from "../../src/server/payments/settlement-engine";

/**
 * The dual settlement engine.
 *
 * The brief's hard rule is "exactly one settlement method per order". These tests assert that a
 * direct split never leaves a platform-managed payable, that a managed sale never routes a split, that
 * the arithmetic adds up to the buyer total in both modes, and that an unsupported configuration fails
 * instead of silently falling back to the other method.
 */

const SUBACCOUNT = "ACCT_creator_123";
const friendly = { percentBasisPoints: 500, fixedMinor: 0, planCode: "creator" };
const absorbed = { mode: "absorbed", rateBasisPoints: 195, maxFeeMinor: null } as const;
const customerPays = { mode: "customer_pays", rateBasisPoints: 195, maxFeeMinor: null } as const;

describe("direct split", () => {
  test("never credits a platform-managed creator payable", () => {
    const plan = planSettlement({
      provider: "paystack",
      currency: "GHS",
      baseMinor: 10_000,
      commission: friendly,
      method: "direct_split",
      split: { subaccountCode: SUBACCOUNT, bankAccountVerified: true },
      processingFee: customerPays,
    });

    expect(plan.__settlement).toBe("direct_split");
    expect(plan.split).toEqual({ subaccountCode: SUBACCOUNT, amountMinor: plan.creatorNetMinor });
    expect(plan.holding).toBeUndefined();
    // The whole buyer total is accounted for by the processor fee, the creator share and the commission.
    expect(plan.processorFeeMinor + plan.split!.amountMinor + plan.commissionMinor).toBe(
      plan.buyerTotalMinor,
    );
  });

  test("refuses a split without a verified subaccount", () => {
    expect(() =>
      planSettlement({
        provider: "paystack",
        currency: "GHS",
        baseMinor: 10_000,
        commission: friendly,
        method: "direct_split",
        processingFee: customerPays,
      }),
    ).toThrow(SettlementError);

    expect(() =>
      planSettlement({
        provider: "paystack",
        currency: "GHS",
        baseMinor: 10_000,
        commission: friendly,
        method: "direct_split",
        split: { subaccountCode: SUBACCOUNT, bankAccountVerified: false },
        processingFee: customerPays,
      }),
    ).toThrow(/verified/);
  });

  test("refuses a split combined with an absorbed fee", () => {
    expect(() =>
      planSettlement({
        provider: "paystack",
        currency: "GHS",
        baseMinor: 10_000,
        commission: friendly,
        method: "direct_split",
        split: { subaccountCode: SUBACCOUNT, bankAccountVerified: true },
        processingFee: absorbed,
      }),
    ).toThrow(/absorb/);
  });
});

describe("managed settlement", () => {
  test("creates a payable net of commission and the processor fee", () => {
    const plan = planSettlement({
      provider: "flutterwave",
      currency: "GHS",
      baseMinor: 10_000,
      commission: friendly,
      method: "managed",
      processingFee: customerPays,
      holding: { days: 7 },
      withdrawalFeeBearer: "creator",
    });

    expect(plan.__settlement).toBe("managed");
    expect(plan.split).toBeUndefined();
    expect(plan.holding).toEqual({ days: 7 });
    expect(plan.withdrawalFeeBearer).toBe("creator");
    expect(plan.creatorNetMinor).toBe(
      plan.buyerTotalMinor - plan.processorFeeMinor - plan.commissionMinor,
    );
    expect(plan.commissionMinor).toBe(500);
  });

  test("a fixed commission is added to the percentage commission", () => {
    const plan = planSettlement({
      provider: "flutterwave",
      currency: "GHS",
      baseMinor: 5_000,
      commission: { percentBasisPoints: 500, fixedMinor: 300, planCode: "creator" },
      method: "managed",
      processingFee: customerPays,
    });
    expect(plan.commissionMinor).toBe(250 + 300);
  });

  test("an absorbed fee leaves the buyer at the price and costs the platform", () => {
    const plan = planSettlement({
      provider: "flutterwave",
      currency: "GHS",
      baseMinor: 10_000,
      commission: friendly,
      method: "managed",
      processingFee: absorbed,
    });
    expect(plan.buyerTotalMinor).toBe(10_000);
    expect(plan.processorFeeMinor).toBe(195);
    expect(plan.creatorNetMinor + plan.processorFeeMinor + plan.commissionMinor).toBe(10_000);
  });

  test("rejects a commission that would leave nothing for the creator", () => {
    expect(() =>
      planSettlement({
        provider: "flutterwave",
        currency: "GHS",
        baseMinor: 1_000,
        commission: { percentBasisPoints: 9_900, fixedMinor: 0, planCode: "custom" },
        method: "managed",
        processingFee: absorbed,
      }),
    ).toThrow(SettlementError);
  });

  test("rejects an out-of-range holding window", () => {
    expect(() =>
      planSettlement({
        provider: "flutterwave",
        currency: "GHS",
        baseMinor: 1_000,
        commission: friendly,
        method: "managed",
        processingFee: customerPays,
        holding: { days: 365 },
      }),
    ).toThrow(/holding/);
  });
});

describe("exactly one method per order", () => {
  test("a plan cannot be reinterpreted as the other method", () => {
    const managed = planSettlement({
      provider: "flutterwave",
      currency: "GHS",
      baseMinor: 1_000,
      commission: friendly,
      method: "managed",
      processingFee: customerPays,
    });
    expect(() => assertSettlementMethod(managed, "direct_split")).toThrow(/settled as managed/);
    expect(() => assertSettlementMethod(managed, "managed")).not.toThrow();
  });

  test("both methods are labelled by the plan itself", () => {
    expect(
      planSettlement({
        provider: "paystack",
        currency: "GHS",
        baseMinor: 1_000,
        commission: friendly,
        method: "managed",
        processingFee: customerPays,
      }).__settlement,
    ).toBe("managed");
  });
});

describe("withdrawal limits and fees", () => {
  test("the minimum is the larger of the platform and provider minimum", () => {
    expect(
      effectiveWithdrawalMinimum({ platformMinimumMinor: 5_000, providerMinimumMinor: 100 }),
    ).toBe(5_000);
    expect(
      effectiveWithdrawalMinimum({ platformMinimumMinor: 1_000, providerMinimumMinor: 5_000 }),
    ).toBe(5_000);
  });

  test("the fee is a percentage plus a flat amount, rounded upward", () => {
    expect(computeWithdrawalFee({ amountMinor: 10_000, basisPoints: 100, flatMinor: 200 })).toBe(
      300,
    );
    expect(computeWithdrawalFee({ amountMinor: 333, basisPoints: 100, flatMinor: 0 })).toBe(4);
    expect(computeWithdrawalFee({ amountMinor: 10_000, basisPoints: 0, flatMinor: 0 })).toBe(0);
  });

  test("the fee can never exceed the withdrawal", () => {
    expect(computeWithdrawalFee({ amountMinor: 100, basisPoints: 2_500, flatMinor: 5_000 })).toBe(
      100,
    );
  });

  test("a creator-borne fee is deducted and a platform-borne fee is not", () => {
    expect(splitWithdrawal({ amountMinor: 10_000, feeMinor: 300, bearer: "creator" })).toEqual({
      creatorReceivesMinor: 9_700,
      platformKeepsMinor: 300,
    });
    expect(splitWithdrawal({ amountMinor: 10_000, feeMinor: 300, bearer: "platform" })).toEqual({
      creatorReceivesMinor: 10_000,
      platformKeepsMinor: 0,
    });
  });

  test("a withdrawal that the fee would consume entirely is refused", () => {
    expect(() => splitWithdrawal({ amountMinor: 200, feeMinor: 200, bearer: "creator" })).toThrow(
      SettlementError,
    );
  });
});
