import { describe, expect, test } from "bun:test";
import {
  applyBasisPointsDown,
  applyBasisPointsUp,
  computeProcessingFee,
  grossedUpFeeMinor,
  isValidBasisPoints,
  percentToBasisPoints,
  processorCharge,
} from "../../src/server/payments/processing-fee";

/**
 * Processing-fee arithmetic.
 *
 * A wrong gross-up mis-charges every buyer, so the documented example (a 1.95 % processor rate) is
 * asserted explicitly, together with the cap behaviour and the integer-only guarantee.
 */

describe("basis points", () => {
  test("accepts 0–100 % only", () => {
    expect(isValidBasisPoints(0)).toBe(true);
    expect(isValidBasisPoints(195)).toBe(true);
    expect(isValidBasisPoints(10_000)).toBe(true);
    expect(isValidBasisPoints(10_001)).toBe(false);
    expect(isValidBasisPoints(-1)).toBe(false);
    expect(isValidBasisPoints(1.5)).toBe(false);
    expect(isValidBasisPoints("195")).toBe(false);
  });

  test("parses a published percentage string", () => {
    expect(percentToBasisPoints("1.95%")).toBe(195);
    expect(percentToBasisPoints("1.95")).toBe(195);
    expect(percentToBasisPoints("2")).toBe(200);
    expect(percentToBasisPoints("0.5")).toBe(50);
    expect(percentToBasisPoints("1.955")).toBeNull();
    expect(percentToBasisPoints("fee")).toBeNull();
    expect(percentToBasisPoints(195)).toBeNull();
  });

  test("rounds up for a charge and down for a commission", () => {
    expect(applyBasisPointsUp(10_000, 195)).toBe(195);
    expect(applyBasisPointsUp(1, 195)).toBe(1);
    expect(applyBasisPointsUp(3, 50)).toBe(1);
    expect(applyBasisPointsDown(3, 50)).toBe(0);
    expect(applyBasisPointsDown(10_000, 500)).toBe(500);
  });
});

describe("grossing up a processor rate", () => {
  test("matches hand-checked examples", () => {
    // 1.95 % of a 10 000 gross would be 195; grossing up 10 000 must produce exactly 195 + 200.
    expect(grossedUpFeeMinor(10_000, 195)).toBe(199);
    expect(grossedUpFeeMinor(100, 195)).toBe(2);
    expect(grossedUpFeeMinor(0, 195)).toBe(0);
    expect(grossedUpFeeMinor(10_000, 0)).toBe(0);
  });

  test("the buyer fee always covers exactly the processor charge at the grossed-up total", () => {
    for (const base of [1, 99, 100, 1_500, 10_000, 123_456]) {
      const fee = grossedUpFeeMinor(base, 195);
      expect(processorCharge(base + fee, 195, null)).toBe(fee);
    }
  });

  test("uses integer arithmetic only for large amounts", () => {
    const base = 999_999_999;
    const fee = grossedUpFeeMinor(base, 195);
    expect(Number.isInteger(fee)).toBe(true);
    expect(processorCharge(base + fee, 195, null)).toBe(fee);
  });

  test("rejects a full unit and invalid inputs", () => {
    expect(() => grossedUpFeeMinor(100, 10_000)).toThrow();
    expect(() => grossedUpFeeMinor(-1, 195)).toThrow();
  });
});

describe("processing-fee policy", () => {
  test("customer_pays adds the grossed-up fee on top of the price", () => {
    const result = computeProcessingFee({
      baseMinor: 10_000,
      policy: { mode: "customer_pays", rateBasisPoints: 195, maxFeeMinor: null },
    });
    expect(result.baseMinor).toBe(10_000);
    expect(result.customerFeeMinor).toBe(199);
    expect(result.buyerTotalMinor).toBe(10_199);
    expect(result.processorFeeMinor).toBe(199);
    expect(result.processorFeeResidualMinor).toBe(0);
    expect(result.capped).toBe(false);
  });

  test("absorbed keeps the buyer at the price and reports the cost", () => {
    const result = computeProcessingFee({
      baseMinor: 10_000,
      policy: { mode: "absorbed", rateBasisPoints: 195, maxFeeMinor: null },
    });
    expect(result.customerFeeMinor).toBe(0);
    expect(result.buyerTotalMinor).toBe(10_000);
    expect(result.processorFeeMinor).toBe(195);
  });

  test("a documented cap keeps the processor charge within it", () => {
    const capped = computeProcessingFee({
      baseMinor: 1_000_000,
      policy: { mode: "customer_pays", rateBasisPoints: 195, maxFeeMinor: 5_000 },
    });
    expect(capped.capped).toBe(true);
    // The disclosed fee never asks the buyer for more than the processor can take, and the processor's
    // charge is clamped to the documented cap.
    expect(capped.customerFeeMinor).toBe(0);
    expect(capped.buyerTotalMinor).toBe(capped.baseMinor);
    expect(capped.processorFeeMinor).toBeLessThanOrEqual(5_000);
  });

  test("never produces a negative fee or a fractional minor unit", () => {
    for (const base of [1, 2, 7, 250, 10_000, 99_999]) {
      const result = computeProcessingFee({
        baseMinor: base,
        policy: { mode: "customer_pays", rateBasisPoints: 195, maxFeeMinor: null },
      });
      expect(result.customerFeeMinor).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(result.customerFeeMinor)).toBe(true);
      expect(Number.isInteger(result.buyerTotalMinor)).toBe(true);
    }
  });
});
