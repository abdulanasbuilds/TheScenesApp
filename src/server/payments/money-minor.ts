/**
 * Money representation differences between processors.
 *
 * The platform only ever stores integer minor units. Paystack speaks minor units natively (pesewas,
 * kobo); Flutterwave speaks major units (1.50 GHS). The conversion lives here so both the pure request
 * shapes and the transport adapter share one implementation.
 */

import { PublicAppError } from "../../features/shared/safe-handler";

/** Convert integer minor units to a major-unit number for a provider that expects `1.50`. */
export function minorToMajor(amountMinor: number): number {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    throw new PublicAppError("VALIDATION", "The payment amount is invalid.");
  }
  return amountMinor / 100;
}

/** Convert a provider's major-unit amount back to integer minor units, rejecting sub-minor dust. */
export function majorToMinor(amountMajor: number): number {
  if (!Number.isFinite(amountMajor) || amountMajor < 0) {
    throw new PublicAppError("VALIDATION", "The payment amount is invalid.");
  }
  const scaled = Math.round(amountMajor * 100);
  if (Math.abs(amountMajor * 100 - scaled) > 1e-6) {
    throw new PublicAppError(
      "VALIDATION",
      "The payment amount has more precision than the currency allows.",
    );
  }
  return scaled;
}
