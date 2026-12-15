import { describe, expect, test } from "bun:test";
import {
  paymentAvailability,
  providerAvailability,
  resolveCheckoutProvider,
  type AvailabilityInput,
} from "../../src/server/payments/payment-availability";
import type {
  PaymentConfig,
  PaymentProviderConfig,
} from "../../src/server/payments/payment-config.server";

function provider(
  overrides: Partial<PaymentProviderConfig> & { id: "paystack" | "flutterwave" },
): PaymentProviderConfig {
  return {
    label: overrides.id,
    state: "ready",
    requiredVariables: [],
    missingVariables: [],
    detail: "Keys are present. A live test charge is still required to confirm the account.",
    ...overrides,
  };
}

function config(
  paystack: PaymentProviderConfig,
  flutterwave: PaymentProviderConfig,
): PaymentConfig {
  const providers = [paystack, flutterwave];
  return {
    paystack,
    flutterwave,
    providers,
    anyReady: providers.some((entry) => entry.state === "ready"),
  };
}

const READY = config(provider({ id: "paystack" }), provider({ id: "flutterwave" }));
const MISSING = config(
  provider({ id: "paystack", state: "missing", detail: "Paste the keys." }),
  provider({ id: "flutterwave", state: "missing", detail: "Paste the keys." }),
);

function input(overrides: Partial<AvailabilityInput>): AvailabilityInput {
  return {
    mode: "test_keys",
    config: READY,
    liveApproved: false,
    sandboxKeys: { paystack: true, flutterwave: true },
    ...overrides,
  };
}

describe("provider availability", () => {
  test("fixture mode contacts no processor and says so", () => {
    const availability = paymentAvailability(input({ mode: "fixture" }));
    expect(availability.anyEnabled).toBe(false);
    expect(availability.enabled).toEqual([]);
    expect(availability.closedReason).toBe(
      "Payments are running in fixture mode; nothing is charged.",
    );
  });

  test("test mode with sandbox keys enables both processors", () => {
    const availability = paymentAvailability(input({}));
    expect(availability.enabled).toEqual(["paystack", "flutterwave"]);
    expect(availability.anyEnabled).toBe(true);
    expect(availability.closedReason).toBeNull();
    expect(availability.providers.every((entry) => !entry.liveKeys)).toBe(true);
  });

  test("test mode refuses live keys instead of moving real money", () => {
    const availability = paymentAvailability(
      input({ sandboxKeys: { paystack: false, flutterwave: true } }),
    );
    expect(availability.enabled).toEqual(["flutterwave"]);
    expect(availability.providers[0]).toMatchObject({
      state: "mode_blocked",
      enabled: false,
      liveKeys: true,
    });
  });

  test("live mode without an approval record refuses to take money", () => {
    const availability = paymentAvailability(
      input({
        mode: "live",
        liveApproved: false,
        sandboxKeys: { paystack: false, flutterwave: false },
      }),
    );
    expect(availability.enabled).toEqual([]);
    expect(availability.providers.every((entry) => entry.state === "approval_required")).toBe(true);
    expect(availability.closedReason).toBe(
      "Live payments are waiting for an approval before they can be switched on.",
    );
  });

  test("live mode with an approval record and live keys is enabled", () => {
    const availability = paymentAvailability(
      input({
        mode: "live",
        liveApproved: true,
        sandboxKeys: { paystack: false, flutterwave: false },
      }),
    );
    expect(availability.enabled).toEqual(["paystack", "flutterwave"]);
  });

  test("live mode with sandbox keys is misconfigured, not silently sandbox", () => {
    const availability = paymentAvailability(
      input({
        mode: "live",
        liveApproved: true,
        sandboxKeys: { paystack: true, flutterwave: false },
      }),
    );
    expect(availability.providers[0]).toMatchObject({ state: "misconfigured", enabled: false });
    expect(availability.enabled).toEqual(["flutterwave"]);
  });

  test("a missing configuration never becomes ready", () => {
    const availability = paymentAvailability(input({ config: MISSING }));
    expect(availability.enabled).toEqual([]);
    expect(availability.closedReason).toBe(
      "No payment processor is configured yet, so checkout is closed.",
    );
  });

  test("an undeterminable key type fails closed", () => {
    const providers = providerAvailability(input({ sandboxKeys: {} }));
    expect(providers.every((entry) => entry.state === "misconfigured")).toBe(true);
    expect(providers.every((entry) => entry.detail.includes("could not be determined"))).toBe(true);
  });

  test("a partially configured processor closes checkout with an explanation", () => {
    const half = config(
      provider({ id: "paystack", state: "misconfigured", detail: "Use the sk_test_… key." }),
      provider({ id: "flutterwave", state: "missing", detail: "Paste the keys." }),
    );
    const availability = paymentAvailability(input({ config: half }));
    expect(availability.closedReason).toBe(
      "A payment processor is partially configured, so checkout is closed.",
    );
  });
});

describe("checkout provider resolution", () => {
  test("prefers the buyer's choice when it can serve the sale", () => {
    const availability = paymentAvailability(input({}));
    const resolved = resolveCheckoutProvider({
      availability,
      currency: "GHS",
      preferred: "flutterwave",
      settlement: "managed",
    });
    expect(resolved?.provider).toBe("flutterwave");
  });

  test("falls back to the other processor when the choice cannot serve it", () => {
    const availability = paymentAvailability(input({}));
    // Flutterwave documents no USSD channel for GHS, so a USSD-only sale cannot use it.
    const resolved = resolveCheckoutProvider({
      availability,
      currency: "GHS",
      preferred: "flutterwave",
      settlement: "managed",
      channels: ["ussd"],
    });
    expect(resolved?.provider).toBe("paystack");
  });

  test("a direct split needs a processor that documents splits", () => {
    const availability = paymentAvailability(
      input({ sandboxKeys: { paystack: false, flutterwave: true } }),
    );
    const resolved = resolveCheckoutProvider({
      availability,
      currency: "GHS",
      settlement: "direct_split",
    });
    expect(resolved?.provider).toBe("flutterwave");
  });

  test("returns null when nothing is enabled, instead of inventing a processor", () => {
    const availability = paymentAvailability(input({ mode: "fixture" }));
    expect(
      resolveCheckoutProvider({ availability, currency: "GHS", settlement: "managed" }),
    ).toBeNull();
  });

  test("returns null for a currency the platform does not settle in", () => {
    const availability = paymentAvailability(input({}));
    expect(
      resolveCheckoutProvider({ availability, currency: "EUR", settlement: "managed" }),
    ).toBeNull();
  });
});
