import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../db/database.types";
import {
  checkoutResultSchema,
  commerceEntitlementSchema,
  commerceOrderSchema,
  commercePayoutSchema,
  commerceProductSchema,
  entitlementListResultSchema,
  orderListResultSchema,
  payoutListResultSchema,
  productListResultSchema,
  productResultSchema,
  type CheckoutOrder,
  type CommerceEntitlement,
  type CommerceOrder,
  type CommercePayout,
  type CommerceProduct,
} from "../../features/commerce/commerce-wire";

type Client = SupabaseClient<Database>;

export type CommerceCommandResult = Readonly<{
  ok: boolean;
  changed: boolean;
  code?: string;
  reason?: string;
  productId?: string;
  orderId?: string;
  payoutId?: string;
}>;

type RpcEnvelope = {
  ok?: boolean;
  changed?: boolean;
  code?: string;
  reason?: string;
  product?: { id?: string };
  orderId?: string;
  payout?: { id?: string };
};

function toCommandResult(data: Json | null): CommerceCommandResult {
  const value = (data ?? { ok: false, code: "unavailable" }) as unknown as RpcEnvelope;
  return {
    ok: value.ok === true,
    changed: value.changed === true,
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    ...(typeof value.reason === "string" ? { reason: value.reason } : {}),
    ...(typeof value.product?.id === "string" ? { productId: value.product.id } : {}),
    ...(typeof value.orderId === "string" ? { orderId: value.orderId } : {}),
    ...(typeof value.payout?.id === "string" ? { payoutId: value.payout.id } : {}),
  };
}

function asArray<T>(value: T[] | undefined | null): T[] {
  return Array.isArray(value) ? value : [];
}

type ProductRow = {
  id: string;
  workspace_id: string;
  title: string;
  slug: string;
  kind: string;
  description: string;
  price_minor: number;
  compare_at_minor: number | null;
  currency: string;
  status: string;
  /**
   * The paid delivery location. Absent on the public marketplace read (mvp_0040 withholds these
   * columns from client roles), so a missing value maps to `null` rather than failing the schema.
   */
  delivery_url?: string | null;
  delivery_key?: string | null;
  includes: string[];
  created_at: string;
  updated_at: string;
};

