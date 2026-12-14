import type {
  Affiliate,
  CheckoutInput,
  CommerceState,
  Coupon,
  CurrencyCode,
  CustomerNote,
  CustomerRecord,
  LedgerEntry,
  MembershipPlan,
  Order,
  OrderLine,
  PayoutAccount,
  Product,
  Refund,
  Subscription,
} from "./contracts";

/** Platform commission, in basis points. 1000 bps = 10%. */
export const PLATFORM_FEE_BPS = 1000;
/** Smallest withdrawal the sandbox ledger accepts, in minor units (GH₵50). */
export const MINIMUM_WITHDRAWAL_MINOR = 5_000;

const CURRENCY_LOCALE: Record<CurrencyCode, string> = {
  GHS: "en-GH",
  USD: "en-US",
  NGN: "en-NG",
  KES: "en-KE",
  ZAR: "en-ZA",
};

export function formatMinor(amountMinor: number, currency: CurrencyCode = "GHS"): string {
  const sign = amountMinor < 0 ? "-" : "";
  const value = Math.abs(Math.round(amountMinor)) / 100;
  const formatted = new Intl.NumberFormat(CURRENCY_LOCALE[currency], {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `${sign}${formatted}`;
}

/**
 * Buyer-facing price label. A zero-price item is "Free" (a free community or download), so a
 * listing never shows a misleading "GH₵0".
 */
export function priceLabel(amountMinor: number, currency: CurrencyCode = "GHS"): string {
  return amountMinor <= 0 ? "Free" : formatMinor(amountMinor, currency);
}

/** Accept "1,250.50", "GH₵ 1 250", "1250" and return integer minor units. */
export function parseMoneyToMinor(input: string): number | null {
  const cleaned = input.replace(/[^0-9.,-]/g, "").replace(/,/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

export function percentOf(amountMinor: number, percent: number): number {
  return Math.round((amountMinor * percent) / 100);
}

export function bpsOf(amountMinor: number, bps: number): number {
  return Math.round((amountMinor * bps) / 10_000);
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export type CouponCheck =
  { ok: true; coupon: Coupon; discountMinor: number } | { ok: false; reason: string };

export function checkCoupon(
  coupon: Coupon | undefined,
  subtotalMinor: number,
  productIds: readonly string[],
  now: Date = new Date(),
): CouponCheck {
  if (!coupon) return { ok: false, reason: "That code does not exist." };
  if (coupon.status !== "active") return { ok: false, reason: "That code is paused." };
  if (coupon.redemptions >= coupon.maxRedemptions)
    return { ok: false, reason: "That code has reached its limit." };
  if (subtotalMinor < coupon.minSubtotalMinor)
    return { ok: false, reason: "The basket is below this code's minimum spend." };
  if (
    coupon.productIds.length > 0 &&
    !productIds.some((productId) => coupon.productIds.includes(productId))
  ) {
    return { ok: false, reason: "That code does not apply to these items." };
  }
  const created = new Date(coupon.createdAt);
  if (Number.isFinite(created.getTime()) && created.getTime() > now.getTime())
    return { ok: false, reason: "That code is not active yet." };

  const raw =
    coupon.discount.type === "percent"
      ? percentOf(subtotalMinor, Math.min(coupon.discount.percent, 100))
      : coupon.discount.amountMinor;
  const discountMinor = Math.max(0, Math.min(subtotalMinor, raw));
  return { ok: true, coupon, discountMinor };
}

export type OrderQuote = {
  productId: string;
  planId?: string;
  title: string;
  kind: Product["kind"] | "membership";
  quantity: number;
  unitPriceMinor: number;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  platformFeeMinor: number;
  affiliateCommissionMinor: number;
  netMinor: number;
  couponCode?: string;
  affiliateCode?: string;
};

export type QuoteResult = { ok: true; quote: OrderQuote } | { ok: false; error: string };

export function quoteOrder(params: {
  product?: Product;
  plan?: MembershipPlan;
  quantity?: number;
  coupon?: Coupon;
  affiliate?: Affiliate;
  now?: Date;
}): QuoteResult {
  const { product, plan, coupon, affiliate } = params;
  if (!product && !plan) return { ok: false, error: "Choose something to buy." };
  if (product && plan) return { ok: false, error: "Choose one item at a time." };

  const quantity = Math.max(1, Math.floor(params.quantity ?? 1));
  if (product && product.status !== "published")
    return { ok: false, error: "That product is not on sale." };
  if (plan && plan.status !== "active") return { ok: false, error: "That membership is not open." };

  const unitPriceMinor = product ? product.priceMinor : (plan?.priceMinor ?? 0);
  const subtotalMinor = unitPriceMinor * quantity;
  const productIds = product ? [product.id] : [];
  let discountMinor = 0;
  let couponCode: string | undefined;
  if (coupon) {
    const checked = checkCoupon(coupon, subtotalMinor, productIds, params.now);
    if (!checked.ok) return { ok: false, error: checked.reason };
    discountMinor = checked.discountMinor;
    couponCode = checked.coupon.code;
  }
  if (affiliate && affiliate.status !== "active")
    return { ok: false, error: "That affiliate code is paused." };

  const base = subtotalMinor - discountMinor;
  const platformFeeMinor = bpsOf(base, PLATFORM_FEE_BPS);
  const affiliateCommissionMinor = affiliate ? percentOf(base, affiliate.commissionPercent) : 0;
  const netMinor = base - platformFeeMinor - affiliateCommissionMinor;

  return {
    ok: true,
    quote: {
      productId: product?.id ?? "",
      ...(plan ? { planId: plan.id } : {}),
      title: product?.title ?? plan?.name ?? "Purchase",
      kind: product ? product.kind : "membership",
      quantity,
      unitPriceMinor,
      subtotalMinor,
      discountMinor,
      totalMinor: base,
      platformFeeMinor,
      affiliateCommissionMinor,
      netMinor,
      ...(couponCode ? { couponCode } : {}),
      ...(affiliate ? { affiliateCode: affiliate.code } : {}),
    },
  };
}

export function orderReference(sequence: number, now: Date = new Date()): string {
  const stamp = now.toISOString().slice(0, 10).replaceAll("-", "");
  return `TS-${stamp}-${String(sequence).padStart(4, "0")}`;
}

/** The creator's share of a refund, proportional to the original net. */
export function netReversalForRefund(order: Order, amountMinor: number): number {
  if (amountMinor <= 0) return 0;
  const capped = Math.min(amountMinor, order.totalMinor - order.refundedMinor);
  if (capped <= 0) return 0;
  return Math.round((order.netMinor * capped) / order.totalMinor);
}

export function refundStateAfter(
  order: Order,
  amountMinor: number,
): { status: Order["status"]; refundedMinor: number } {
  const refundedMinor = Math.min(order.totalMinor, order.refundedMinor + Math.max(0, amountMinor));
  return {
    status: refundedMinor >= order.totalMinor ? "refunded" : "partially_refunded",
    refundedMinor,
  };
}

export function ledgerBalance(entries: readonly LedgerEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.amountMinor, 0);
}

export function totalsByType(entries: readonly LedgerEntry[]) {
  const totals: Record<LedgerEntry["type"], number> = {
    sale: 0,
    affiliate: 0,
    refund: 0,
    payout: 0,
    adjustment: 0,
  };
  for (const entry of entries) totals[entry.type] += entry.amountMinor;
  return totals;
}

export type WithdrawalCheck = { ok: true } | { ok: false; error: string };

export function checkWithdrawal(params: {
  amountMinor: number;
  availableMinor: number;
  account: PayoutAccount | null;
}): WithdrawalCheck {
  const { amountMinor, availableMinor, account } = params;
  if (!account) return { ok: false, error: "Add a payout account before withdrawing." };
  if (!Number.isFinite(amountMinor) || amountMinor <= 0)
    return { ok: false, error: "Enter an amount greater than zero." };
  if (amountMinor < MINIMUM_WITHDRAWAL_MINOR)
    return { ok: false, error: "The minimum withdrawal is GH₵50." };
  if (amountMinor > availableMinor)
    return { ok: false, error: "That is more than your available balance." };
  return { ok: true };
}

export function mrrMinor(
  subscriptions: readonly Subscription[],
  plans: readonly MembershipPlan[],
): number {
  const byId = new Map(plans.map((plan) => [plan.id, plan]));
  return subscriptions
    .filter((subscription) => subscription.status === "active")
    .reduce((sum, subscription) => {
      const plan = byId.get(subscription.planId);
      if (!plan) return sum;
      return sum + (plan.interval === "year" ? Math.round(plan.priceMinor / 12) : plan.priceMinor);
    }, 0);
}

export function activeSubscriberCount(subscriptions: readonly Subscription[]): number {
  return subscriptions.filter((subscription) => subscription.status === "active").length;
}

export function buildCustomers(
  orders: readonly Order[],
  subscriptions: readonly Subscription[],
  notes: readonly CustomerNote[],
): CustomerRecord[] {
  const byEmail = new Map<string, CustomerRecord>();
  for (const order of orders) {
    const email = order.customerEmail.toLowerCase();
    const existing = byEmail.get(email);
    if (!existing) {
      byEmail.set(email, {
        email,
        name: order.customerName,
        orders: 1,
        spentMinor: order.totalMinor - order.refundedMinor,
        refundedMinor: order.refundedMinor,
        lastOrderAt: order.createdAt,
        firstOrderAt: order.createdAt,
        subscription: null,
        tags: [],
        note: "",
      });
      continue;
    }
    existing.orders += 1;
    existing.spentMinor += order.totalMinor - order.refundedMinor;
    existing.refundedMinor += order.refundedMinor;
    if (!existing.lastOrderAt || order.createdAt > existing.lastOrderAt)
      existing.lastOrderAt = order.createdAt;
    if (!existing.firstOrderAt || order.createdAt < existing.firstOrderAt)
      existing.firstOrderAt = order.createdAt;
  }
  for (const subscription of subscriptions) {
    const email = subscription.customerEmail.toLowerCase();
    const existing = byEmail.get(email);
    if (existing) {
      existing.subscription = subscription.status;
    } else {
      byEmail.set(email, {
        email,
        name: subscription.customerName,
        orders: 0,
        spentMinor: 0,
        refundedMinor: 0,
        lastOrderAt: null,
        firstOrderAt: subscription.startedAt,
        subscription: subscription.status,
        tags: [],
        note: "",
      });
    }
  }
  for (const note of notes) {
    const existing = byEmail.get(note.email.toLowerCase());
    if (!existing) continue;
    existing.note = note.note;
    existing.tags = [...note.tags];
  }
  return [...byEmail.values()].sort((a, b) =>
    (a.lastOrderAt ?? "") < (b.lastOrderAt ?? "") ? 1 : -1,
  );
}

export type SalesSummary = {
  grossMinor: number;
  refundedMinor: number;
  netMinor: number;
  orderCount: number;
  averageOrderMinor: number;
  refundRate: number;
};

/** The creator's net share reversed by every refund recorded against one order. */
function orderNetReversed(order: Order, refunds?: readonly Refund[]): number {
  if (refunds) {
    const recorded = refunds
      .filter((refund) => refund.orderId === order.id && refund.status === "approved")
      .reduce((sum, refund) => sum + refund.netReversalMinor, 0);
    if (recorded > 0) return recorded;
  }
  // Fallback for callers that only hold orders: reverse the same proportional share.
  if (order.refundedMinor <= 0 || order.totalMinor <= 0) return 0;
  const capped = Math.min(order.refundedMinor, order.totalMinor);
  return Math.round((order.netMinor * capped) / order.totalMinor);
}

export function summariseSales(
  orders: readonly Order[],
  refunds?: readonly Refund[],
): SalesSummary {
  const paid = orders.filter((order) => !order.abandonsCheckout);
  const grossMinor = paid.reduce((sum, order) => sum + order.totalMinor, 0);
  const refundedMinor = paid.reduce((sum, order) => sum + order.refundedMinor, 0);
  // The creator's net share also loses the net reversed by any refund on the order.
  const netMinor = paid.reduce(
    (sum, order) => sum + order.netMinor - orderNetReversed(order, refunds),
    0,
  );
  return {
    grossMinor,
    refundedMinor,
    netMinor,
    orderCount: paid.length,
    averageOrderMinor: paid.length ? Math.round(grossMinor / paid.length) : 0,
    refundRate: grossMinor ? refundedMinor / grossMinor : 0,
  };
}

/** Orders created within the last `days` days. Kept here so components stay free of clock reads. */
export function ordersInLastDays(
  orders: readonly Order[],
  days: number,
  now = Date.now(),
): Order[] {
  const cutoff = now - days * 86_400_000;
  return orders.filter((order) => new Date(order.createdAt).getTime() >= cutoff);
}

export function revenueSeries(
  orders: readonly Order[],
  days: number,
  now: Date = new Date(),
): Array<{ date: string; revenueMinor: number; orderCount: number }> {
  const buckets: Array<{ date: string; revenueMinor: number; orderCount: number }> = [];
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - (days - 1));
  for (let index = 0; index < days; index += 1) {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + index);
    buckets.push({ date: day.toISOString().slice(0, 10), revenueMinor: 0, orderCount: 0 });
  }
  const byDate = new Map(buckets.map((bucket) => [bucket.date, bucket]));
  for (const order of orders) {
    if (order.abandonsCheckout) continue;
    const bucket = byDate.get(order.createdAt.slice(0, 10));
    if (!bucket) continue;
    bucket.revenueMinor += order.totalMinor - order.refundedMinor;
    bucket.orderCount += 1;
  }
  return buckets;
}

export function topProducts(
  orders: readonly Order[],
  limit = 5,
): Array<{ productId: string; title: string; units: number; revenueMinor: number }> {
  const map = new Map<string, { title: string; units: number; revenueMinor: number }>();
  for (const order of orders) {
    if (order.abandonsCheckout || order.status === "refunded") continue;
    for (const line of order.lines) {
      if (!line.productId) continue;
      const existing = map.get(line.productId) ?? { title: line.title, units: 0, revenueMinor: 0 };
      existing.units += line.quantity;
      existing.revenueMinor += lineNetMinor(order, line);
      map.set(line.productId, existing);
    }
  }
  return [...map.entries()]
    .map(([productId, value]) => ({ productId, ...value }))
    .sort((a, b) => b.revenueMinor - a.revenueMinor)
    .slice(0, limit);
}

export function paidOrders(orders: readonly Order[]): Order[] {
  return orders.filter((order) => !order.abandonsCheckout);
}

export function refundedOrders(orders: readonly Order[]): Order[] {
  return orders.filter((order) => order.refundedMinor > 0);
}

export function findCoupon(coupons: readonly Coupon[], code: string): Coupon | undefined {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return undefined;
  return coupons.find((coupon) => coupon.code.toUpperCase() === normalized);
}

export function findAffiliate(
  affiliates: readonly Affiliate[],
  code: string,
): Affiliate | undefined {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return undefined;
  return affiliates.find((affiliate) => affiliate.code.toUpperCase() === normalized);
}

export function checkoutInputError(input: CheckoutInput): string | null {
  if (!input.customerName.trim()) return "Enter the customer's name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.customerEmail.trim()))
    return "Enter a valid email address.";
  if (!input.productId && !input.planId) return "Choose something to buy.";
  return null;
}

export function refundableMinor(order: Order): number {
  return Math.max(0, order.totalMinor - order.refundedMinor);
}

/** Ledger rows for a paid order: gross creator share, then the affiliate debit when one applies. */
export function orderLedgerEntries(order: Order): LedgerEntry[] {
  const entries: LedgerEntry[] = [
    {
      id: `led-${order.id}-sale`,
      at: order.createdAt,
      type: "sale",
      amountMinor: order.netMinor + order.affiliateCommissionMinor,
      description: `Sale ${order.reference}`,
      orderId: order.id,
    },
  ];
  if (order.affiliateCommissionMinor > 0) {
    entries.push({
      id: `led-${order.id}-affiliate`,
      at: order.createdAt,
      type: "affiliate",
      amountMinor: -order.affiliateCommissionMinor,
      description: `Affiliate commission ${order.affiliateCode ?? ""}`.trim(),
      orderId: order.id,
    });
  }
  return entries;
}

export function pendingWithdrawalsTotal(withdrawals: CommerceState["withdrawals"]): number {
  return withdrawals
    .filter((withdrawal) => withdrawal.status === "requested" || withdrawal.status === "processing")
    .reduce((sum, withdrawal) => sum + withdrawal.amountMinor, 0);
}

export function nextSequence(prefixes: readonly string[]): number {
  let max = 0;
  for (const value of prefixes) {
    const match = value.match(/(\d+)$/);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}

export function refundsForOrder(refunds: readonly Refund[], orderId: string): Refund[] {
  return refunds.filter((refund) => refund.orderId === orderId);
}

export type AnalyticsSnapshot = {
  summary: SalesSummary;
  mrrMinor: number;
  subscribers: number;
  customers: number;
  visitors: number;
  landingConversions: number;
  conversionRate: number;
  recoveredRevenueMinor: number;
};

export function analyticsSnapshot(
  state: Pick<
    CommerceState,
    "orders" | "subscriptions" | "plans" | "landingPages" | "automations" | "refunds"
  >,
  customers: readonly CustomerRecord[],
): AnalyticsSnapshot {
  const summary = summariseSales(state.orders, state.refunds);
  const visitors = state.landingPages.reduce((sum, page) => sum + page.visits, 0);
  const landingConversions = state.landingPages.reduce((sum, page) => sum + page.conversions, 0);
  return {
    summary,
    mrrMinor: mrrMinor(state.subscriptions, state.plans),
    subscribers: activeSubscriberCount(state.subscriptions),
    customers: customers.length,
    visitors,
    landingConversions,
    conversionRate: visitors ? landingConversions / visitors : 0,
    recoveredRevenueMinor: state.automations.reduce(
      (sum, automation) => sum + automation.recoveredRevenueMinor,
      0,
    ),
  };
}

export type LibraryItem = {
  product: Product;
  order: Order;
  purchasedAt: string;
  paidMinor: number;
  /** A fully refunded order keeps its history but no longer grants access. */
  revoked: boolean;
};

/**
 * What one line actually cost the buyer, after any order-level discount such as a coupon. A
 * single-line order simply uses its total (so a discount is reflected); a multi-line order splits
 * the total in proportion to each line's list subtotal.
 */
export function linePaidMinor(order: Order, line: OrderLine): number {
  const lineSubtotal = line.unitPriceMinor * line.quantity;
  const orderSubtotal = order.lines.reduce(
    (sum, item) => sum + item.unitPriceMinor * item.quantity,
    0,
  );
  if (orderSubtotal <= 0 || order.lines.length <= 1) return order.totalMinor;
  return Math.round((order.totalMinor * lineSubtotal) / orderSubtotal);
}

/**
 * What one line contributes after any order-level discount and any refund of that order. Refunds are
 * order-level, so they are split across lines in proportion to each line's list subtotal.
 */
export function lineNetMinor(order: Order, line: OrderLine): number {
  const paid = linePaidMinor(order, line);
  if (!order.refundedMinor) return paid;
  const lineSubtotal = line.unitPriceMinor * line.quantity;
  const orderSubtotal = order.lines.reduce(
    (sum, item) => sum + item.unitPriceMinor * item.quantity,
    0,
  );
  if (orderSubtotal <= 0 || order.lines.length <= 1) return paid - order.refundedMinor;
  return paid - Math.round((order.refundedMinor * lineSubtotal) / orderSubtotal);
}

/**
 * The sandbox library is derived from the order ledger rather than stored separately, so a purchase
 * and the access it grants can never disagree. Abandoned checkouts never grant access; a fully
 * refunded order is shown as revoked.
 */
export function libraryItems(
  products: readonly Product[],
  orders: readonly Order[],
): LibraryItem[] {
  const firstOrder = new Map<string, Order>();
  for (const order of orders) {
    if (order.abandonsCheckout) continue;
    for (const line of order.lines) {
      if (!line.productId) continue;
      if (firstOrder.has(line.productId)) continue;
      firstOrder.set(line.productId, order);
    }
  }
  return products
    .flatMap((product) => {
      const order = firstOrder.get(product.id);
      if (!order) return [];
      const line = order.lines.find((item) => item.productId === product.id);
      return [
        {
          product,
          order,
          purchasedAt: order.createdAt,
          paidMinor: line ? linePaidMinor(order, line) : order.totalMinor,
          revoked: order.status === "refunded",
        },
      ];
    })
    .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));
}

/** True when at least one non-refunded, non-abandoned order includes the product. */
export function hasProductAccess(orders: readonly Order[], productId: string): boolean {
  return orders.some(
    (order) =>
      !order.abandonsCheckout &&
      order.status !== "refunded" &&
      order.lines.some((line) => line.productId === productId),
  );
}
