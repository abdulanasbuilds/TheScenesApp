import { describe, expect, test } from "bun:test";
import {
  canTransitionDispute,
  canTransitionRefund,
  disputeDeadline,
  evaluateRefund,
  type RefundEligibilityInput,
} from "../../src/server/payments/refund-policy";

const PAID_AT = "2027-01-04T10:00:00.000Z";

function refundInput(overrides: Partial<RefundEligibilityInput>): RefundEligibilityInput {
  return {
    policyKind: "full_within_24h",
    paidAt: PAID_AT,
    startsAt: null,
    now: new Date("2027-01-04T20:00:00.000Z"),
    amountMinor: 10_000,
    refundedMinor: 0,
    consumed: false,
    openDisputes: 0,
    ...overrides,
  };
}

describe("refund eligibility", () => {
  test("refunds the full amount inside the 24-hour window", () => {
    expect(evaluateRefund(refundInput({}))).toEqual({
      allowed: true,
      amountMinor: 10_000,
      reason: "within_policy",
    });
  });

  test("refuses once the window has passed", () => {
    const result = evaluateRefund(refundInput({ now: new Date("2027-01-05T10:00:01.000Z") }));
    expect(result).toMatchObject({ allowed: false, reason: "outside_window" });
  });

  test("refuses a product the buyer already used", () => {
    expect(evaluateRefund(refundInput({ consumed: true }))).toMatchObject({
      allowed: false,
      reason: "product_consumed",
    });
  });

  test("a course refunds in full for seven days only if it was not started", () => {
    const policy = "full_within_7d_no_consumption" as const;
    expect(
      evaluateRefund(
        refundInput({ policyKind: policy, now: new Date("2027-01-10T10:00:00.000Z") }),
      ),
    ).toMatchObject({ allowed: true });
    expect(
      evaluateRefund(
        refundInput({ policyKind: policy, now: new Date("2027-01-11T11:00:00.000Z") }),
      ),
    ).toMatchObject({ allowed: false, reason: "outside_window" });
    expect(evaluateRefund(refundInput({ policyKind: policy, consumed: true }))).toMatchObject({
      allowed: false,
      reason: "product_consumed",
    });
  });

  test("an event ticket refunds until the event starts, not after", () => {
    const policy = "full_before_start" as const;
    const startsAt = "2027-01-20T18:00:00.000Z";
    expect(
      evaluateRefund(
        refundInput({ policyKind: policy, startsAt, now: new Date("2027-01-19T00:00:00.000Z") }),
      ),
    ).toMatchObject({ allowed: true });
    expect(
      evaluateRefund(
        refundInput({ policyKind: policy, startsAt, now: new Date("2027-01-20T18:00:00.000Z") }),
      ),
    ).toMatchObject({ allowed: false, reason: "already_started" });
  });

  test("a non-refundable purchase is refused whatever the timing", () => {
    expect(evaluateRefund(refundInput({ policyKind: "non_refundable" }))).toMatchObject({
      allowed: false,
      reason: "non_refundable",
    });
  });

  test("never refunds more than is left on the order", () => {
    expect(
      evaluateRefund(refundInput({ refundedMinor: 4_000, requestedMinor: 7_000 })),
    ).toMatchObject({
      allowed: false,
      reason: "amount_exceeds_remaining",
    });
    expect(
      evaluateRefund(refundInput({ refundedMinor: 4_000, requestedMinor: 6_000 })),
    ).toMatchObject({
      allowed: true,
      amountMinor: 6_000,
    });
    expect(evaluateRefund(refundInput({ refundedMinor: 10_000 }))).toMatchObject({
      allowed: false,
      reason: "nothing_left_to_refund",
    });
  });

  test("an open dispute blocks refunds so a buyer is never paid twice", () => {
    expect(evaluateRefund(refundInput({ openDisputes: 1 }))).toMatchObject({
      allowed: false,
      reason: "dispute_open",
    });
  });

  test("refuses a zero or fractional request", () => {
    expect(evaluateRefund(refundInput({ requestedMinor: 0 }))).toMatchObject({
      allowed: false,
      reason: "invalid_amount",
    });
    expect(evaluateRefund(refundInput({ requestedMinor: 10.5 }))).toMatchObject({
      allowed: false,
      reason: "invalid_amount",
    });
  });
});

describe("refund and dispute state machines", () => {
  test("a refund moves requested → approved → processing → refunded", () => {
    expect(canTransitionRefund("requested", "approved")).toBe(true);
    expect(canTransitionRefund("approved", "processing")).toBe(true);
    expect(canTransitionRefund("processing", "refunded")).toBe(true);
    expect(canTransitionRefund("requested", "refunded")).toBe(false);
    expect(canTransitionRefund("refunded", "processing")).toBe(false);
    expect(canTransitionRefund("refused", "approved")).toBe(false);
  });

  test("a failed provider refund may be retried, a refused one may not", () => {
    expect(canTransitionRefund("failed", "processing")).toBe(true);
    expect(canTransitionRefund("refused", "processing")).toBe(false);
  });

  test("a dispute reaches a decision only through review", () => {
    expect(canTransitionDispute("open", "under_review")).toBe(true);
    expect(canTransitionDispute("under_review", "won")).toBe(true);
    expect(canTransitionDispute("under_review", "lost")).toBe(true);
    expect(canTransitionDispute("open", "won")).toBe(false);
    expect(canTransitionDispute("lost", "won")).toBe(false);
  });
});

describe("dispute answer windows", () => {
  test("a Paystack dispute reports the 16-hour deadline and turns urgent near the end", () => {
    const early = disputeDeadline({
      provider: "paystack",
      openedAt: "2027-01-04T00:00:00.000Z",
      now: new Date("2027-01-04T04:00:00.000Z"),
      responsesUsed: 0,
    });
    expect(early.selfService).toBe(true);
    expect(early.dueAt).toBe("2027-01-04T16:00:00.000Z");
    expect(early.hoursLeft).toBe(12);
    expect(early.urgent).toBe(false);

    const late = disputeDeadline({
      provider: "paystack",
      openedAt: "2027-01-04T00:00:00.000Z",
      now: new Date("2027-01-04T14:00:00.000Z"),
      responsesUsed: 0,
    });
    expect(late.urgent).toBe(true);
  });

  test("exhausted responses and a closed window are both urgent", () => {
    expect(
      disputeDeadline({
        provider: "paystack",
        openedAt: "2027-01-04T00:00:00.000Z",
        now: new Date("2027-01-04T01:00:00.000Z"),
        responsesUsed: 3,
      }).urgent,
    ).toBe(true);
    const closed = disputeDeadline({
      provider: "paystack",
      openedAt: "2027-01-04T00:00:00.000Z",
      now: new Date("2027-01-05T00:00:00.000Z"),
      responsesUsed: 0,
    });
    expect(closed.urgent).toBe(true);
    expect(closed.message).toContain("window has closed");
  });

  test("a Flutterwave chargeback is not answerable in-product and says so", () => {
    const result = disputeDeadline({
      provider: "flutterwave",
      openedAt: "2027-01-04T00:00:00.000Z",
      now: new Date("2027-01-04T01:00:00.000Z"),
      responsesUsed: 0,
    });
    expect(result.selfService).toBe(false);
    expect(result.dueAt).toBeNull();
    expect(result.message).toContain("support team");
  });
});
