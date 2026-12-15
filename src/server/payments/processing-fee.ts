/**
 * Processing-fee arithmetic for processor-declared rates.
 *
 * A processor that charges `r` of the gross amount keeps `r × gross`. To disclose a fee the customer
 * pays on top of a fixed price `P` while still sending the processor its `r` of the *gross*, the fee
 * is grossed up: `fee = P × r ÷ (1 − r)`. The platform never guesses a processor's rate: the rate comes
 * from an admin-entered, provider-declared schedule row.
 *
 * All functions work in integer minor units. Rounding is always upward so the platform never absorbs a
 * fraction of a minor unit, and the fee is capped so the buyer amount stays within the processor's
 * documented maximum charge.
 */

export type RateBasisPoints = number;

/** 1 basis point = 0.01 %. All rates are integer basis points; 195 = 1.95 %. */
export function isValidBasisPoints(value: unknown): value is RateBasisPoints {
  return (
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 10_000
  );
}

/** Adds a percentage of `amountMinor`, rounding upward to the next minor unit. */
export function applyBasisPointsUp(amountMinor: number, basisPoints: RateBasisPoints): number {
  assertMinor(amountMinor, "amount");
  if (!isValidBasisPoints(basisPoints)) throw new Error("basis_points_invalid");
  return Number(ceilDiv(BigInt(amountMinor) * BigInt(basisPoints), 10000n));
}

/** A percentage of `amountMinor`, rounded down. Used for the platform commission. */
export function applyBasisPointsDown(amountMinor: number, basisPoints: RateBasisPoints): number {
  assertMinor(amountMinor, "amount");
  if (!isValidBasisPoints(basisPoints)) throw new Error("basis_points_invalid");
  return Number((BigInt(amountMinor) * BigInt(basisPoints)) / 10000n);
}

/**
 * Gross up a processor rate over a base price.
 *
 * `grossedUpFee(P, r) = ceil(P × r ÷ (1 − r))` computed with integer arithmetic:
 * `ceil(P × r ÷ (10000 − r))`.
 */
export function grossedUpFeeMinor(baseMinor: number, basisPoints: RateBasisPoints): number {
  assertMinor(baseMinor, "base");
  if (!isValidBasisPoints(basisPoints)) throw new Error("basis_points_invalid");
  if (basisPoints === 0 || baseMinor === 0) return 0;
  if (basisPoints >= 10000) throw new Error("basis_points_cannot_be_a_full_unit");
  return ceilDiv(BigInt(baseMinor) * BigInt(basisPoints), BigInt(10000 - basisPoints));
}

export type ProcessingFeePolicy = Readonly<{
  mode: "customer_pays" | "absorbed";
  /** Processor rate charged on the gross amount, as basis points of the buyer total. */
  rateBasisPoints: RateBasisPoints;
  /** Highest fee the processor documents for one charge, or null when uncapped. */
  maxFeeMinor: number | null;
}>;

export type ProcessingFeeBreakdown = Readonly<{
  baseMinor: number;
  customerFeeMinor: number;
  buyerTotalMinor: number;
  /** The amount the processor will actually collect from the gross, after rounding. */
  processorFeeMinor: number;
  /** Platform margin created when the disclosed fee is capped or rounded upward (>= 0). */
  processorFeeResidualMinor: number;
  capped: boolean;
}>;

/**
 * Compute the disclosed customer-paid fee for a base price.
 *
 * `buyerTotal = base + fee`, where `fee` is the grossed-up rate, adjusted when the policy documents a
 * cap on the processor's own charge (a cap of `M` means the processor keeps at most `M`). When the
 * uncapped grossed-up fee would push the processor charge beyond `M`, the buyer total is bounded by the
 * largest gross the processor will charge within the cap, so the buyer is never charged a fee the
 * processor cannot take. A capped sale can leave part of the disclosed fee uncovered by the processor;
 * that shortfall is a platform cost and is reported separately by the caller.
 */
export function computeProcessingFee(input: {
  baseMinor: number;
  policy: ProcessingFeePolicy;
}): ProcessingFeeBreakdown {
  const { baseMinor, policy } = input;
  assertMinor(baseMinor, "base");
  if (!isValidBasisPoints(policy.rateBasisPoints)) throw new Error("basis_points_invalid");
  if (policy.maxFeeMinor !== null) assertMinor(policy.maxFeeMinor, "max_fee");

  if (policy.mode === "absorbed") {
    return Object.freeze({
      baseMinor,
      customerFeeMinor: 0,
      buyerTotalMinor: baseMinor,
      processorFeeMinor: processorCharge(baseMinor, policy.rateBasisPoints, policy.maxFeeMinor),
      processorFeeResidualMinor: 0,
      capped: false,
    });
  }

  const uncapped = grossedUpFeeMinor(baseMinor, policy.rateBasisPoints);
  let customerFeeMinor = uncapped;
  let capped = false;

  if (policy.maxFeeMinor !== null) {
    // A cap on the processor's charge `c = ceil(G × r)` means `G ≤ M`. The largest gross whose
    // rounded charge is within the cap is therefore floor(M × 10000 ÷ r).
    const maxGross = Number((BigInt(policy.maxFeeMinor) * 10000n) / BigInt(policy.rateBasisPoints));
    const maxTotal = Math.max(baseMinor, maxGross);
    if (baseMinor + uncapped > maxTotal) {
      customerFeeMinor = maxTotal - baseMinor;
      capped = true;
    }
  }

  const buyerTotalMinor = baseMinor + customerFeeMinor;
  const processorFeeMinor = processorCharge(
    buyerTotalMinor,
    policy.rateBasisPoints,
    policy.maxFeeMinor,
  );

  // The margin only exists when the processor's rounded charge is smaller than the disclosed fee.
  // When a cap leaves part of the fee uncovered, the shortfall is a platform cost, not a margin, so
  // the residual is floored at zero: buyer total = processor fee + residual + platform cost.
  const processorFeeResidualMinor = Math.max(0, customerFeeMinor - processorFeeMinor);

  return Object.freeze({
    baseMinor,
    customerFeeMinor,
    buyerTotalMinor,
    processorFeeMinor,
    processorFeeResidualMinor,
    capped,
  });
}

/** What the processor keeps from a gross amount, honouring an optional documented cap. */
export function processorCharge(
  grossMinor: number,
  basisPoints: RateBasisPoints,
  maxFeeMinor: number | null,
): number {
  assertMinor(grossMinor, "gross");
  const charge = applyBasisPointsUp(grossMinor, basisPoints);
  return maxFeeMinor === null ? charge : Math.min(charge, maxFeeMinor);
}

/**
 * Convert a processor's published percentage string (e.g. "1.95" or "1.95%") into basis points.
 * Returns null rather than guessing when the value is not a percentage with at most two decimals.
 */
export function percentToBasisPoints(value: unknown): RateBasisPoints | null {
  if (typeof value !== "string") return null;
  const match = /^\s*(\d{1,3})(?:\.(\d{1,2}))?\s*%?\s*$/.exec(value);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const basisPoints = whole * 100 + Number(fraction);
  return isValidBasisPoints(basisPoints) ? basisPoints : null;
}

function assertMinor(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label}_must_be_non_negative_integer_minor_units`);
  }
}

function ceilDiv(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) throw new Error("denominator_must_be_positive");
  return Number((numerator + denominator - 1n) / denominator);
}
