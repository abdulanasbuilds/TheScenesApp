/**
 * Checkout quotes.
 *
 * A quote freezes the exact money a buyer will be asked for, before any provider is contacted. The
 * order records the quote, so a later commission or rate change can never retroactively alter what a
 * buyer was charged, and a disputed charge can always be explained from the immutable record.
 *
 * The quote is derived from the settlement plan, so it inherits every guarantee in the engine: one
 * method, balanced arithmetic, no commission above the sale, and a disclosed processing fee only when
 * the product permits it.
 */

import type { SupportedCurrency } from "./payment-currency";
import { currencySymbol } from "./payment-currency";
import type { PaymentProviderId } from "./payment-capabilities";
import type { ProcessingFeePolicy } from "./processing-fee";
import type { CommissionRate, SettlementPlan } from "./settlement-engine";
import { planSettlement } from "./settlement-engine";
import type { RefundPolicy } from "./settlement-rules";
import { PRODUCT_SETTLEMENT_DEFAULTS, surfaceForCommerceKind } from "./settlement-rules";

export type QuoteLine = Readonly<{
  /** Stable machine label: `price`, `processing_fee`, `tax`, `discount`. */
  code: "price" | "processing_fee" | "installment" | "discount";
  label: string;
  amountMinor: number;
}>;

export type CheckoutQuote = Readonly<{
  /** Deterministic id derived from the inputs, so a repeated quote returns the same record. */
  quoteId: string;
  productId: string;
  buyerId: string;
  workspaceId: string;
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  settlementMethod: "direct_split" | "managed";
  lines: readonly QuoteLine[];
  baseMinor: number;
  customerFeeMinor: number;
  totalMinor: number;
  /** What the creator is credited from this sale, after commission and the processor fee. */
  creatorNetMinor: number;
  /** Only present when a provider offers a documented installment flow for this currency. */
  instalments: Readonly<{
    count: number;
    perInstalmentMinor: number;
    remainderMinor: number;
  }> | null;
  refundPolicy: RefundPolicy;
  holdingDays: number;
  /** Everything the checkout page must show, in plain language. */
  disclosures: readonly string[];
  issuedAt: string;
  expiresAt: string;
}>;

export type QuoteRequest = Readonly<{
  productId: string;
  workspaceId: string;
  buyerId: string;
  /** Commerce product kind, e.g. `course`, `download`, `live`, `community`. */
  kind: string;
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  baseMinor: number;
  commission: CommissionRate;
  method: "direct_split" | "managed";
  split?: Readonly<{ subaccountCode: string; bankAccountVerified: boolean }>;
  processingFee: ProcessingFeePolicy;
  /**
   * Whether the product permits disclosing a buyer-paid processing fee. A creator-controlled product
   * may opt out; the platform fee policy is then applied as `absorbed`.
   */
  discloseProcessingFee: boolean;
  installedAt?: Date;
  /** Quote lifetime in minutes; short so a stale price cannot be honoured indefinitely. */
  ttlMinutes?: number;
}>;

export class QuoteError extends Error {
  constructor(
    readonly code:
      | "product_not_sellable"
      | "processing_fee_not_disclosable"
      | "invalid_ttl"
      | "settlement_rejected",
    message: string,
  ) {
    super(message);
    this.name = "QuoteError";
  }
}

const DEFAULT_TTL_MINUTES = 15;

/**
 * Build the quote the checkout page and the order both read.
 */
