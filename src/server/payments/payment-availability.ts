/**
 * Which processors may actually take money right now.
 *
 * The capability registry says what a processor *documents*; the configuration says what is *enabled*.
 * Both must hold before a product may be configured with a provider, otherwise a creator could publish
 * a product no buyer can pay for. The mode decides what "enabled" means:
 *
 *   * `fixture`   — nothing reaches a provider; no processor is offered.
 *   * `test_keys` — providers whose sandbox keys are present.
 *   * `live`      — providers whose live keys are present **and** an approval record exists.
 *
 * Failing closed matters: a misconfigured or unapproved processor is reported unavailable with the
 * reason, never silently treated as ready. The prefix of the secret is the only part inspected to tell
 * a live key from a sandbox key; the value itself is never read, logged or returned.
 */

import type { PaymentConfig, PaymentProviderId } from "./payment-config.server";
import {
  evaluateCapability,
  type CapabilityDecision,
  type PaymentChannel,
  type PaymentsMode,
} from "./payment-capabilities";
import { currencyRailCountry, normalizeCurrency } from "./payment-currency";

export type ProviderAvailability = Readonly<{
  provider: PaymentProviderId;
  enabled: boolean;
  state: "ready" | "missing" | "misconfigured" | "mode_blocked" | "approval_required";
  /** What to tell an admin, in plain language. Never contains a secret. */
  detail: string;
  /** True when the configured keys are live keys. */
  liveKeys: boolean;
}>;

export type PaymentAvailability = Readonly<{
  mode: PaymentsMode;
  providers: readonly ProviderAvailability[];
  enabled: readonly PaymentProviderId[];
  anyEnabled: boolean;
  /** Why the payment surface is closed, when it is. */
  closedReason: string | null;
}>;

export type AvailabilityInput = Readonly<{
  mode: PaymentsMode;
  config: PaymentConfig;
  /** Recorded approval to move real money. Required for `live`. */
  liveApproved: boolean;
  /** False when the configured keys are live keys. The configuration module reports the key shape only. */
  sandboxKeys: Readonly<Partial<Record<PaymentProviderId, boolean>>>;
}>;

export function providerAvailability(input: AvailabilityInput): readonly ProviderAvailability[] {
  return Object.freeze(
    input.config.providers.map((provider): ProviderAvailability => {
      if (input.mode === "fixture") {
        return availability(
          provider.id,
          "mode_blocked",
          "Payments are running in fixture mode, so no processor is contacted.",
        );
      }
      if (provider.state === "missing")
        return availability(provider.id, "missing", provider.detail);
      if (provider.state === "misconfigured")
        return availability(provider.id, "misconfigured", provider.detail);

      const sandbox = input.sandboxKeys[provider.id];
      if (sandbox === undefined) {
        return availability(
          provider.id,
          "misconfigured",
          "The key type (sandbox or live) could not be determined, so payments stay closed.",
        );
      }
      if (input.mode === "test_keys" && !sandbox) {
        return availability(
          provider.id,
          "mode_blocked",
          "Live keys are present but this environment is in test mode.",
          true,
        );
      }
      if (input.mode === "live" && sandbox) {
        return availability(
          provider.id,
          "misconfigured",
          "Live mode needs live keys; sandbox keys cannot take real payments.",
        );
      }
      if (input.mode === "live" && !input.liveApproved) {
        return availability(
          provider.id,
          "approval_required",
          "Live payments need a recorded approval before this processor can take money.",
          true,
        );
      }
      return availability(
        provider.id,
        "ready",
        "Keys are present. Make one test payment to confirm the account.",
        !sandbox,
      );
    }),
  );
}

function availability(
  provider: PaymentProviderId,
  state: ProviderAvailability["state"],
  detail: string,
  liveKeys = false,
): ProviderAvailability {
  return Object.freeze({ provider, enabled: state === "ready", state, detail, liveKeys });
}

export function paymentAvailability(input: AvailabilityInput): PaymentAvailability {
  const providers = providerAvailability(input);
  const enabled = providers
    .filter((provider) => provider.enabled)
    .map((provider) => provider.provider);
  let closedReason: string | null = null;
  if (enabled.length === 0) {
    if (input.mode === "fixture") {
      closedReason = "Payments are running in fixture mode; nothing is charged.";
    } else {
      closedReason = providers.some((provider) => provider.state === "approval_required")
        ? "Live payments are waiting for an approval before they can be switched on."
        : providers.some((provider) => provider.state === "misconfigured")
          ? "A payment processor is partially configured, so checkout is closed."
          : "No payment processor is configured yet, so checkout is closed.";
    }
  }
  return Object.freeze({
    mode: input.mode,
    providers,
    enabled: Object.freeze(enabled),
    anyEnabled: enabled.length > 0,
    closedReason,
  });
}

/**
 * The provider a checkout should use: the buyer's choice when it is enabled and capable, otherwise the
 * first enabled provider that can serve the sale. Returns null when nothing can take the payment.
 */
export function resolveCheckoutProvider(
  input: Readonly<{
    availability: PaymentAvailability;
    currency: string;
    preferred?: PaymentProviderId;
    settlement: "direct_split" | "managed";
    channels?: readonly PaymentChannel[];
    payout?: "bank" | "mobile_money";
  }>,
): Readonly<{ provider: PaymentProviderId; decision: CapabilityDecision }> | null {
  const currency = normalizeCurrency(input.currency);
  if (!currency) return null;
  const country = currencyRailCountry(currency);
  const considered = input.preferred
    ? [input.preferred, ...input.availability.enabled.filter((id) => id !== input.preferred)]
    : [...input.availability.enabled];
  for (const provider of considered) {
    if (!input.availability.enabled.includes(provider)) continue;
    const decision = evaluateCapability({
      provider,
      country,
      currency,
      settlement: input.settlement,
      ...(input.channels ? { channels: input.channels } : {}),
      ...(input.payout ? { payout: input.payout } : {}),
    });
    if (decision.allowed) return Object.freeze({ provider, decision });
  }
  return null;
}
