import { z } from "zod";

/**
 * Wire contracts for connected commerce and payments.
 *
 * The server returns bounded, already-shaped JSON from caller-bound commerce functions and from the
 * provider adapters. These schemas validate that shape before it reaches the UI, so a malformed or
 * partial row degrades to an empty list instead of breaking checkout. Money is always integer minor
 * units; nothing here is a float.
 */

export type CommerceCurrency = "GHS" | "USD" | "NGN" | "KES" | "ZAR";
export type CommerceProductKind =
  "download" | "course" | "lesson" | "bundle" | "template" | "live" | "community";
export type CommerceProductStatus = "draft" | "published" | "archived";
export type CommerceOrderStatus = "pending" | "paid" | "failed" | "refunded";
export type CommercePayoutStatus = "pending" | "processing" | "paid" | "failed" | "cancelled";
export type PaymentProviderId = "paystack" | "flutterwave";
export type PaymentProviderState = "ready" | "missing" | "misconfigured";

export type CommerceProduct = Readonly<{
  id: string;
  workspaceId: string;
  title: string;
  slug: string;
  kind: CommerceProductKind;
  description: string;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: CommerceCurrency;
  status: CommerceProductStatus;
  deliveryUrl: string | null;
  deliveryKey: string | null;
  includes: readonly string[];
  createdAt: string;
  updatedAt: string;
}>;

export type CommerceOrder = Readonly<{
  id: string;
  workspaceId: string;
  productId: string;
  reference: string;
  customerName: string;
  customerEmail: string;
  currency: CommerceCurrency;
  amountMinor: number;
  platformFeeMinor: number;
  netMinor: number;
  provider: PaymentProviderId;
  providerReference: string | null;
  status: CommerceOrderStatus;
  refundedMinor: number;
  createdAt: string;
  paidAt: string | null;
  productTitle: string;
  productSlug: string;
}>;

export type CommerceEntitlement = Readonly<{
  id: string;
  orderId: string;
  productId: string;
  status: "active" | "revoked";
  createdAt: string;
  productTitle: string;
  productSlug: string;
  deliveryUrl: string | null;
  deliveryKey: string | null;
}>;

export type CommercePayout = Readonly<{
  id: string;
  amountMinor: number;
  currency: CommerceCurrency;
  provider: PaymentProviderId;
  destinationType: "bank" | "mobile_money";
  destinationLabel: string;
  status: CommercePayoutStatus;
  providerReference: string | null;
  createdAt: string;
  processedAt: string | null;
}>;

export type CheckoutOrder = Readonly<{
  id: string;
  reference: string;
  amountMinor: number;
  currency: CommerceCurrency;
  provider: PaymentProviderId;
  productId: string;
  status: CommerceOrderStatus;
}>;

export type CheckoutSession = Readonly<{
  order: CheckoutOrder;
  /** Present when the processor is configured. The buyer is redirected here to pay. */
  authorizationUrl: string | null;
  /** The processor is configured but the browser must be sent to pay. */
  redirectRequired: boolean;
}>;

export type PaymentProviderStatus = Readonly<{
  id: PaymentProviderId;
  label: string;
  state: PaymentProviderState;
  missingVariables: readonly string[];
  detail: string;
}>;

export type PaymentSettings = Readonly<{
  providers: readonly PaymentProviderStatus[];
  anyReady: boolean;
  /** Buyer-facing explanation shown when no processor can accept a payment yet. */
  message: string;
}>;

export type CheckoutInput = Readonly<{
  productId: string;
  provider: PaymentProviderId;
  customerName: string;
  customerEmail: string;
}>;

const currencyValues = ["GHS", "USD", "NGN", "KES", "ZAR"] as const;
const productKindValues = [
  "download",
  "course",
  "lesson",
  "bundle",
  "template",
  "live",
  "community",
] as const;
const productStatusValues = ["draft", "published", "archived"] as const;
const orderStatusValues = ["pending", "paid", "failed", "refunded"] as const;
const payoutStatusValues = ["pending", "processing", "paid", "failed", "cancelled"] as const;
const providerValues = ["paystack", "flutterwave"] as const;

