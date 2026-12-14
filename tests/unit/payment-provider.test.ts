import { describe, expect, test } from "bun:test";
import {
  hmacSha512Hex,
  majorToMinor,
  minorToMajor,
  normalizeFlutterwaveStatus,
  normalizePaystackStatus,
  parseFlutterwaveWebhook,
  parsePaystackWebhook,
  timingSafeEqual,
  verifyFlutterwaveHash,
  verifyPaystackSignature,
} from "../../src/server/payments/payment-provider.server";

/**
 * Money conversion, status normalization, webhook signature/hash verification and webhook parsing.
 *
 * These are the pure helpers behind checkout and fulfilment. A wrong conversion or an unchecked
 * signature would either mis-charge a buyer or let anyone grant themselves an entitlement, so each
 * one is asserted directly instead of being covered only through the service.
 */

describe("money conversion between minor and major units", () => {
  test("converts integer minor units to a two-decimal major amount", () => {
    expect(minorToMajor(1000)).toBe(10);
    expect(minorToMajor(1250)).toBe(12.5);
    expect(minorToMajor(1)).toBe(0.01);
    expect(minorToMajor(0)).toBe(0);
  });

  test("converts a major amount back to exact integer minor units", () => {
    expect(majorToMinor(10)).toBe(1000);
    expect(majorToMinor(12.5)).toBe(1250);
    expect(majorToMinor(0.01)).toBe(1);
    expect(majorToMinor(0.1 + 0.2)).toBe(30);
  });

  test("round-trips every whole-cent amount", () => {
    for (const minor of [0, 1, 99, 100, 12345, 999999]) {
      expect(majorToMinor(minorToMajor(minor))).toBe(minor);
    }
  });

  test("rejects negative and non-finite amounts", () => {
    expect(() => minorToMajor(-1)).toThrow();
    expect(() => minorToMajor(Number.NaN)).toThrow();
    expect(() => majorToMinor(-0.01)).toThrow();
    expect(() => majorToMinor(Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe("provider status normalization", () => {
  test("maps Paystack statuses to the platform vocabulary", () => {
    expect(normalizePaystackStatus("success")).toBe("paid");
    expect(normalizePaystackStatus("SUCCESS")).toBe("paid");
    expect(normalizePaystackStatus("failed")).toBe("failed");
    expect(normalizePaystackStatus("reversed")).toBe("failed");
    expect(normalizePaystackStatus("abandoned")).toBe("pending");
    expect(normalizePaystackStatus(undefined)).toBe("pending");
  });

  test("maps Flutterwave statuses to the platform vocabulary", () => {
    expect(normalizeFlutterwaveStatus("successful")).toBe("paid");
    expect(normalizeFlutterwaveStatus("completed")).toBe("paid");
    expect(normalizeFlutterwaveStatus("failed")).toBe("failed");
    expect(normalizeFlutterwaveStatus("pending")).toBe("pending");
    expect(normalizeFlutterwaveStatus(null)).toBe("pending");
  });
});

describe("constant-time comparison", () => {
  test("matches only identical strings of equal length", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(true);
  });
});

describe("Paystack webhook verification", () => {
  const secret = "sk_test_example_secret";
  const body = JSON.stringify({ event: "charge.success", data: { reference: "ref_1" } });

  test("accepts the HMAC-SHA512 signature of the raw body", async () => {
    const signature = await hmacSha512Hex(secret, body);
    expect(await verifyPaystackSignature(body, signature, secret)).toBe(true);
    expect(await verifyPaystackSignature(body, signature.toUpperCase(), secret)).toBe(true);
  });

  test("rejects a forged or missing signature", async () => {
    const signature = await hmacSha512Hex(secret, body);
    expect(await verifyPaystackSignature(body, signature, "wrong_secret")).toBe(false);
    expect(await verifyPaystackSignature(`${body} `, signature, secret)).toBe(false);
    expect(await verifyPaystackSignature(body, null, secret)).toBe(false);
  });
});

describe("Flutterwave webhook hash verification", () => {
  test("accepts the exact configured hash and rejects anything else", () => {
    expect(verifyFlutterwaveHash("hash-123", "hash-123")).toBe(true);
    expect(verifyFlutterwaveHash(" hash-123 ", "hash-123")).toBe(true);
    expect(verifyFlutterwaveHash("hash-124", "hash-123")).toBe(false);
    expect(verifyFlutterwaveHash(null, "hash-123")).toBe(false);
    expect(verifyFlutterwaveHash("hash-123", "")).toBe(false);
  });
});

describe("Paystack webhook parsing", () => {
  test("extracts the reference, amount and paid status in minor units", () => {
    const event = parsePaystackWebhook(
      JSON.stringify({
        event: "charge.success",
        data: { id: 42, reference: "ref_abc", amount: 2500, currency: "ghs", status: "success" },
      }),
    );
    expect(event).not.toBeNull();
    expect(event?.eventType).toBe("charge.success");
    expect(event?.reference).toBe("ref_abc");
    expect(event?.amountMinor).toBe(2500);
    expect(event?.currency).toBe("GHS");
    expect(event?.status).toBe("paid");
    expect(event?.eventId).toBe("charge.success:42");
  });

  test("returns null for invalid JSON or a payload without a reference", () => {
    expect(parsePaystackWebhook("{not json")).toBeNull();
    expect(parsePaystackWebhook(JSON.stringify({ event: "charge.success", data: {} }))).toBeNull();
    expect(
      parsePaystackWebhook(JSON.stringify({ event: "charge.success", data: { reference: "x" } })),
    ).toBeNull();
  });
});

describe("Flutterwave webhook parsing", () => {
  test("converts the major-unit amount to minor units", () => {
    const event = parseFlutterwaveWebhook(
      JSON.stringify({
        "event.type": "CARD_TRANSACTION",
        data: { id: 9001, tx_ref: "ref_xyz", amount: 12.5, currency: "ngn", status: "successful" },
      }),
    );
    expect(event).not.toBeNull();
    expect(event?.eventType).toBe("CARD_TRANSACTION");
    expect(event?.reference).toBe("ref_xyz");
    expect(event?.amountMinor).toBe(1250);
    expect(event?.currency).toBe("NGN");
    expect(event?.status).toBe("paid");
    expect(event?.providerReference).toBe("9001");
  });

  test("returns null for invalid JSON or a payload without a reference", () => {
    expect(parseFlutterwaveWebhook("nope")).toBeNull();
    expect(parseFlutterwaveWebhook(JSON.stringify({ data: { amount: 10 } }))).toBeNull();
    expect(parseFlutterwaveWebhook(JSON.stringify({ data: { tx_ref: "x" } }))).toBeNull();
  });
});
