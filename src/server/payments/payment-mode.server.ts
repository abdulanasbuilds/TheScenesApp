import "@tanstack/react-start/server-only";
import { readRuntimeEnv, type RuntimeEnvSource } from "../runtime-env.server";
import { readPaymentConfig, type PaymentProviderId } from "./payment-config.server";
import { paymentAvailability, type PaymentAvailability } from "./payment-availability";
import type { PaymentsMode } from "./payment-capabilities";

/**
 * Server-side availability resolution.
 *
 * This is the single place that turns environment variables into "which processor may take money
 * here". Every caller — checkout, payout request, scheduler, admin dashboard — reads this instead of
 * testing a key itself, so the fixture/test_keys/live split cannot drift between surfaces.
 *
 * `PAYMENTS_MODE` is explicit. It never defaults to `live`:
 *
 *   * unset or `fixture` — no provider is contacted. This is the default so a forgotten variable closes
 *     checkout instead of quietly charging real cards.
 *   * `test_keys`         — only sandbox keys are used, and they are labelled as test.
 *   * `live`              — requires `PAYMENTS_LIVE_APPROVED=true` (set only after a recorded founder
 *                           approval) and live keys.
 *
 * The key *prefix* decides whether a key is sandbox-shaped. The secret itself is never read, logged or
 * returned.
 */

export function readPaymentsMode(source: RuntimeEnvSource = readRuntimeEnv()): PaymentsMode {
  const raw = (source.PAYMENTS_MODE ?? "").trim().toLowerCase();
  if (raw === "test_keys") return "test_keys";
  if (raw === "live") return "live";
  return "fixture";
}

/** Sandbox-shaped keys, per provider. `undefined` means the shape could not be determined. */
export function sandboxKeys(
  source: RuntimeEnvSource = readRuntimeEnv(),
): Readonly<Partial<Record<PaymentProviderId, boolean>>> {
  const paystack = (source.PAYSTACK_SECRET_KEY ?? "").trim();
  const flutterwave = (source.FLUTTERWAVE_SECRET_KEY ?? "").trim();
  return Object.freeze({
    ...(paystack === "" ? {} : { paystack: paystack.startsWith("sk_test_") }),
    ...(flutterwave === "" ? {} : { flutterwave: flutterwave.startsWith("FLWSECK_TEST-") }),
  });
}

export function livePaymentsApproved(source: RuntimeEnvSource = readRuntimeEnv()): boolean {
  return (source.PAYMENTS_LIVE_APPROVED ?? "").trim().toLowerCase() === "true";
}

export function readPaymentAvailability(
  source: RuntimeEnvSource = readRuntimeEnv(),
): PaymentAvailability {
  return paymentAvailability({
    mode: readPaymentsMode(source),
    config: readPaymentConfig(source),
    liveApproved: livePaymentsApproved(source),
    sandboxKeys: sandboxKeys(source),
  });
}

/**
 * The provider a checkout may actually use. Refuses with a plain-language reason rather than falling
 * back to a different processor, because a buyer chose that processor on purpose.
 */
export function requireEnabledProvider(
  provider: PaymentProviderId,
  source: RuntimeEnvSource = readRuntimeEnv(),
): PaymentAvailability {
  const availability = readPaymentAvailability(source);
  if (!availability.enabled.includes(provider)) {
    const status = availability.providers.find((entry) => entry.provider === provider);
    throw new ProviderUnavailable(
      provider,
      status?.detail ?? availability.closedReason ?? "Unavailable.",
    );
  }
  return availability;
}

export class ProviderUnavailable extends Error {
  constructor(
    readonly provider: PaymentProviderId,
    readonly detail: string,
  ) {
    super(detail);
    this.name = "ProviderUnavailable";
  }
}