export const commerceProductSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  title: z.string(),
  slug: z.string(),
  kind: z.enum(productKindValues),
  description: z.string(),
  priceMinor: z.number().int().nonnegative(),
  compareAtMinor: z.number().int().nonnegative().nullable(),
  currency: z.enum(currencyValues),
  status: z.enum(productStatusValues),
  deliveryUrl: z.string().nullable(),
  deliveryKey: z.string().nullable(),
  includes: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const commerceOrderSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  productId: z.string(),
  reference: z.string(),
  customerName: z.string(),
  customerEmail: z.string(),
  currency: z.enum(currencyValues),
  amountMinor: z.number().int().nonnegative(),
  platformFeeMinor: z.number().int().nonnegative(),
  netMinor: z.number().int(),
  provider: z.enum(providerValues),
  providerReference: z.string().nullable(),
  status: z.enum(orderStatusValues),
  refundedMinor: z.number().int().nonnegative(),
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  productTitle: z.string(),
  productSlug: z.string(),
});

export const commerceEntitlementSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  productId: z.string(),
  status: z.enum(["active", "revoked"]),
  createdAt: z.string(),
  productTitle: z.string(),
  productSlug: z.string(),
  deliveryUrl: z.string().nullable(),
  deliveryKey: z.string().nullable(),
});

export const commercePayoutSchema = z.object({
  id: z.string(),
  amountMinor: z.number().int().nonnegative(),
  currency: z.enum(currencyValues),
  provider: z.enum(providerValues),
  destinationType: z.enum(["bank", "mobile_money"]),
  destinationLabel: z.string(),
  status: z.enum(payoutStatusValues),
  providerReference: z.string().nullable(),
  createdAt: z.string(),
  processedAt: z.string().nullable(),
});

export const productListResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  products: z.array(commerceProductSchema).optional(),
});

export const productResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  product: commerceProductSchema.optional(),
});

export const orderListResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  orders: z.array(commerceOrderSchema).optional(),
});

export const entitlementListResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  entitlements: z.array(commerceEntitlementSchema).optional(),
});

export const payoutListResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  payouts: z.array(commercePayoutSchema).optional(),
});

export const checkoutOrderSchema = z.object({
  id: z.string(),
  reference: z.string(),
  amountMinor: z.number().int().positive(),
  currency: z.enum(currencyValues),
  provider: z.enum(providerValues),
  productId: z.string(),
  status: z.enum(orderStatusValues),
});

export const checkoutResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  reason: z.string().optional(),
  order: checkoutOrderSchema.optional(),
});

export const paymentProviderStatusSchema = z.object({
  id: z.enum(providerValues),
  label: z.string(),
  state: z.enum(["ready", "missing", "misconfigured"]),
  missingVariables: z.array(z.string()),
  detail: z.string(),
});

export const paymentSettingsSchema = z.object({
  providers: z.array(paymentProviderStatusSchema),
  anyReady: z.boolean(),
  message: z.string(),
});

/** Money helpers shared by the connected UI (the sandbox domain owns its own copy). */
export function commissionMinor(amountMinor: number, feeBps: number): number {
  return Math.round((amountMinor * feeBps) / 10_000);
}

// -------------------------------------------------------------------------------------------------
// Payments platform (additive).
//
// Everything below extends the commerce contracts above without changing them: the same orders,
// entitlements and payouts, described more precisely. Money stays integer minor units, and every
// optional field is optional so an older server response still validates.
// -------------------------------------------------------------------------------------------------

export type SettlementMethod = "direct_split" | "managed";
export type RefundPolicyKind =
  "non_refundable" | "full_within_24h" | "full_within_7d_no_consumption" | "full_before_start";
export type OrderFinancialState = "paid" | "partially_refunded" | "refunded" | "disputed";
export type FeesBearer = "creator" | "customer" | "platform";
export type PayoutScheduleCadence = "daily" | "weekly" | "monthly" | "manual";

/**
 * The checkout quote a buyer sees before paying: what the product costs, what the platform keeps, what
 * the processor keeps, whether a processing fee is passed on, and exactly what will be refunded.
 */
