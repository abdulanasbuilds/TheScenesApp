import { describe, expect, test } from "bun:test";
import {
  CREATOR_REFUND_POLICY_OPTIONS,
  PLAN_COMMISSIONS,
  PLATFORM_CEILING_BPS,
  evaluateCommission,
  planCommission,
  refundPolicyAllowed,
} from "../../src/server/payments/commission-policy";

describe("plan rates are recorded once", () => {
  test("ADR-047 rates", () => {
    expect(PLAN_COMMISSIONS.free.commissionBps).toBe(1_000);
    expect(PLAN_COMMISSIONS.creator.commissionBps).toBe(500);
    expect(PLAN_COMMISSIONS.studio.commissionBps).toBe(200);
  });

  test("an unknown plan falls back to Free rather than to zero commission", () => {
    expect(planCommission("enterprise-lite").planCode).toBe("free");
    expect(planCommission("STUDIO").commissionBps).toBe(200);
  });
});

describe("commission decisions", () => {
  const base = 50_000;

  test("a creator may not undercut the plan they are on", () => {
    const decision = evaluateCommission({
      planCode: "studio",
      requestedBps: 100,
      requestedFlatMinor: 0,
      baseMinor: base,
    });
    if (decision.accepted) throw new Error("expected refusal");
    expect(decision.reason).toBe("below_plan_floor");
    expect(decision.message).toContain("the rate for the Studio plan");
  });

  test("paying more than the plan rate is allowed and disclosed", () => {
    const decision = evaluateCommission({
      planCode: "studio",
      requestedBps: 500,
      requestedFlatMinor: 0,
      baseMinor: base,
    });
    if (!decision.accepted) throw new Error("expected acceptance");
    expect(decision.notes[0]).toContain("above the Studio plan rate");
  });

  test("the plan rate itself is accepted", () => {
    const decision = evaluateCommission({
      planCode: "creator",
      requestedBps: 500,
      requestedFlatMinor: 0,
      baseMinor: base,
    });
    expect(decision.accepted).toBe(true);
    if (!decision.accepted) throw new Error("expected acceptance");
    expect(decision.commissionBps).toBe(500);
    expect(decision.notes).toEqual([]);
  });

  test("a creator may choose to pay more, and is told when they do", () => {
    const decision = evaluateCommission({
      planCode: "creator",
      requestedBps: 700,
      requestedFlatMinor: 100,
      baseMinor: base,
    });
    expect(decision.accepted).toBe(true);
    if (!decision.accepted) throw new Error("expected acceptance");
    expect(decision.commissionBps).toBe(700);
    expect(decision.commissionFlatMinor).toBe(100);
    expect(decision.notes[0]).toContain("above the Creator plan rate");
  });

  test("the platform ceiling and the sale bound both hold", () => {
    const above = evaluateCommission({
      planCode: "free",
      requestedBps: PLATFORM_CEILING_BPS + 1,
      requestedFlatMinor: 0,
      baseMinor: base,
    });
    expect(above.accepted).toBe(false);

    const consumesSale = evaluateCommission({
      planCode: "free",
      requestedBps: 5_000,
      requestedFlatMinor: base,
      baseMinor: base,
    });
    expect(consumesSale.accepted).toBe(false);
  });

  test("fractional money is refused", () => {
    expect(
      evaluateCommission({
        planCode: "free",
        requestedBps: 1_000,
        requestedFlatMinor: 0.5,
        baseMinor: base,
      }).accepted,
    ).toBe(false);
    expect(
      evaluateCommission({
        planCode: "free",
        requestedBps: 1_000.5,
        requestedFlatMinor: 0,
        baseMinor: base,
      }).accepted,
    ).toBe(false);
  });
});

describe("refund policies a creator may choose", () => {
  test("a course may not be made non-refundable", () => {
    expect(refundPolicyAllowed("full_within_7d_no_consumption", "non_refundable").allowed).toBe(
      false,
    );
    expect(refundPolicyAllowed("full_within_7d_no_consumption", "full_within_24h").allowed).toBe(
      true,
    );
  });

  test("tickets stay refundable until the event starts", () => {
    expect(refundPolicyAllowed("full_before_start", "non_refundable").allowed).toBe(false);
    expect(CREATOR_REFUND_POLICY_OPTIONS.full_before_start).not.toContain("non_refundable");
  });

  test("an unknown requested policy is refused with the allowed list", () => {
    const result = refundPolicyAllowed("full_within_24h", "refund_forever");
    expect(result.allowed).toBe(false);
    expect(result.message).toContain("full_within_24h");
  });
});
