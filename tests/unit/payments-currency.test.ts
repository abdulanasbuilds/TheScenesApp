import { describe, expect, test } from "bun:test";
import {
  SUPPORTED_CURRENCIES,
  currencyExponent,
  currencyRailCountry,
  currencySymbol,
  isSupportedCurrency,
  normalizeCurrency,
} from "../../src/server/payments/payment-currency";

describe("supported currencies", () => {
  test("GHS is supported and settles in Ghana", () => {
    expect(isSupportedCurrency("GHS")).toBe(true);
    expect(currencyRailCountry("GHS")).toBe("GH");
    expect(currencySymbol("GHS")).toBe("₵");
    expect(currencyExponent("GHS")).toBe(2);
  });

  test("normalises case and whitespace but never invents a currency", () => {
    expect(normalizeCurrency(" ghs ")).toBe("GHS");
    expect(normalizeCurrency("usd")).toBe("USD");
    expect(normalizeCurrency("EUR")).toBeNull();
    expect(normalizeCurrency("")).toBeNull();
    expect(normalizeCurrency(null)).toBeNull();
    expect(normalizeCurrency(123)).toBeNull();
  });

  test("every supported currency has a distinct ledger symbol", () => {
    const symbols = SUPPORTED_CURRENCIES.map((currency) => currencySymbol(currency));
    expect(new Set(symbols).size).toBe(symbols.length);
  });
});