export type CheckoutQuote = Readonly<{
  productId: string;
  currency: CommerceCurrency;
  provider: PaymentProviderId;
  settlementMethod: SettlementMethod;
  /** The listed price. */
  baseMinor: number;
  /** Added on top of the price for the buyer, where the provider permits it. Never negative. */
  customerFeeMinor: number;
  /** What the buyer actually pays: `baseMinor + customerFeeMinor`. */
  totalMinor: number;
  /** The platform's commission out of the base. */
  commissionMinor: number;
  /** What the processor keeps, estimated at quote time. */
  providerFeeMinor: number;
  /** What the creator receives out of the base. */
  creatorNetMinor: number;
  feesBorneBy: FeesBearer;
  refundPolicy: Readonly<{ kind: RefundPolicyKind; summary: string }>;
  /** True when the buyer was shown the processing fee before paying. */
  chargesDisclosed: boolean;
  /** When the quote stops being honoured. */
  expiresAt: string | null;
}>;

export type LedgerAccountBalance = Readonly<{
  accountCode: string;
  slug: string;
  ownerId: string | null;
  currency: CommerceCurrency;
  balanceMinor: number;
}>;

export type LedgerJournalEntry = Readonly<{
  journalId: string;
  journalKey: string;
  journalKeyParts: Readonly<{ kind: string; id: string }> | null;
  currency: string;
  postedAt: string;
  entries: readonly Readonly<{
    accountCode: string;
    side: "debit" | "credit";
    amountMinor: number;
  }>[];
}>;

export type CreatorStatement = Readonly<{
  currency: CommerceCurrency;
  availableMinor: number;
  clearingMinor: number;
  reservedMinor: number;
  lifetimeEarnedMinor: number;
  summary: string;
  accounts: readonly Readonly<{
    name: string;
    label: string;
    balanceMinor: number;
    currency: CommerceCurrency;
  }>[];
  journals: readonly Readonly<{
    journalId: string;
    label: string;
    amountMinor: number;
    direction: "in" | "out" | "internal";
    currency: CommerceCurrency;
  }>[];
  /** Accounts the ledger holds no balance for yet. Explains an empty statement instead of hiding it. */
  missing: readonly string[];
}>;

export type PayoutDestinationSummary = Readonly<{
  id: string;
  provider: PaymentProviderId;
  type: "bank" | "mobile_money";
  label: string;
  /** Masked: the last four characters only. The full account is never returned to the client. */
  maskedAccount: string;
  status: "pending_verification" | "verified" | "rejected";
  verifiedAt: string | null;
}>;

export type PayoutScheduleSummary = Readonly<{
  id: string;
  cadence: PayoutScheduleCadence;
  /** Weekly payouts: 1 = Monday … 7 = Sunday. */
  weekday: number | null;
  /** Monthly payouts: 1–31, clamped to the last day of a short month. */
  dayOfMonth: number | null;
  /** The provider's minimum in minor units; the platform's is enforced separately. */
  providerMinimumMinor: number | null;
  platformMinimumMinor: number | null;
  /** `max(platform, provider)`. A withdrawal below this is refused. */
  effectiveMinimumMinor: number;
  nextRunAt: string | null;
  paused: boolean;
  refusal: string | null;
}>;

export type SettlementConfigSummary = Readonly<{
  settlementMethod: SettlementMethod;
  currency: CommerceCurrency;
  commissionBps: number;
  commissionFlatMinor: number;
  feesBorneBy: FeesBearer;
  refundPolicyKind: RefundPolicyKind;
  refundPolicySummary: string;
  /** Processing fee the platform estimates for this provider and product, in minor units. */
  estimatedProviderFeeMinor: number;
  /** False when the processor's documented capabilities reject this configuration. */
  accepted: boolean;
  rejection: string | null;
}>;

export type ProviderAvailabilitySummary = Readonly<{
  provider: PaymentProviderId;
  enabled: boolean;
  state: "ready" | "missing" | "misconfigured" | "mode_blocked" | "approval_required";
  detail: string;
  liveKeys: boolean;
}>;

export type PaymentsAvailability = Readonly<{
  mode: "fixture" | "test_keys" | "live";
  providers: readonly ProviderAvailabilitySummary[];
  anyEnabled: boolean;
  closedReason: string | null;
}>;

export type RefundSummary = Readonly<{
  id: string;
  orderId: string;
  amountMinor: number;
  currency: CommerceCurrency;
  state: "requested" | "approved" | "processing" | "refunded" | "refused" | "failed";
  /** Why a refund was refused, in the buyer's words. */
  reason: string | null;
  requestedAt: string;
  settledAt: string | null;
}>;

