/**
 * Currency rules shared by the checkout quote, the ledger and the provider adapters.
 *
 * Pure module: no `server-only` marker, no environment access, no I/O. Every amount the platform
 * stores is an integer in the currency's smallest unit, so the exponent below is the only place the
 * minor/major relationship is defined for a currency.
 *
 * Ghana first: GHS is the launch currency and the only one the capability registry enables today.
 * USD, NGN, KES and ZAR exist because the commerce tables already accept them, but nothing enables
 * them until a capability row for the provider, country and channel is explicitly approved.
 */

export type SupportedCurrency = "GHS" | "NGN" | "USD" | "KES" | "ZAR";

export const SUPPORTED_CURRENCIES: readonly SupportedCurrency[] = [
  "GHS",
  "NGN",
  "USD",
  "KES",
  "ZAR",
];

type CurrencyMeta = Readonly<{
  code: SupportedCurrency;
  /** Number of decimal places the currency is divided into. */
  exponent: number;
  /** Ledger account currency symbol used in canonical account codes (USD -> $). */
  symbol: string;
  /** ISO 3166-1 alpha-2 country whose banking and provider rails settle this currency. */
  railCountry: "GH" | "NG" | "KE" | "ZA" | "US";
}>;

const CURRENCY_META: Readonly<Record<SupportedCurrency, CurrencyMeta>> = Object.freeze({
  GHS: { code: "GHS", exponent: 2, symbol: "₵", railCountry: "GH" },
  NGN: { code: "NGN", exponent: 2, symbol: "₦", railCountry: "NG" },
  USD: { code: "USD", exponent: 2, symbol: "$", railCountry: "US" },
  KES: { code: "KES", exponent: 2, symbol: "KSh", railCountry: "KE" },
  ZAR: { code: "ZAR", exponent: 2, symbol: "R", railCountry: "ZA" },
});

export function isSupportedCurrency(value: unknown): value is SupportedCurrency {
  return typeof value === "string" && (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

/** Uppercases and validates a currency code, returning null when it is not a supported currency. */
export function normalizeCurrency(value: unknown): SupportedCurrency | null {
  if (typeof value !== "string") return null;
  const upper = value.trim().toUpperCase();
  return isSupportedCurrency(upper) ? upper : null;
}

export function currencyExponent(currency: SupportedCurrency): number {
  return CURRENCY_META[currency].exponent;
}

/** Ledger account symbol for a currency, used to keep canonical account codes single-currency. */
export function currencySymbol(currency: SupportedCurrency): string {
  return CURRENCY_META[currency].symbol;
}

/** The country a currency settles in: the rail a payout or a direct split would use. */
export function currencyRailCountry(currency: SupportedCurrency): CurrencyMeta["railCountry"] {
  return CURRENCY_META[currency].railCountry;
}

/**
 * Exponent applied by the amount conversion helpers in `payment-provider.server.ts`, which currently
 * assume a 2-decimal currency. Guarded so a future zero-decimal currency cannot silently be divided
 * by 100.
 */
export function assertTwoDecimal(currency: SupportedCurrency): void {
  if (currencyExponent(currency) !== 2) {
    throw new Error(`currency ${currency} is not a two-decimal currency`);
  }
}