export function buildCheckoutQuote(request: QuoteRequest): CheckoutQuote {
  const ttl = request.ttlMinutes ?? DEFAULT_TTL_MINUTES;
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > 60) {
    throw new QuoteError("invalid_ttl", "A quote must live between 1 and 60 minutes.");
  }

  const defaults = PRODUCT_SETTLEMENT_DEFAULTS[surfaceForCommerceKind(request.kind)];
  if (!defaults) {
    throw new QuoteError("product_not_sellable", `A ${request.kind} product cannot be sold.`);
  }

  const feePolicy: ProcessingFeePolicy = request.discloseProcessingFee
    ? request.processingFee
    : Object.freeze({ ...request.processingFee, mode: "absorbed" as const });

  let plan: SettlementPlan;
  try {
    plan = planSettlement({
      provider: request.provider,
      currency: request.currency,
      baseMinor: request.baseMinor,
      commission: request.commission,
      method: request.method,
      ...(request.split ? { split: request.split } : {}),
      processingFee: feePolicy,
      holding: { days: defaults.holdingDays },
      withdrawalFeeBearer: defaults.withdrawalFeeBearer,
    });
  } catch (error) {
    throw new QuoteError(
      "settlement_rejected",
      error instanceof Error ? error.message : "The sale could not be priced.",
    );
  }

  const lines: QuoteLine[] = [
    Object.freeze({ code: "price" as const, label: "Price", amountMinor: plan.baseMinor }),
  ];
  if (plan.customerFeeMinor > 0) {
    lines.push(
      Object.freeze({
        code: "processing_fee" as const,
        label: "Payment processing fee",
        amountMinor: plan.customerFeeMinor,
      }),
    );
  }

  const disclosures: string[] = [
    `${formatMinor(plan.buyerTotalMinor, plan.currency)} is charged once, now.`,
    "You will receive a receipt with this breakdown and the refund policy below.",
    defaults.refundPolicy.summary,
  ];
  if (plan.__settlement === "managed") {
    disclosures.push(
      "The Scenes collects this payment and pays the creator after a short settlement window.",
    );
  } else {
    disclosures.push(
      "This payment is settled directly to the creator by the payment provider; The Scenes does not hold it.",
    );
  }
  if (request.discloseProcessingFee && plan.customerFeeMinor > 0) {
    disclosures.push(
      "The payment processing fee is shown separately and is not a platform charge.",
    );
  }

  const issuedAt = request.installedAt ?? new Date();
  const expiresAt = new Date(issuedAt.getTime() + ttl * 60_000);

  const instalments =
    defaults.instalments === "two_equal" ? splitInstalments(plan.buyerTotalMinor) : null;

  return Object.freeze({
    quoteId: quoteIdFor(request),
    productId: request.productId,
    buyerId: request.buyerId,
    workspaceId: request.workspaceId,
    provider: request.provider,
    currency: request.currency,
    settlementMethod: plan.__settlement,
    lines: Object.freeze(lines),
    baseMinor: plan.baseMinor,
    customerFeeMinor: plan.customerFeeMinor,
    totalMinor: plan.buyerTotalMinor,
    creatorNetMinor: plan.creatorNetMinor,
    instalments,
    refundPolicy: defaults.refundPolicy,
    holdingDays: defaults.holdingDays,
    disclosures: Object.freeze(disclosures),
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  });
}

/** Two equal instalments; the second carries the rounding remainder so the sum stays exact. */
export function splitInstalments(totalMinor: number): Readonly<{
  count: number;
  perInstalmentMinor: number;
  remainderMinor: number;
}> {
  if (!Number.isInteger(totalMinor) || totalMinor <= 0) {
    throw new QuoteError("settlement_rejected", "The total must be a positive integer.");
  }
  const perInstalment = Math.floor(totalMinor / 2);
  return Object.freeze({
    count: 2,
    perInstalmentMinor: perInstalment,
    remainderMinor: totalMinor - perInstalment,
  });
}

/**
 * A quote is only usable inside its lifetime and only for the exact configuration it was issued for.
 * The stored quote id is compared on the order, so a tampered checkout cannot swap the amount.
 */
export function quoteIsUsable(
  quote: Readonly<{ expiresAt: string }>,
  now: Date = new Date(),
): boolean {
  const expiry = Date.parse(quote.expiresAt);
  if (!Number.isFinite(expiry)) return false;
  return now.getTime() < expiry;
}

export function quoteIdFor(request: QuoteRequest): string {
  return [
    "quote",
    request.productId,
    request.buyerId,
    request.provider,
    request.method,
    request.baseMinor,
    request.discloseProcessingFee ? "disclosed" : "absorbed",
  ].join(":");
}

/** Money as a decimal string for display only. Never feed this back into arithmetic. */
export function formatMinor(minor: number, currency: SupportedCurrency): string {
  const negative = minor < 0;
  const absolute = Math.abs(minor);
  const major = Math.floor(absolute / 100);
  const cents = absolute % 100;
  const digits = String(major).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${currencySymbol(currency)}${negative ? "-" : ""}${digits}.${String(cents).padStart(2, "0")}`;
}
