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

export function isProductPurchasable(product: CommerceProduct): boolean {
  return product.status === "published" && product.priceMinor > 0;
}
