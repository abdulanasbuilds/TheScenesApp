import { describe, expect, test } from "bun:test";
import {
  QuoteError,
  buildCheckoutQuote,
  formatMinor,
  quoteIsUsable,
  splitInstalments,
} from "../../src/server/payments/checkout-quote";

const base = {
  productId: "product-1",
  workspaceId: "3f2a6f36-4a3e-4b8f-8a57-9d2f1c6b0a11",
  buyerId: "e2c98e0d-6b57-4c4e-9f31-2b8b6c7d5a22",
  kind: "course",
  provider: "paystack" as const,
  currency: "GHS" as const,
  baseMinor: 10_000,
  commission: { percentBasisPoints: 500, fixedMinor: 0, planCode: "creator" },
  method: "managed" as const,
  processingFee: { mode: "customer_pays" as const, rateBasisPoints: 195, maxFeeMinor: null },
  discloseProcessingFee: true,
  installedAt: new Date("2027-01-04T10:00:00.000Z"),
};

describe("checkout quote", () => {
  test("a disclosed fee is grossed up so the platform keeps its price", () => {
    const quote = buildCheckoutQuote(base);
    // GHS 100.00 + grossed-up 1.95 % = 10 000 + 199 = 10 199.
    expect(quote.baseMinor).toBe(10_000);
    expect(quote.customerFeeMinor).toBe(199);
    expect(quote.totalMinor).toBe(10_199);
    expect(quote.lines.map((line) => line.code)).toEqual(["price", "processing_fee"]);
  });

  test("with the fee absorbed the buyer pays the price", () => {
    const quote = buildCheckoutQuote({ ...base, discloseProcessingFee: false });
    expect(quote.customerFeeMinor).toBe(0);
    expect(quote.totalMinor).toBe(10_000);
    expect(quote.lines).toHaveLength(1);
  });

  test("state the refund policy and the settlement reality in plain language", () => {
    const quote = buildCheckoutQuote(base);
    expect(quote.refundPolicy.kind).toBe("full_within_7d_no_consumption");
    expect(quote.disclosures.join(" ")).toContain("Full refund within 7 days");
    expect(quote.disclosures.join(" ")).toContain(
      "pays the creator after a short settlement window",
    );
  });

  test("a direct split quote tells the buyer the money does not stay with the platform", () => {
    const quote = buildCheckoutQuote({
      ...base,
      method: "direct_split",
      split: { subaccountCode: "ACCT_creator", bankAccountVerified: true },
    });
    expect(quote.settlementMethod).toBe("direct_split");
    expect(quote.disclosures.join(" ")).toContain("settled directly to the creator");
  });

  test("a direct split without a verified account is refused before the buyer sees a page", () => {
    expect(() =>
      buildCheckoutQuote({
        ...base,
        method: "direct_split",
        split: { subaccountCode: "ACCT_creator", bankAccountVerified: false },
      }),
    ).toThrow(QuoteError);
  });

  test("a course offers two instalments that add up exactly", () => {
    const quote = buildCheckoutQuote({ ...base, baseMinor: 30_001 });
    expect(quote.instalments).not.toBeNull();
    const instalments = quote.instalments!;
    expect(instalments.perInstalmentMinor + instalments.remainderMinor).toBe(quote.totalMinor);
  });

  test("a digital product has no instalments", () => {
    const quote = buildCheckoutQuote({ ...base, kind: "download" });
    expect(quote.instalments).toBeNull();
  });

  test("the quote expires inside its lifetime", () => {
    const quote = buildCheckoutQuote(base);
    expect(quoteIsUsable(quote, new Date("2027-01-04T10:14:00.000Z"))).toBe(true);
    expect(quoteIsUsable(quote, new Date("2027-01-04T10:16:00.000Z"))).toBe(false);
    expect(quoteIsUsable({ expiresAt: "not-a-date" })).toBe(false);
  });

  test("the quote id is deterministic so a repeated quote cannot differ", () => {
    expect(buildCheckoutQuote(base).quoteId).toBe(buildCheckoutQuote(base).quoteId);
    expect(buildCheckoutQuote(base).quoteId).not.toBe(
      buildCheckoutQuote({ ...base, baseMinor: 10_001 }).quoteId,
    );
  });

  test("refuses a lifetime outside the documented bounds", () => {
    expect(() => buildCheckoutQuote({ ...base, ttlMinutes: 0 })).toThrow(QuoteError);
    expect(() => buildCheckoutQuote({ ...base, ttlMinutes: 61 })).toThrow(QuoteError);
  });
});

describe("money helpers", () => {
  test("splits instalments without losing a minor unit", () => {
    expect(splitInstalments(10_199)).toEqual({
      count: 2,
      perInstalmentMinor: 5_099,
      remainderMinor: 5_100,
    });
    expect(() => splitInstalments(0)).toThrow(QuoteError);
  });

  test("formats minor units with the currency symbol", () => {
    expect(formatMinor(10_199, "GHS")).toBe("₵101.99");
    expect(formatMinor(123_456_789, "GHS")).toBe("₵1,234,567.89");
    expect(formatMinor(5, "NGN")).toBe("₦0.05");
    expect(formatMinor(-250, "USD")).toBe("$-2.50");
  });
});
