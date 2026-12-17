import "@tanstack/react-start/server-only";
import { getRequestHeader } from "@tanstack/react-start/server";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import {
  CommerceRepository,
  CommerceServiceRepository,
  type CommerceCommandResult,
} from "../repositories/commerce.repository.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";
import { createServiceRoleClient } from "../supabase/service-client.server";
import { PublicAppError } from "../../features/shared/safe-handler";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";
import { readRuntimeEnv, type RuntimeEnvSource } from "../runtime-env.server";
import { normalizeApprovedHostedOrigin } from "../../features/auth/redirects";
import {
  PaymentProviderError,
  flutterwaveWebhookHash,
  getPaymentProvider,
  parseDisputeEvent,
  parseFlutterwaveTransferEvent,
  parseFlutterwaveWebhook,
  parsePaystackTransferEvent,
  parsePaystackWebhook,
  paystackWebhookSecret,
  verifyFlutterwaveHash,
  verifyPaystackSignature,
} from "../payments/payment-provider.server";
import { readPaymentConfig, type PaymentProviderId } from "../payments/payment-config.server";
import {
  checkoutMode,
  createPayoutRestriction,
  payoutCreator,
  reconcilePayoutAttempt,
  recordDispute,
  refundOrderPayment,
  settleOrderPayment,
} from "../payments/payments-wiring.server";
import type { PayoutRunOutcome } from "../payments/payments-orchestrator";
import type { SettleOutcome } from "../payments/payments-orchestrator";
import type {
  CheckoutOrder,
  CheckoutSession,
  CommerceEntitlement,
  CommerceOrder,
  CommercePayout,
  CommerceProduct,
  PaymentSettings,
} from "../../features/commerce/commerce-wire";
import { normalizeCurrency } from "../payments/payment-currency";
import type { Json } from "../../../db/database.types";

const MAX_WEBHOOK_BYTES = 64 * 1024;

function mapFailure(code: string | undefined): PublicAppError {
  switch (code) {
    case "not_authenticated":
      return new PublicAppError("UNAUTHENTICATED", "Sign in to continue.");
    case "forbidden":
      return new PublicAppError("FORBIDDEN", "You do not have permission to do that here.");
    case "not_found":
      return new PublicAppError("NOT_FOUND", "That item no longer exists.");
    case "invalid":
      return new PublicAppError("VALIDATION", "Please check the details and try again.");
    case "conflict":
      return new PublicAppError("CONFLICT", "That change conflicts with the current state.");
    case "insufficient_balance":
      return new PublicAppError("CONFLICT", "That is more than your available balance.");
    case "already_owned":
      return new PublicAppError("CONFLICT", "You already own this product.");
    default:
      return new PublicAppError("UNAVAILABLE", "Could not save your changes. Please try again.");
  }
}

function guard(result: CommerceCommandResult): CommerceCommandResult {
  if (!result.ok) throw mapFailure(result.reason ?? result.code);
  return result;
}

async function requirePrincipal(message: string): Promise<{ userId: string }> {
  applyPrivateNoStoreResponse();
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", message);
  return principal;
}

async function withWriteLimit(
  policy: "creator-write" | "account-write",
  message: string,
  limitMessage: string,
): Promise<{ userId: string }> {
  const principal = await requirePrincipal(message);
  assertRateLimit(await consumeRateLimit(policy, principal.userId), limitMessage);
  return principal;
}

