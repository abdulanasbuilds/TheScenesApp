import { describe, expect, test } from "bun:test";
import {
  PROVIDER_CAPABILITIES,
  capabilityFor,
  evaluateCapability,
  evaluateRecurring,
  hasCollectionCapability,
  isMomoNetwork,
} from "../../src/server/payments/payment-capabilities";

/**
 * The capability registry must fail closed. Each documented Ghana-first configuration is allowed, and
 * every configuration the providers do not document is rejected with a specific reason.
 */

describe("allowed Ghana-first configurations", () => {
  test("both processors collect GHS", () => {
    for (const provider of ["paystack", "flutterwave"] as const) {
      const decision = evaluateCapability({ provider, country: "GH", currency: "GHS" });
      expect(decision.allowed).toBe(true);
    }
  });

  test("both processors can settle directly or as a managed payable", () => {
    for (const provider of ["paystack", "flutterwave"] as const) {
      expect(
        evaluateCapability({ provider, country: "GH", currency: "GHS", settlement: "managed" })
          .allowed,
      ).toBe(true);
      expect(
        evaluateCapability({ provider, country: "GH", currency: "GHS", settlement: "direct_split" })
          .allowed,
      ).toBe(true);
    }
  });

  test("both processors pay out to a Ghana bank or Mobile Money wallet", () => {
    for (const provider of ["paystack", "flutterwave"] as const) {
      expect(
        evaluateCapability({ provider, country: "GH", currency: "GHS", payout: "bank" }).allowed,
      ).toBe(true);
      expect(
        evaluateCapability({ provider, country: "GH", currency: "GHS", payout: "mobile_money" })
          .allowed,
      ).toBe(true);
    }
  });

  test("only documented channels are accepted", () => {
    expect(
      evaluateCapability({
        provider: "paystack",
        country: "GH",
        currency: "GHS",
        channels: ["card", "mobile_money", "bank_transfer"],
      }).allowed,
    ).toBe(true);
    expect(
      evaluateCapability({
        provider: "flutterwave",
        country: "GH",
        currency: "GHS",
        channels: ["ussd"],
      }),
    ).toMatchObject({ allowed: false, reason: "channel_unsupported" });
  });
});

describe("rejections", () => {
  test("an unknown provider is rejected", () => {
    expect(
      evaluateCapability({ provider: "stripe" as never, country: "GH", currency: "GHS" }),
    ).toMatchObject({ allowed: false, reason: "unknown_provider" });
  });

  test("a currency without a documented capability is rejected", () => {
    expect(
      evaluateCapability({ provider: "paystack", country: "NG", currency: "EUR" }),
    ).toMatchObject({ allowed: false, reason: "unsupported_currency" });
    expect(
      evaluateCapability({ provider: "paystack", country: "NG", currency: "NGN" }),
    ).toMatchObject({ allowed: false, reason: "no_capability" });
  });

  test("a country that does not settle the currency is rejected", () => {
    expect(
      evaluateCapability({ provider: "paystack", country: "NG", currency: "GHS" }),
    ).toMatchObject({ allowed: false, reason: "country_mismatch" });
  });

  test("recurring billing is explicitly marked per currency", () => {
    // Recurring collection is documented per provider and currency. Neither provider documents a
    // confirmed GHS recurring path, so the Ghana-first registry keeps it closed rather than promising
    // monthly cedis billing the processors may not deliver.
    expect(evaluateRecurring("paystack", "GHS").allowed).toBe(false);
    expect(evaluateRecurring("flutterwave", "GHS").allowed).toBe(false);
  });

  test("every rejection carries a human-readable detail", () => {
    const decision = evaluateCapability({ provider: "paystack", country: "GH", currency: "EUR" });
    if (!decision.allowed) expect(decision.detail.length).toBeGreaterThan(10);
  });
});

describe("registry hygiene", () => {
  test("every entry cites official documentation and a verification date", () => {
    for (const capability of PROVIDER_CAPABILITIES) {
      expect(capability.sources.length).toBeGreaterThan(3);
      for (const source of capability.sources) expect(source.startsWith("https://")).toBe(true);
      expect(capability.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(capability.constraints.length).toBeGreaterThan(3);
    }
  });

  test("every entry declares the provider transfer floor", () => {
    for (const capability of PROVIDER_CAPABILITIES) {
      expect(Number.isInteger(capability.payoutMinimumMinor)).toBe(true);
      expect(capability.payoutMinimumMinor).toBeGreaterThan(0);
    }
  });

  test("an entry is unique per provider and currency", () => {
    const keys = PROVIDER_CAPABILITIES.map(
      (capability) => `${capability.provider}:${capability.currency}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("GHS is the only currency enabled at launch", () => {
    expect(hasCollectionCapability("GHS")).toBe(true);
    expect(hasCollectionCapability("NGN")).toBe(false);
    expect(capabilityFor("paystack", "GHS")?.currency).toBe("GHS");
    expect(capabilityFor("paystack", "NGN")).toBeNull();
  });

  test("Mobile Money network codes come from the registry only", () => {
    expect(isMomoNetwork("flutterwave", "GH", "MTN")).toBe(true);
    expect(isMomoNetwork("flutterwave", "GH", "TELECEL")).toBe(true);
    expect(isMomoNetwork("flutterwave", "GH", "VOD")).toBe(false);
    expect(isMomoNetwork("paystack", "GH", "MPS")).toBe(false);
  });
});