function mapProductRow(row: ProductRow): CommerceProduct | null {
  const parsed = commerceProductSchema.safeParse({
    id: row.id,
    workspaceId: row.workspace_id,
    title: row.title,
    slug: row.slug,
    kind: row.kind,
    description: row.description,
    priceMinor: row.price_minor,
    compareAtMinor: row.compare_at_minor,
    currency: row.currency,
    status: row.status,
    deliveryUrl: row.delivery_url ?? null,
    deliveryKey: row.delivery_key ?? null,
    includes: row.includes ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Connected commerce reads and writes.
 *
 * Every creator write delegates to a SECURITY DEFINER function that re-derives the caller from
 * auth.uid() and checks workspace management. Public marketplace reads are caller-bound too, so a
 * draft product is never visible to a stranger. Fulfilment and refunds are not exposed here: they
 * live on the service-role client in the service layer.
 */
export class CommerceRepository {
  constructor(private readonly client: Client) {}

  // ---------------------------------------------------------------------------------------------
  // Public marketplace.
  // ---------------------------------------------------------------------------------------------

  async listMarketplaceProducts(limit = 24, offset = 0): Promise<CommerceProduct[]> {
    const { data, error } = await this.client.rpc("list_marketplace_products", {
      p_limit: limit,
      p_offset: offset,
    });
    if (error) throw error;
    const parsed = productListResultSchema.safeParse(data ?? null);
    if (!parsed.success || !parsed.data.ok) return [];
    return asArray(parsed.data.products);
  }

  async getMarketplaceProduct(productId: string): Promise<CommerceProduct | null> {
    const { data, error } = await this.client.rpc("get_marketplace_product", {
      p_product_id: productId,
    });
    if (error) throw error;
    const parsed = productResultSchema.safeParse(data ?? null);
    if (!parsed.success || !parsed.data.ok || !parsed.data.product) return null;
    return parsed.data.product;
  }

  /**
   * Resolve a published product by its public slug.
   *
   * A direct indexed select is used rather than an RPC because the marketplace links by slug and the
   * published-product select policy already restricts visibility. Draft and archived products are
   * filtered out, so a guessed slug can never reveal an unpublished listing.
   *
   * The paid delivery columns are deliberately not selected: mvp_0040 withholds delivery_url and
   * delivery_key from client roles, and a marketplace visitor must never receive them. A buyer's own
   * delivery location comes from `list_my_entitlements` instead.
   */
  async getPublishedProductBySlug(slug: string): Promise<CommerceProduct | null> {
    const { data, error } = await this.client
      .from("commerce_products")
      .select(
        "id, workspace_id, title, slug, kind, description, price_minor, compare_at_minor, currency, status, includes, created_at, updated_at",
      )
      .eq("slug", slug)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return mapProductRow(data);
  }

  // ---------------------------------------------------------------------------------------------
  // Creator product management.
  // ---------------------------------------------------------------------------------------------

  async listCreatorProducts(workspaceId: string): Promise<CommerceProduct[]> {
    const { data, error } = await this.client.rpc("creator_list_commerce_products", {
      p_workspace_id: workspaceId,
    });
    if (error) throw error;
    const parsed = productListResultSchema.safeParse(data ?? null);
    if (!parsed.success || !parsed.data.ok) return [];
    return asArray(parsed.data.products);
  }

  async saveProduct(input: {
    productId: string | null;
    workspaceId: string;
    title: string;
    slug: string;
    description: string;
    kind: string;
    priceMinor: number;
    compareAtMinor: number | null;
    currency: string;
    status: string;
    deliveryUrl: string | null;
    deliveryKey: string | null;
    includes: string[];
    requestId: string;
  }): Promise<CommerceCommandResult> {
    const { data, error } = await this.client.rpc("creator_save_commerce_product", {
      p_product_id: input.productId,
      p_workspace_id: input.workspaceId,
      p_title: input.title,
      p_slug: input.slug,
      p_description: input.description,
      p_kind: input.kind,
      p_price_minor: input.priceMinor,
      p_compare_at_minor: input.compareAtMinor,
      p_currency: input.currency,
      p_status: input.status,
      p_delivery_url: input.deliveryUrl,
      p_delivery_key: input.deliveryKey,
      p_includes: input.includes,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toCommandResult(data);
  }

  async setProductStatus(
    productId: string,
    status: string,
    requestId: string,
  ): Promise<CommerceCommandResult> {
    const { data, error } = await this.client.rpc("creator_set_commerce_product_status", {
      p_product_id: productId,
      p_status: status,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toCommandResult(data);
  }

  async deleteProduct(productId: string, requestId: string): Promise<CommerceCommandResult> {
    const { data, error } = await this.client.rpc("creator_delete_commerce_product", {
      p_product_id: productId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toCommandResult(data);
  }

  // ---------------------------------------------------------------------------------------------
  // Checkout, orders, entitlements, payouts (caller-bound).
  // ---------------------------------------------------------------------------------------------

  async beginCheckout(input: {
    productId: string;
    provider: string;
    customerName: string;
    customerEmail: string;
    requestId: string;
  }): Promise<{ ok: boolean; code?: string; reason?: string; order?: CheckoutOrder }> {
    const { data, error } = await this.client.rpc("begin_commerce_checkout", {
      p_product_id: input.productId,
      p_provider: input.provider,
      p_customer_name: input.customerName,
      p_customer_email: input.customerEmail,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    const parsed = checkoutResultSchema.safeParse(data ?? null);
    if (!parsed.success) return { ok: false, code: "unavailable" };
    return {
      ok: parsed.data.ok,
      ...(parsed.data.code ? { code: parsed.data.code } : {}),
      ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
      ...(parsed.data.order ? { order: parsed.data.order } : {}),
    };
  }

  async listMyOrders(): Promise<CommerceOrder[]> {
    const { data, error } = await this.client.rpc("list_my_orders");
    if (error) throw error;
    const parsed = orderListResultSchema.safeParse(data ?? null);
    if (!parsed.success || !parsed.data.ok) return [];
    return asArray(parsed.data.orders);
  }

  async listMyEntitlements(): Promise<CommerceEntitlement[]> {
    const { data, error } = await this.client.rpc("list_my_entitlements");
    if (error) throw error;
    const parsed = entitlementListResultSchema.safeParse(data ?? null);
    if (!parsed.success || !parsed.data.ok) return [];
    return asArray(parsed.data.entitlements);
  }

  async listCreatorOrders(workspaceId: string): Promise<CommerceOrder[]> {
    const { data, error } = await this.client.rpc("creator_list_commerce_orders", {
      p_workspace_id: workspaceId,
    });
    if (error) throw error;
    const parsed = orderListResultSchema.safeParse(data ?? null);
    if (!parsed.success || !parsed.data.ok) return [];
    return asArray(parsed.data.orders);
  }

  async listCreatorPayouts(workspaceId: string): Promise<CommercePayout[]> {
    const { data, error } = await this.client.rpc("creator_list_commerce_payouts", {
      p_workspace_id: workspaceId,
    });
    if (error) throw error;
    const parsed = payoutListResultSchema.safeParse(data ?? null);
    if (!parsed.success || !parsed.data.ok) return [];
    return asArray(parsed.data.payouts);
  }

  async requestPayout(input: {
    workspaceId: string;
    amountMinor: number;
    currency: string;
    provider: string;
    destinationType: string;
    destinationLabel: string;
    destinationAccount: string;
    destinationBankCode: string;
    requestId: string;
  }): Promise<CommerceCommandResult> {
    const { data, error } = await this.client.rpc("creator_request_commerce_payout", {
      p_workspace_id: input.workspaceId,
      p_amount_minor: input.amountMinor,
      p_currency: input.currency,
      p_provider: input.provider,
      p_destination_type: input.destinationType,
      p_destination_label: input.destinationLabel,
      p_destination_account: input.destinationAccount,
      p_destination_bank_code: input.destinationBankCode,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toCommandResult(data);
  }

  async availableBalanceMinor(workspaceId: string): Promise<number> {
    const { data, error } = await this.client.rpc("commerce_workspace_available_minor", {
      p_workspace_id: workspaceId,
    });
    if (error) throw error;
    const value = typeof data === "number" ? data : Number(data ?? 0);
    return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  }

  async orderByReference(reference: string): Promise<CommerceOrder | null> {
    const { data, error } = await this.client
      .from("commerce_orders")
      .select("*")
      .eq("reference", reference)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const product = await this.client
      .from("commerce_products")
      .select("title, slug")
      .eq("id", data.product_id)
      .maybeSingle();
    const parsed = commerceOrderSchema.safeParse({
      id: data.id,
      workspaceId: data.workspace_id,
      productId: data.product_id,
      reference: data.reference,
      customerName: data.customer_name,
      customerEmail: data.customer_email,
      currency: data.currency,
      amountMinor: data.amount_minor,
      platformFeeMinor: data.platform_fee_minor,
      netMinor: data.net_minor,
      provider: data.provider,
      providerReference: data.provider_reference,
      status: data.status,
      refundedMinor: data.refunded_minor,
      createdAt: data.created_at,
      paidAt: data.paid_at,
      productTitle: product.data?.title ?? "",
      productSlug: product.data?.slug ?? "",
    });
    return parsed.success ? parsed.data : null;
  }
}

/**
 * Service-role commerce operations. These move money-linked state and are only reachable through a
 * `service_role` client, so this class must never be constructed with a user session.
 */
export class CommerceServiceRepository {
  constructor(private readonly client: Client) {}

  async recordPaymentEvent(input: {
    provider: string;
    eventId: string;
    eventType: string;
    orderId: string | null;
    reference: string | null;
    amountMinor: number | null;
    payload: Json;
  }): Promise<{ ok: boolean; duplicate: boolean; eventId?: string }> {
    const { data, error } = await this.client.rpc("commerce_record_payment_event", {
      p_provider: input.provider,
      p_event_id: input.eventId,
      p_event_type: input.eventType,
      p_order_id: input.orderId,
      p_reference: input.reference,
      p_amount_minor: input.amountMinor,
      p_payload: input.payload,
    });
    if (error) throw error;
    const value = (data ?? {}) as unknown as {
      ok?: boolean;
      duplicate?: boolean;
      eventId?: string;
    };
    return {
      ok: value.ok === true,
      duplicate: value.duplicate === true,
      ...(typeof value.eventId === "string" ? { eventId: value.eventId } : {}),
    };
  }

  async fulfillOrder(input: {
    orderId: string;
    provider: string;
    providerReference: string;
    amountMinor: number;
    /** The processor's actual charge, which the ledger books instead of an estimate. */
    providerFeeMinor?: number;
  }): Promise<CommerceCommandResult> {
    const { data, error } = await this.client.rpc("commerce_fulfill_order", {
      p_order_id: input.orderId,
      p_provider: input.provider,
      p_provider_reference: input.providerReference,
      p_amount_minor: input.amountMinor,
      ...(input.providerFeeMinor === undefined
        ? {}
        : { p_provider_fee_minor: input.providerFeeMinor }),
    });
    if (error) throw error;
    return toCommandResult(data);
  }

  async applyRefund(input: {
    orderId: string;
    refundMinor: number;
    providerReference: string;
  }): Promise<CommerceCommandResult> {
    const { data, error } = await this.client.rpc("commerce_apply_refund", {
      p_order_id: input.orderId,
      p_refund_minor: input.refundMinor,
      p_provider_reference: input.providerReference,
    });
    if (error) throw error;
    return toCommandResult(data);
  }

  async setPayoutStatus(input: {
    payoutId: string;
    status: string;
    providerReference: string | null;
  }): Promise<CommerceCommandResult> {
    const { data, error } = await this.client.rpc("commerce_set_payout_status", {
      p_payout_id: input.payoutId,
      p_status: input.status,
      p_provider_reference: input.providerReference,
    });
    if (error) throw error;
    return toCommandResult(data);
  }

  /**
   * A payout's current status, for reconciling a provider transfer notification. Service-role only:
   * the caller-bound reads on `CommerceRepository` are scoped to the creator's own workspace, which is
   * the wrong authority for a webhook.
   */
  async payoutById(
    payoutId: string,
  ): Promise<{ id: string; status: string; providerReference: string | null } | null> {
    const { data, error } = await this.client
      .from("commerce_payouts")
      .select("id, status, provider_reference")
      .eq("id", payoutId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      id: data.id,
      status: data.status,
      providerReference: data.provider_reference ?? null,
    };
  }

  async orderById(orderId: string): Promise<CommerceOrder | null> {
    const { data, error } = await this.client
      .from("commerce_orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const product = await this.client
      .from("commerce_products")
      .select("title, slug")
      .eq("id", data.product_id)
      .maybeSingle();
    const parsed = commerceOrderSchema.safeParse({
      id: data.id,
      workspaceId: data.workspace_id,
      productId: data.product_id,
      reference: data.reference,
      customerName: data.customer_name,
      customerEmail: data.customer_email,
      currency: data.currency,
      amountMinor: data.amount_minor,
      platformFeeMinor: data.platform_fee_minor,
      netMinor: data.net_minor,
      provider: data.provider,
      providerReference: data.provider_reference,
      status: data.status,
      refundedMinor: data.refunded_minor,
      createdAt: data.created_at,
      paidAt: data.paid_at,
      productTitle: product.data?.title ?? "",
      productSlug: product.data?.slug ?? "",
    });
    return parsed.success ? parsed.data : null;
  }

  async orderByReference(reference: string): Promise<CommerceOrder | null> {
    const { data, error } = await this.client
      .from("commerce_orders")
      .select("id")
      .eq("reference", reference)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return this.orderById(data.id);
  }
}