/** Resolve the caller's creator workspace id from RLS-visible rows only. */
async function resolveWorkspaceId(client: ReturnType<typeof createRequestSupabaseClient>) {
  const { data, error } = await client
    .from("workspaces")
    .select("id")
    .eq("kind", "creator")
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

/** Build the buyer return URL, preferring the configured HTTPS origin. */
function resolveCheckoutOrigin(): string {
  const source: RuntimeEnvSource = readRuntimeEnv();
  const configured = normalizeApprovedHostedOrigin(source.APP_ORIGIN);
  if (configured) return configured;

  const headerOrigin = getRequestHeader("origin")?.trim() ?? "";
  if (headerOrigin) {
    try {
      const url = new URL(headerOrigin);
      if (
        (url.protocol === "https:" || url.protocol === "http:") &&
        !url.username &&
        !url.password &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash
      ) {
        return url.origin;
      }
    } catch {
      // fall through to the configuration error below
    }
  }

  throw new PublicAppError(
    "UNAVAILABLE",
    "Set APP_ORIGIN to the application's HTTPS origin so buyers can return after paying.",
  );
}

function assertProviderReady(provider: PaymentProviderId): void {
  const config = readPaymentConfig()[provider];
  if (config.state === "ready") return;
  throw new PublicAppError("UNAVAILABLE", `${config.label} is not connected yet. ${config.detail}`);
}

// -------------------------------------------------------------------------------------------------
// Public settings and marketplace reads.
// -------------------------------------------------------------------------------------------------

export function getPaymentSettings(): PaymentSettings {
  const config = readPaymentConfig();
  const anyReady = config.anyReady;
  return {
    providers: config.providers.map((provider) => ({
      id: provider.id,
      label: provider.label,
      state: provider.state,
      missingVariables: [...provider.missingVariables],
      detail: provider.detail,
    })),
    anyReady,
    message: anyReady
      ? "Card and Mobile Money payments run through the connected processor."
      : "Checkout is prepared but no payment processor is connected yet. Add Paystack or Flutterwave keys in the server environment to accept payments.",
  };
}

export async function listMarketplaceProducts(limit = 24, offset = 0): Promise<CommerceProduct[]> {
  applyPrivateNoStoreResponse();
  const repo = new CommerceRepository(createRequestSupabaseClient());
  return repo.listMarketplaceProducts(limit, offset);
}

export async function getMarketplaceProduct(slugOrId: string): Promise<CommerceProduct | null> {
  applyPrivateNoStoreResponse();
  const repo = new CommerceRepository(createRequestSupabaseClient());
  const bySlug = await repo.getPublishedProductBySlug(slugOrId);
  if (bySlug) return bySlug;
  return repo.getMarketplaceProduct(slugOrId);
}

// -------------------------------------------------------------------------------------------------
// Creator products.
// -------------------------------------------------------------------------------------------------

export async function listCreatorProducts(): Promise<{
  workspaceId: string | null;
  products: CommerceProduct[];
}> {
  await requirePrincipal("Sign in to manage your products.");
  const client = createRequestSupabaseClient();
  const workspaceId = await resolveWorkspaceId(client);
  if (!workspaceId) return { workspaceId: null, products: [] };
  const products = await new CommerceRepository(client).listCreatorProducts(workspaceId);
  return { workspaceId, products };
}

export type SaveProductInput = Readonly<{
  productId: string | null;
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
}>;

export async function saveCommerceProduct(
  input: SaveProductInput,
  requestId: string,
): Promise<{ workspaceId: string; products: CommerceProduct[] }> {
  await withWriteLimit(
    "creator-write",
    "Sign in to save a product.",
    "Please wait a moment before saving again.",
  );
  const client = createRequestSupabaseClient();
  const workspaceId = await resolveWorkspaceId(client);
  if (!workspaceId) {
    throw new PublicAppError("CONFLICT", "Create your creator workspace first.");
  }
  const repo = new CommerceRepository(client);
  guard(
    await repo.saveProduct({
      ...input,
      workspaceId,
      requestId,
    }),
  );
  const products = await repo.listCreatorProducts(workspaceId);
  return { workspaceId, products };
}

export async function setCommerceProductStatus(
  productId: string,
  status: "draft" | "published" | "archived",
  requestId: string,
): Promise<{ products: CommerceProduct[] }> {
  await withWriteLimit(
    "creator-write",
    "Sign in to update a product.",
    "Please wait a moment before changing products.",
  );
  const client = createRequestSupabaseClient();
  const repo = new CommerceRepository(client);
  guard(await repo.setProductStatus(productId, status, requestId));
  const workspaceId = await resolveWorkspaceId(client);
  return { products: workspaceId ? await repo.listCreatorProducts(workspaceId) : [] };
}

export async function deleteCommerceProduct(
  productId: string,
  requestId: string,
): Promise<{ products: CommerceProduct[] }> {
  await withWriteLimit(
    "creator-write",
    "Sign in to delete a product.",
    "Please wait a moment before deleting products.",
  );
  const client = createRequestSupabaseClient();
  const repo = new CommerceRepository(client);
  guard(await repo.deleteProduct(productId, requestId));
  const workspaceId = await resolveWorkspaceId(client);
  return { products: workspaceId ? await repo.listCreatorProducts(workspaceId) : [] };
}

// -------------------------------------------------------------------------------------------------
// Checkout.
// -------------------------------------------------------------------------------------------------

export async function beginCheckout(
  input: {
    productId: string;
    provider: PaymentProviderId;
    customerName: string;
    customerEmail: string;
  },
  requestId: string,
): Promise<CheckoutSession> {
  await withWriteLimit(
    "account-write",
    "Sign in to check out.",
    "Please wait a moment before starting another checkout.",
  );

  // Refuse before creating an order when the processor cannot take a payment, so a buyer never sees a
  // pending order that can never be completed and no money-looking row is written for a payment that
  // could not have happened.
  const mode = checkoutMode(input.provider);
  if (!mode.processorAvailable) {
    throw new PublicAppError("UNAVAILABLE", mode.detail);
  }
  assertProviderReady(input.provider);

  const client = createRequestSupabaseClient();
  const repo = new CommerceRepository(client);
  const started = await repo.beginCheckout({ ...input, requestId });
  if (!started.ok || !started.order) {
    throw mapFailure(started.reason ?? started.code);
  }

  const order: CheckoutOrder = started.order;
  const callbackUrl = new URL("/checkout/complete", resolveCheckoutOrigin());
  callbackUrl.searchParams.set("reference", order.reference);
  callbackUrl.searchParams.set("provider", order.provider);

  const provider = getPaymentProvider(input.provider);
  try {
    const initialized = await provider.initialize({
      reference: order.reference,
      amountMinor: order.amountMinor,
      currency: order.currency,
      email: input.customerEmail,
      name: input.customerName,
      callbackUrl: callbackUrl.toString(),
      description: `The Scenes order ${order.reference}`,
    });
    return {
      order,
      authorizationUrl: initialized.authorizationUrl,
      redirectRequired: true,
    };
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      throw new PublicAppError(
        "UNAVAILABLE",
        error.retryable
          ? "The payment processor could not be reached. Please try again in a moment."
          : "The payment processor rejected this checkout. Please try again.",
      );
    }
    throw error;
  }
}

