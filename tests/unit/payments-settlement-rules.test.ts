import { describe, expect, test } from "bun:test";
import {
  ORDER_STATE_TRANSITIONS,
  PRODUCT_SETTLEMENT_DEFAULTS,
  canTransitionOrder,
  canTransitionTransfer,
  selectReleasableEarnings,
  surfaceForCommerceKind,
  verifyPaymentAgainstOrder,
} from "../../src/server/payments/settlement-rules";

describe("product settlement defaults", () => {
  test("every surface has a refund policy, a holding window and instalment rule", () => {
    for (const defaults of Object.values(PRODUCT_SETTLEMENT_DEFAULTS)) {
      expect(defaults.refundPolicy.summary.length).toBeGreaterThan(20);
      expect(defaults.holdingDays).toBeGreaterThanOrEqual(0);
      expect(["none", "two_equal"]).toContain(defaults.instalments);
    }
  });

  test("a downloadable product and a course follow their own refund policy", () => {
    expect(PRODUCT_SETTLEMENT_DEFAULTS.digital_product.refundPolicy.kind).toBe("full_within_24h");
    expect(PRODUCT_SETTLEMENT_DEFAULTS.course.refundPolicy.kind).toBe(
      "full_within_7d_no_consumption",
    );
    expect(PRODUCT_SETTLEMENT_DEFAULTS.event_ticket.refundPolicy.kind).toBe("full_before_start");
    expect(PRODUCT_SETTLEMENT_DEFAULTS.platform_membership.refundPolicy.kind).toBe(
      "non_refundable",
    );
  });

  test("commerce product kinds map onto a surface", () => {
    expect(surfaceForCommerceKind("course")).toBe("course");
    expect(surfaceForCommerceKind("lesson")).toBe("course");
    expect(surfaceForCommerceKind("community")).toBe("community_membership");
    expect(surfaceForCommerceKind("live")).toBe("event_ticket");
    expect(surfaceForCommerceKind("download")).toBe("digital_product");
    expect(surfaceForCommerceKind("template")).toBe("digital_product");
    expect(surfaceForCommerceKind("bundle")).toBe("digital_product");
  });
});

describe("releasable earnings", () => {
  const now = new Date("2027-01-10T12:00:00.000Z");

  test("splits earnings by the holding window", () => {
    const result = selectReleasableEarnings(
      [
        { settledAt: "2027-01-01T12:00:00.000Z", payableMinor: 4_000 },
        { settledAt: "2027-01-09T12:00:00.000Z", payableMinor: 1_500 },
      ],
      7,
      now,
    );
    expect(result.eligibleMinor).toBe(4_000);
    expect(result.stillHoldingMinor).toBe(1_500);
    expect(result.nextReleaseAt).toBe("2027-01-16T12:00:00.000Z");
  });

  test("a zero-day holding window releases immediately", () => {
    const result = selectReleasableEarnings(
      [{ settledAt: now.toISOString(), payableMinor: 900 }],
      0,
      now,
    );
    expect(result.eligibleMinor).toBe(900);
    expect(result.nextReleaseAt).toBeNull();
  });

  test("ignores an unparsable settlement date rather than releasing it", () => {
    const result = selectReleasableEarnings(
      [{ settledAt: "not-a-date", payableMinor: 500 }],
      7,
      now,
    );
    expect(result.eligibleMinor).toBe(0);
    expect(result.stillHoldingMinor).toBe(0);
  });
});

describe("state machines", () => {
  test("a payout cannot leave a terminal state", () => {
    expect(canTransitionTransfer("processing", "paid")).toBe(true);
    expect(canTransitionTransfer("processing", "failed")).toBe(true);
    expect(canTransitionTransfer("paid", "failed")).toBe(false);
    expect(canTransitionTransfer("failed", "processing")).toBe(false);
    expect(canTransitionTransfer("cancelled", "paid")).toBe(false);
  });

  test("an order moves forward only along the documented transitions", () => {
    expect(canTransitionOrder("pending", "paid")).toBe(true);
    expect(canTransitionOrder("pending", "refunded")).toBe(false);
    expect(canTransitionOrder("paid", "refunded")).toBe(true);
    expect(canTransitionOrder("paid", "pending")).toBe(false);
    expect(canTransitionOrder("refunded", "paid")).toBe(false);
  });

  test("every non-terminal state can reach a terminal state", () => {
    const terminal = Object.entries(ORDER_STATE_TRANSITIONS)
      .filter(([, next]) => next.length === 0)
      .map(([state]) => state);
    expect(terminal).toEqual(["refunded", "failed"]);
  });
});

describe("provider-led verification policy", () => {
  const base = {
    expectedReference: "TSC-1",
    expectedAmountMinor: 10_199,
    expectedCurrency: "GHS",
    verifiedReference: "TSC-1",
    verifiedAmountMinor: 10_199,
    verifiedCurrency: "GHS",
    verifiedStatus: "paid" as const,
  };

  test("accepts an exact match", () => {
    expect(verifyPaymentAgainstOrder(base)).toEqual({ ok: true });
  });

  test("rejects a different reference, amount, currency or status", () => {
    expect(verifyPaymentAgainstOrder({ ...base, verifiedReference: "TSC-2" })).toEqual({
      ok: false,
      reason: "reference_mismatch",
    });
    expect(verifyPaymentAgainstOrder({ ...base, verifiedAmountMinor: 10_198 })).toEqual({
      ok: false,
      reason: "amount_mismatch",
    });
    expect(verifyPaymentAgainstOrder({ ...base, verifiedCurrency: "NGN" })).toEqual({
      ok: false,
      reason: "currency_mismatch",
    });
    expect(verifyPaymentAgainstOrder({ ...base, verifiedStatus: "pending" })).toEqual({
      ok: false,
      reason: "not_paid",
    });
  });
});