export type DisputeSummary = Readonly<{
  id: string;
  orderId: string;
  provider: PaymentProviderId;
  state: "open" | "under_review" | "won" | "lost" | "expired";
  amountMinor: number;
  currency: CommerceCurrency;
  openedAt: string;
  dueAt: string | null;
  urgent: boolean;
  /** True when the platform can answer the dispute in-product rather than through support. */
  selfService: boolean;
  message: string;
}>;

export type PayoutRunSummary = Readonly<{
  id: string;
  payoutId: string;
  scheduleId: string | null;
  windowKey: string;
  state: "pending" | "processing" | "paid" | "failed" | "cancelled";
  amountMinor: number;
  currency: CommerceCurrency;
  /** `sandbox` proves the transfer used test keys; it is never presented as live. */
  executedAs: "none" | "sandbox" | "live";
  attempt: number;
  detail: string;
  createdAt: string;
  settledAt: string | null;
}>;

export type ReconciliationSummary = Readonly<{
  provider: PaymentProviderId;
  windowStart: string;
  windowEnd: string;
  /** What the providers reported. */
  providerPaidMinor: number;
  providerRefundedMinor: number;
  /** What the ledger recorded. */
  ledgerCollectedMinor: number;
  ledgerRefundedMinor: number;
  mismatchCount: number;
  /** Orders the provider says were paid but the platform has not recorded. */
  missingInLedger: readonly string[];
  notes: string;
  createdAt: string;
}>;

export function isProductPurchasable(product: CommerceProduct): boolean {
  return product.status === "published" && product.priceMinor > 0;
}

const settlementMethodValues = ["direct_split", "managed"] as const;
const refundPolicyKindValues = [
  "non_refundable",
  "full_within_24h",
  "full_within_7d_no_consumption",
  "full_before_start",
] as const;
const feesBearerValues = ["creator", "customer", "platform"] as const;
const cadenceValues = ["daily", "weekly", "monthly", "manual"] as const;
const payoutStateValues = ["pending", "processing", "paid", "failed", "cancelled"] as const;
const refundStateValues = [
  "requested",
  "approved",
  "processing",
  "refunded",
  "refused",
  "failed",
] as const;
const disputeStateValues = ["open", "under_review", "won", "lost", "expired"] as const;

const minorAmount = z.number().int();
const positiveMinor = z.number().int().positive();

export const checkoutQuoteSchema = z.object({
  productId: z.string(),
  currency: z.enum(currencyValues),
  provider: z.enum(providerValues),
  settlementMethod: z.enum(settlementMethodValues),
  baseMinor: positiveMinor,
  customerFeeMinor: minorAmount,
  totalMinor: positiveMinor,
  commissionMinor: minorAmount,
  providerFeeMinor: minorAmount,
  creatorNetMinor: minorAmount,
  feesBorneBy: z.enum(feesBearerValues),
  refundPolicy: z.object({ kind: z.enum(refundPolicyKindValues), summary: z.string() }),
  chargesDisclosed: z.boolean(),
  expiresAt: z.string().nullable(),
});

export const ledgerAccountBalanceSchema = z.object({
  accountCode: z.string(),
  slug: z.string(),
  ownerId: z.string().nullable(),
  currency: z.enum(currencyValues),
  balanceMinor: minorAmount,
});

export const ledgerJournalEntrySchema = z.object({
  journalId: z.string(),
  journalKey: z.string(),
  journalKeyParts: z.object({ kind: z.string(), id: z.string() }).nullable().optional(),
  currency: z.string(),
  postedAt: z.string(),
  entries: z.array(
    z.object({
      accountCode: z.string(),
      side: z.enum(["debit", "credit"]),
      amountMinor: positiveMinor,
    }),
  ),
});

export const creatorStatementSchema = z.object({
  currency: z.enum(currencyValues),
  availableMinor: minorAmount,
  clearingMinor: minorAmount,
  reservedMinor: minorAmount,
  lifetimeEarnedMinor: minorAmount,
  summary: z.string(),
  accounts: z.array(
    z.object({
      name: z.string(),
      label: z.string(),
      balanceMinor: minorAmount,
      currency: z.enum(currencyValues),
    }),
  ),
  journals: z.array(
    z.object({
      journalId: z.string(),
      label: z.string(),
      amountMinor: minorAmount,
      direction: z.enum(["in", "out", "internal"]),
      currency: z.enum(currencyValues),
    }),
  ),
  missing: z.array(z.string()),
});