export type CheckoutVerification = Readonly<{
  reference: string;
  status: "paid" | "pending" | "failed" | "unknown";
  productSlug: string | null;
}>;

export async function verifyCheckout(reference: string): Promise<CheckoutVerification> {
  await requirePrincipal("Sign in to confirm your payment.");
  const client = createRequestSupabaseClient();
  const repo = new CommerceRepository(client);
  const order = await repo.orderByReference(reference);
  if (!order) throw new PublicAppError("NOT_FOUND", "That order does not exist.");

  if (order.status === "paid") {
    return { reference, status: "paid", productSlug: order.productSlug || null };
  }
  if (order.status === "refunded" || order.status === "failed") {
    return { reference, status: "failed", productSlug: order.productSlug || null };
  }

  assertProviderReady(order.provider);
  const verified = await getPaymentProvider(order.provider).verify(order.reference);

  if (verified.status !== "paid") {
    return {
      reference,
      status: verified.status === "failed" ? "failed" : "pending",
      productSlug: order.productSlug || null,
    };
  }

  // Settling goes through the payments orchestrator: it re-checks the reference, the amount and the
  // currency, writes exactly one journal, and only then marks the order paid. A mismatch is refused
  // here rather than granted access for an amount that does not match the order.
  let outcome: SettleOutcome;
  try {
    outcome = await settleOrderPayment(order.id, {
      status: "paid",
      providerReference: verified.providerReference || order.reference,
      amountMinor: verified.amountMinor,
      currency: order.currency,
    });
  } catch (error) {
    if (error instanceof PaymentProviderError || error instanceof PublicAppError) throw error;
    throw error;
  }

  if (outcome.code === "settled" || outcome.code === "already_settled") {
    return { reference, status: "paid", productSlug: order.productSlug || null };
  }
  throw new PublicAppError("CONFLICT", settleRefusal(outcome.code));
}

