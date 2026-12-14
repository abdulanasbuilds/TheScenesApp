import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import type {
  CheckoutSession,
  CommerceEntitlement,
  CommerceOrder,
  CommercePayout,
  CommerceProduct,
  PaymentSettings,
} from "./commerce-wire";

const providerSchema = z.enum(["paystack", "flutterwave"]);
const currencySchema = z.enum(["GHS", "USD", "NGN", "KES", "ZAR"]);
const kindSchema = z.enum([
  "download",
  "course",
  "lesson",
  "bundle",
  "template",
  "live",
  "community",
]);
const statusSchema = z.enum(["draft", "published", "archived"]);

const marketplaceQuerySchema = z.object({
  limit: z.number().int().min(1).max(60).optional(),
  offset: z.number().int().min(0).optional(),
});

const productRefSchema = z.object({ slugOrId: z.string().min(1).max(120) });

const saveProductSchema = z.object({
  productId: z.string().uuid().nullable(),
  title: z.string().trim().min(2).max(140),
  slug: z.string().trim().min(2).max(90),
  description: z.string().max(20_000),
  kind: kindSchema,
  priceMinor: z.number().int().min(0).max(1_000_000_000),
  compareAtMinor: z.number().int().min(0).max(1_000_000_000).nullable(),
  currency: currencySchema,
  status: statusSchema,
  deliveryUrl: z.string().trim().url().max(2000).nullable(),
  deliveryKey: z.string().trim().max(2000).nullable(),
  includes: z.array(z.string().trim().min(1).max(120)).max(30),
});

const productStatusSchema = z.object({
  productId: z.string().uuid(),
  status: statusSchema,
});

const productIdSchema = z.object({ productId: z.string().uuid() });

const checkoutSchema = z.object({
  productId: z.string().uuid(),
  provider: providerSchema,
  customerName: z.string().trim().min(2).max(160),
  customerEmail: z.string().trim().email().max(254),
});

const referenceSchema = z.object({ reference: z.string().min(4).max(120) });

const refundSchema = z.object({
  orderId: z.string().uuid(),
  amountMinor: z.number().int().positive().max(1_000_000_000),
  reason: z.string().trim().min(2).max(300),
});

const payoutSchema = z.object({
  amountMinor: z.number().int().positive().max(1_000_000_000),
  currency: currencySchema,
  provider: providerSchema,
  destinationType: z.enum(["bank", "mobile_money"]),
  destinationLabel: z.string().trim().min(2).max(120),
  destinationAccount: z.string().trim().min(4).max(64),
  destinationBankCode: z.string().trim().max(40),
});

export const getPaymentSettingsFn = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({}), async (): Promise<PaymentSettings> => {
      const { getPaymentSettings } = await import("../../server/services/commerce.service.server");
      return getPaymentSettings();
    }),
  );

export const listMarketplaceProductsFn = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(marketplaceQuerySchema, async ({ data }): Promise<CommerceProduct[]> => {
      const { listMarketplaceProducts } =
        await import("../../server/services/commerce.service.server");
      return listMarketplaceProducts(data.limit ?? 24, data.offset ?? 0);
    }),
  );

export const getMarketplaceProductFn = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(productRefSchema, async ({ data }): Promise<CommerceProduct | null> => {
      const { getMarketplaceProduct } =
        await import("../../server/services/commerce.service.server");
      return getMarketplaceProduct(data.slugOrId);
    }),
  );

export const listCreatorProductsFn = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({}), async () => {
      const { listCreatorProducts } = await import("../../server/services/commerce.service.server");
      return listCreatorProducts();
    }),
  );

export const saveCommerceProductFn = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(saveProductSchema, async ({ data, requestId }) => {
      const { saveCommerceProduct } = await import("../../server/services/commerce.service.server");
      return saveCommerceProduct(data, requestId);
    }),
  );

export const setCommerceProductStatusFn = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(productStatusSchema, async ({ data, requestId }) => {
      const { setCommerceProductStatus } =
        await import("../../server/services/commerce.service.server");
      return setCommerceProductStatus(data.productId, data.status, requestId);
    }),
  );

export const deleteCommerceProductFn = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(productIdSchema, async ({ data, requestId }) => {
      const { deleteCommerceProduct } =
        await import("../../server/services/commerce.service.server");
      return deleteCommerceProduct(data.productId, requestId);
    }),
  );

export const beginCheckoutFn = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(checkoutSchema, async ({ data, requestId }): Promise<CheckoutSession> => {
      const { beginCheckout } = await import("../../server/services/commerce.service.server");
      return beginCheckout(data, requestId);
    }),
  );

export const verifyCheckoutFn = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(referenceSchema, async ({ data }) => {
      const { verifyCheckout } = await import("../../server/services/commerce.service.server");
      return verifyCheckout(data.reference);
    }),
  );

export const listMyOrdersFn = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({}), async (): Promise<CommerceOrder[]> => {
      const { listMyOrders } = await import("../../server/services/commerce.service.server");
      return listMyOrders();
    }),
  );

export const listMyEntitlementsFn = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({}), async (): Promise<CommerceEntitlement[]> => {
      const { listMyEntitlements } = await import("../../server/services/commerce.service.server");
      return listMyEntitlements();
    }),
  );

export const listCreatorOrdersFn = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({}), async () => {
      const { listCreatorOrders } = await import("../../server/services/commerce.service.server");
      return listCreatorOrders();
    }),
  );

export const listCreatorPayoutsFn = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({}), async () => {
      const { listCreatorPayouts } = await import("../../server/services/commerce.service.server");
      return listCreatorPayouts();
    }),
  );

export const refundCommerceOrderFn = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(refundSchema, async ({ data }) => {
      const { refundOrder } = await import("../../server/services/commerce.service.server");
      return refundOrder(data);
    }),
  );

export const requestCommercePayoutFn = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(payoutSchema, async ({ data, requestId }) => {
      const { requestPayout } = await import("../../server/services/commerce.service.server");
      return requestPayout(data, requestId);
    }),
  );

/** Buyer-facing payout shape list used by the connected library view. */
export type ConnectedPayoutList = readonly CommercePayout[];