export const payoutDestinationSummarySchema = z.object({
  id: z.string(),
  provider: z.enum(providerValues),
  type: z.enum(["bank", "mobile_money"]),
  label: z.string(),
  maskedAccount: z.string(),
  status: z.enum(["pending_verification", "verified", "rejected"]),
  verifiedAt: z.string().nullable(),
});

export const payoutScheduleSummarySchema = z.object({
  id: z.string(),
  cadence: z.enum(cadenceValues),
  weekday: z.number().int().min(1).max(7).nullable(),
  dayOfMonth: z.number().int().min(1).max(31).nullable(),
  providerMinimumMinor: minorAmount.nullable(),
  platformMinimumMinor: minorAmount.nullable(),
  effectiveMinimumMinor: minorAmount,
  nextRunAt: z.string().nullable(),
  paused: z.boolean(),
  refusal: z.string().nullable(),
});

export const settlementConfigSummarySchema = z.object({
  settlementMethod: z.enum(settlementMethodValues),
  currency: z.enum(currencyValues),
  commissionBps: z.number().int().min(0).max(10_000),
  commissionFlatMinor: minorAmount,
  feesBorneBy: z.enum(feesBearerValues),
  refundPolicyKind: z.enum(refundPolicyKindValues),
  refundPolicySummary: z.string(),
  estimatedProviderFeeMinor: minorAmount,
  accepted: z.boolean(),
  rejection: z.string().nullable(),
});

export const paymentsAvailabilitySchema = z.object({
  mode: z.enum(["fixture", "test_keys", "live"]),
  providers: z.array(
    z.object({
      provider: z.enum(providerValues),
      enabled: z.boolean(),
      state: z.enum(["ready", "missing", "misconfigured", "mode_blocked", "approval_required"]),
      detail: z.string(),
      liveKeys: z.boolean(),
    }),
  ),
  anyEnabled: z.boolean(),
  closedReason: z.string().nullable(),
});

export const refundSummarySchema = z.object({
  id: z.string(),
  orderId: z.string(),
  amountMinor: positiveMinor,
  currency: z.enum(currencyValues),
  state: z.enum(refundStateValues),
  reason: z.string().nullable(),
  requestedAt: z.string(),
  settledAt: z.string().nullable(),
});

export const disputeSummarySchema = z.object({
  id: z.string(),
  orderId: z.string(),
  provider: z.enum(providerValues),
  state: z.enum(disputeStateValues),
  amountMinor: minorAmount,
  currency: z.enum(currencyValues),
  openedAt: z.string(),
  dueAt: z.string().nullable(),
  urgent: z.boolean(),
  selfService: z.boolean(),
  message: z.string(),
});

export const payoutRunSummarySchema = z.object({
  id: z.string(),
  payoutId: z.string(),
  scheduleId: z.string().nullable(),
  windowKey: z.string(),
  state: z.enum(payoutStateValues),
  amountMinor: positiveMinor,
  currency: z.enum(currencyValues),
  executedAs: z.enum(["none", "sandbox", "live"]),
  attempt: z.number().int().positive(),
  detail: z.string(),
  createdAt: z.string(),
  settledAt: z.string().nullable(),
});

export const reconciliationSummarySchema = z.object({
  provider: z.enum(providerValues),
  windowStart: z.string(),
  windowEnd: z.string(),
  providerPaidMinor: minorAmount,
  providerRefundedMinor: minorAmount,
  ledgerCollectedMinor: minorAmount,
  ledgerRefundedMinor: minorAmount,
  mismatchCount: z.number().int().min(0),
  missingInLedger: z.array(z.string()),
  notes: z.string(),
  createdAt: z.string(),
});

/** Format an integer minor amount for display; never used for arithmetic. */
export function formatMinorAmount(amountMinor: number, currency: CommerceCurrency): string {
  const symbol = currency === "GHS" ? "₵" : currency === "USD" ? "$" : "";
  const sign = amountMinor < 0 ? "-" : "";
  const value = Math.abs(Math.round(amountMinor));
  const text = `${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
  return symbol === "" ? `${sign}${text} ${currency}` : `${sign}${symbol}${text}`;
}

/** Why a buyer cannot pay right now, in one sentence. Shared by checkout and the product page. */
export function describeAvailability(availability: PaymentsAvailability): string {
  if (availability.anyEnabled) return "Payments are open.";
  return availability.closedReason ?? "Payments are not available right now.";
}