/** Plain-English reason a verified payment could not be settled. */
function settleRefusal(code: SettleOutcome["code"]): string {
  switch (code) {
    case "amount_mismatch":
      return "The paid amount did not match this order, so access was not granted.";
    case "currency_mismatch":
      return "The payment was made in a different currency, so access was not granted.";
    case "reference_mismatch":
      return "The processor's answer did not match this order, so access was not granted.";
    case "not_paid":
      return "The processor does not report this payment as complete yet.";
    case "order_not_pending":
      return "This order is no longer waiting for payment.";
    case "fulfilment_failed":
      return "Payment was received but the order could not be opened. Our team has been alerted.";
    case "ledger_pending":
      return "Payment was received but could not be recorded yet. Please refresh in a moment.";
    default:
      return "This payment could not be confirmed.";
  }
}

// -------------------------------------------------------------------------------------------------
// Buyer and creator reads, refunds, payouts.
// -------------------------------------------------------------------------------------------------

export async function listMyOrders(): Promise<CommerceOrder[]> {
  await requirePrincipal("Sign in to see your orders.");
  return new CommerceRepository(createRequestSupabaseClient()).listMyOrders();
}

export async function listMyEntitlements(): Promise<CommerceEntitlement[]> {
  await requirePrincipal("Sign in to see your library.");
  return new CommerceRepository(createRequestSupabaseClient()).listMyEntitlements();
}

export async function listCreatorOrders(): Promise<{
  workspaceId: string | null;
  orders: CommerceOrder[];
  availableMinor: number;
}> {
  await requirePrincipal("Sign in to see your orders.");
  const client = createRequestSupabaseClient();
  const workspaceId = await resolveWorkspaceId(client);
  if (!workspaceId) return { workspaceId: null, orders: [], availableMinor: 0 };
  const repo = new CommerceRepository(client);
  const [orders, availableMinor] = await Promise.all([
    repo.listCreatorOrders(workspaceId),
    repo.availableBalanceMinor(workspaceId),
  ]);
  return { workspaceId, orders, availableMinor };
}

export async function listCreatorPayouts(): Promise<{
  workspaceId: string | null;
  payouts: CommercePayout[];
  availableMinor: number;
}> {
  await requirePrincipal("Sign in to see your payouts.");
  const client = createRequestSupabaseClient();
  const workspaceId = await resolveWorkspaceId(client);
  if (!workspaceId) return { workspaceId: null, payouts: [], availableMinor: 0 };
  const repo = new CommerceRepository(client);
  const [payouts, availableMinor] = await Promise.all([
    repo.listCreatorPayouts(workspaceId),
    repo.availableBalanceMinor(workspaceId),
  ]);
  return { workspaceId, payouts, availableMinor };
}

/**
 * Request a withdrawal and immediately execute the processor transfer.
 *
 * The request is recorded first — caller-bound, so the creator's balance and workspace ownership are
 * checked — then the money is actually sent through the provider adapter. The payout is only moved to
 * a settled state after the processor accepts the transfer, so a creator never sees a "paid" payout
 * the bank never received. A definitive processor rejection marks the payout failed; an ambiguous
 * network failure leaves it pending so a later transfer notification can still reconcile it.
 */
export async function requestPayout(
  input: {
    amountMinor: number;
    currency: string;
    provider: PaymentProviderId;
    destinationType: "bank" | "mobile_money";
    destinationLabel: string;
    destinationAccount: string;
    destinationBankCode: string;
  },
  requestId: string,
): Promise<{ payouts: CommercePayout[]; availableMinor: number }> {
  await withWriteLimit(
    "creator-write",
    "Sign in to request a payout.",
    "Please wait a moment before requesting another payout.",
  );
  assertProviderReady(input.provider);

  // Recording the real transfer outcome needs the service-role client. Refuse before creating a
  // payout row when it is absent, so no withdrawal is left pending that can never be executed.
  const service = createServiceRoleClient();
  if (!service) {
    throw new PublicAppError(
      "UNAVAILABLE",
      "Payouts need the server service-role key. Add SUPABASE_SERVICE_ROLE_KEY to enable them.",
    );
  }

  const client = createRequestSupabaseClient();
  const workspaceId = await resolveWorkspaceId(client);
  if (!workspaceId) throw new PublicAppError("CONFLICT", "Create your creator workspace first.");
  const repo = new CommerceRepository(client);

  // One payout at a time, decided in the database: an interrupted transfer stays open until it is
  // reconciled against the processor, so a second click cannot send the money twice.
  const outcome: PayoutRunOutcome = await payoutCreator(workspaceId, { manualRequest: true });
  if (outcome.outcome === "skipped" || outcome.outcome === "blocked") {
    throw new PublicAppError("CONFLICT", outcome.detail);
  }

  const [payouts, availableMinor] = await Promise.all([
    repo.listCreatorPayouts(workspaceId),
    repo.availableBalanceMinor(workspaceId),
  ]);
  return { payouts, availableMinor };
}

/**
 * Refund a paid order through the provider, then record the confirmed refund in the ledger.
 *
 * The creator can only see their own workspace's orders (RLS), so a successful read here proves
 * management. The provider response is authoritative: the ledger is only changed after the processor
 * accepts the refund, and a partial refund keeps the entitlement until the order is fully refunded.
 */
export async function refundOrder(input: {
  orderId: string;
  amountMinor: number;
  reason: string;
}): Promise<{ orders: CommerceOrder[] }> {
  await withWriteLimit(
    "creator-write",
    "Sign in to refund an order.",
    "Please wait a moment before issuing another refund.",
  );
  const client = createRequestSupabaseClient();
  const repo = new CommerceRepository(client);
  const workspaceId = await resolveWorkspaceId(client);
  if (!workspaceId) throw new PublicAppError("NOT_FOUND", "That order is not available to you.");

  const creatorOrders = await repo.listCreatorOrders(workspaceId);
  const order = creatorOrders.find((item) => item.id === input.orderId);
  if (!order) throw new PublicAppError("NOT_FOUND", "That order is not available to you.");
  if (order.status !== "paid") {
    throw new PublicAppError("CONFLICT", "Only a paid order can be refunded.");
  }
  const refundable = order.amountMinor - order.refundedMinor;
  if (input.amountMinor <= 0 || input.amountMinor > refundable) {
    throw new PublicAppError("VALIDATION", "Enter a refund amount within the order total.");
  }
  if (!order.providerReference) {
    throw new PublicAppError(
      "CONFLICT",
      "This order has no processor reference yet, so it cannot be refunded automatically.",
    );
  }
  assertProviderReady(order.provider);

  // The product's own refund policy decides whether this refund is allowed, the processor decides
  // whether the money moved, and the ledger records only what the processor confirmed.
  const outcome = await refundOrderPayment({
    orderId: order.id,
    amountMinor: input.amountMinor,
    reason: input.reason,
  });
  switch (outcome.code) {
    case "refunded":
    case "processing":
      break;
    case "refused":
      throw new PublicAppError("CONFLICT", outcome.detail);
    case "provider_rejected":
      throw new PublicAppError("UNAVAILABLE", "The processor rejected the refund.");
    case "ledger_pending":
      throw new PublicAppError(
        "UNAVAILABLE",
        "The processor accepted the refund but recording it needs the server service-role key.",
      );
    default:
      throw new PublicAppError("VALIDATION", "Enter a refund amount within the order total.");
  }

  return { orders: await repo.listCreatorOrders(order.workspaceId) };
}

// -------------------------------------------------------------------------------------------------
// Provider webhooks.
// -------------------------------------------------------------------------------------------------

export type WebhookOutcome = Readonly<{ status: number; body: string }>;

function providerNotReadyResponse(): WebhookOutcome {
  return { status: 503, body: "not-configured" };
}

async function processVerifiedEvent(
  provider: PaymentProviderId,
  event: NonNullable<ReturnType<typeof parsePaystackWebhook>>,
  payload: unknown,
): Promise<WebhookOutcome> {
  const service = createServiceRoleClient();
  if (!service) return providerNotReadyResponse();
  const repo = new CommerceServiceRepository(service);

  const order = await repo.orderByReference(event.reference);
  const recorded = await repo.recordPaymentEvent({
    provider,
    eventId: event.eventId,
    eventType: event.eventType,
    orderId: order?.id ?? null,
    reference: event.reference,
    amountMinor: event.amountMinor,
    payload: payload as Json,
  });
  if (!recorded.ok) return { status: 400, body: "invalid-event" };
  if (recorded.duplicate) return { status: 200, body: "duplicate" };
  if (!order) return { status: 200, body: "no-order" };
  if (order.status === "paid") return { status: 200, body: "already-paid" };

  // Re-verify with the processor rather than trusting the webhook body. This is the difference
  // between a real charge and a spoofed notification.
  try {
    const verified = await getPaymentProvider(provider).verify(event.reference);
    if (verified.status !== "paid") return { status: 200, body: "not-paid" };
    const outcome = await settleOrderPayment(order.id, {
      status: "paid",
      providerReference: verified.providerReference || event.providerReference,
      amountMinor: verified.amountMinor,
      currency: order.currency,
    });
    switch (outcome.code) {
      case "settled":
      case "already_settled":
        return { status: 200, body: "fulfilled" };
      case "amount_mismatch":
      case "currency_mismatch":
      case "reference_mismatch":
        return { status: 409, body: "mismatch" };
      case "order_not_pending":
        return { status: 200, body: "already-paid" };
      case "ledger_pending":
      case "fulfilment_failed":
        // The processor will retry a non-2xx answer, and the retry is safe: the ledger refuses a
        // duplicate journal and the order can only be paid once.
        return { status: 503, body: "retry-later" };
      default:
        return { status: 200, body: "not-paid" };
    }
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      return { status: error.retryable ? 503 : 400, body: "provider-error" };
    }
    if (error instanceof PublicAppError) return { status: 409, body: "rejected" };
    throw error;
  }
}

function readRawBodySize(rawBody: string): number {
  return new TextEncoder().encode(rawBody).byteLength;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Settle a creator payout from a processor transfer notification.
 *
 * The reference sent when initiating the payout is the payout id, so a transfer notification maps
 * straight back to the payout. Only a still-open payout is changed, so a replay or a late delivery for
 * an already-settled payout is a no-op.
 */
async function reconcileTransferEvent(
  provider: PaymentProviderId,
  transfer: NonNullable<ReturnType<typeof parsePaystackTransferEvent>>,
): Promise<WebhookOutcome> {
  const settled = await reconcilePayoutAttempt({
    payoutId: transfer.reference,
    reported: transfer.status,
    providerReference: transfer.providerReference,
  });
  switch (settled.code) {
    case "settled":
      return { status: 200, body: "payout-settled" };
    case "unknown_payout":
      return { status: 200, body: "no-payout" };
    case "already_settled":
      return { status: 200, body: "already-settled" };
    default:
      // A notification we cannot map is not retried forever: it is answered, and the reconciliation
      // report is what surfaces a payout the processor knows about and we do not.
      return { status: 200, body: `payout-${provider}-ignored` };
  }
}

/** A chargeback the processor announced: record it and hold the disputed money. */
async function processDisputeEvent(
  provider: PaymentProviderId,
  dispute: NonNullable<ReturnType<typeof parseDisputeEvent>>,
): Promise<WebhookOutcome> {
  const service = createServiceRoleClient();
  if (!service) return providerNotReadyResponse();
  const repo = new CommerceServiceRepository(service);

  // The disputed charge is found through its reference, so the hold lands on the right order.
  const order = dispute.providerReference
    ? await repo.orderByReference(dispute.providerReference)
    : null;

  const currency = normalizeCurrency(dispute.currency);
  if (!currency) return { status: 202, body: "unsupported-currency" };

  const outcome = await recordDispute({
    orderId: order?.id ?? null,
    provider,
    providerDisputeId: dispute.providerDisputeId,
    providerReference: dispute.providerReference,
    amountMinor: dispute.amountMinor,
    currency,
    reason: dispute.reason,
    dueAt: dispute.dueAt,
    maxResponses: dispute.maxResponses,
    selfService: dispute.selfService,
  });
  if (!outcome.ok) {
    // Ask the processor to retry: the dispute is real and must not be dropped.
    return { status: 503, body: "dispute-retry-later" };
  }
  // A contested payment pauses payouts on the workspace until it is decided.
  if (order) {
    await createPayoutRestriction({
      workspaceId: order.workspaceId,
      reason: "open_dispute",
      detail: "A payment on this account is being contested by the buyer's bank.",
      expiresAt: dispute.dueAt,
    }).catch(() => undefined);
  }
  return { status: 200, body: outcome.code };
}

export async function handlePaystackWebhook(input: {
  rawBody: string;
  signature: string | null;
}): Promise<WebhookOutcome> {
  if (readRawBodySize(input.rawBody) > MAX_WEBHOOK_BYTES) {
    return { status: 413, body: "too-large" };
  }
  let secret: string;
  try {
    secret = paystackWebhookSecret();
  } catch {
    return providerNotReadyResponse();
  }
  const valid = await verifyPaystackSignature(input.rawBody, input.signature, secret);
  if (!valid) return { status: 401, body: "invalid-signature" };

  const dispute = parseDisputeEvent("paystack", input.rawBody);
  if (dispute) return processDisputeEvent("paystack", dispute);

  const transfer = parsePaystackTransferEvent(input.rawBody);
  if (transfer) return reconcileTransferEvent("paystack", transfer);

  const event = parsePaystackWebhook(input.rawBody);
  if (!event) return { status: 400, body: "invalid-payload" };
  if (event.status !== "paid") {
    return { status: 200, body: "ignored" };
  }
  return processVerifiedEvent("paystack", event, JSON.parse(input.rawBody));
}

export async function handleFlutterwaveWebhook(input: {
  rawBody: string;
  hash: string | null;
}): Promise<WebhookOutcome> {
  if (readRawBodySize(input.rawBody) > MAX_WEBHOOK_BYTES) {
    return { status: 413, body: "too-large" };
  }
  let configuredHash: string;
  try {
    configuredHash = flutterwaveWebhookHash();
  } catch {
    return providerNotReadyResponse();
  }
  if (!verifyFlutterwaveHash(input.hash, configuredHash)) {
    return { status: 401, body: "invalid-hash" };
  }

  const dispute = parseDisputeEvent("flutterwave", input.rawBody);
  if (dispute) return processDisputeEvent("flutterwave", dispute);

  const transfer = parseFlutterwaveTransferEvent(input.rawBody);
  if (transfer) return reconcileTransferEvent("flutterwave", transfer);

  const event = parseFlutterwaveWebhook(input.rawBody);
  if (!event) return { status: 400, body: "invalid-payload" };
  if (event.status !== "paid") return { status: 200, body: "ignored" };
  return processVerifiedEvent("flutterwave", event, JSON.parse(input.rawBody));
}
