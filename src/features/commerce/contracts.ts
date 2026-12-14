/**
 * Creator commerce contracts.
 *
 * All money is stored in integer minor units (for example pesewas or cents) so arithmetic stays
 * exact. Nothing in this module talks to a payment provider: it is the sandbox ledger the fixture
 * preview uses, and every surface that renders it says so.
 */

export type CurrencyCode = "GHS" | "USD" | "NGN" | "KES" | "ZAR";

export type ProductKind =
  "download" | "course" | "lesson" | "bundle" | "template" | "live" | "community";

export type ProductStatus = "draft" | "published" | "archived";

export type Product = {
  id: string;
  title: string;
  slug: string;
  kind: ProductKind;
  description: string;
  priceMinor: number;
  compareAtMinor?: number;
  currency: CurrencyCode;
  status: ProductStatus;
  deliveryUrl?: string;
  includes: string[];
  sales: number;
  createdAt: string;
};

export type MembershipInterval = "month" | "year";

export type MembershipPlan = {
  id: string;
  name: string;
  description: string;
  priceMinor: number;
  interval: MembershipInterval;
  perks: string[];
  status: "active" | "paused";
  createdAt: string;
};

export type SubscriptionStatus = "active" | "past_due" | "cancelled";

export type Subscription = {
  id: string;
  planId: string;
  customerEmail: string;
  customerName: string;
  status: SubscriptionStatus;
  startedAt: string;
  currentPeriodEnd: string;
  cancelledAt?: string;
};

export type CouponDiscount =
  { type: "percent"; percent: number } | { type: "fixed"; amountMinor: number };

export type Coupon = {
  id: string;
  code: string;
  label: string;
  discount: CouponDiscount;
  productIds: string[];
  minSubtotalMinor: number;
  maxRedemptions: number;
  redemptions: number;
  status: "active" | "paused";
  createdAt: string;
};

export type Affiliate = {
  id: string;
  name: string;
  email: string;
  code: string;
  commissionPercent: number;
  clicks: number;
  conversions: number;
  status: "active" | "paused";
  createdAt: string;
};

export type OrderLine = {
  productId: string;
  planId?: string;
  title: string;
  kind: ProductKind | "membership";
  unitPriceMinor: number;
  quantity: number;
};

export type OrderStatus = "paid" | "refunded" | "partially_refunded";

export type Order = {
  id: string;
  reference: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  lines: OrderLine[];
  subtotalMinor: number;
  discountMinor: number;
  couponCode?: string;
  affiliateCode?: string;
  affiliateCommissionMinor: number;
  platformFeeMinor: number;
  netMinor: number;
  totalMinor: number;
  currency: CurrencyCode;
  status: OrderStatus;
  refundedMinor: number;
  abandonsCheckout?: boolean;
};

export type Refund = {
  id: string;
  orderId: string;
  amountMinor: number;
  netReversalMinor: number;
  reason: string;
  status: "approved" | "rejected";
  createdAt: string;
};

export type LedgerType = "sale" | "affiliate" | "refund" | "payout" | "adjustment";

export type LedgerEntry = {
  id: string;
  at: string;
  type: LedgerType;
  /** Signed minor units: credits are positive, debits negative. */
  amountMinor: number;
  description: string;
  orderId?: string;
  withdrawalId?: string;
};

export type WithdrawalStatus = "requested" | "processing" | "paid" | "rejected";

export type Withdrawal = {
  id: string;
  amountMinor: number;
  method: "bank" | "mobile-money" | "paypal";
  destination: string;
  status: WithdrawalStatus;
  requestedAt: string;
  paidAt?: string;
  reference: string;
};

export type PayoutAccount = {
  holder: string;
  method: "bank" | "mobile-money" | "paypal";
  destination: string;
};

export type CustomerNote = {
  email: string;
  tags: string[];
  note: string;
};

export type CustomerRecord = {
  email: string;
  name: string;
  orders: number;
  spentMinor: number;
  refundedMinor: number;
  lastOrderAt: string | null;
  firstOrderAt: string | null;
  subscription: SubscriptionStatus | null;
  tags: string[];
  note: string;
};

export type LandingPage = {
  id: string;
  slug: string;
  title: string;
  headline: string;
  subheadline: string;
  productIds: string[];
  published: boolean;
  visits: number;
  conversions: number;
  createdAt: string;
};

export type AutomationKind = "abandoned-checkout" | "welcome" | "receipt" | "win-back";

export type Automation = {
  id: string;
  kind: AutomationKind;
  name: string;
  channel: "email" | "whatsapp" | "in-app";
  delayMinutes: number;
  enabled: boolean;
  sent: number;
  recovered: number;
  recoveredRevenueMinor: number;
};

export type WebhookEvent =
  | "order.paid"
  | "order.refunded"
  | "subscription.created"
  | "subscription.cancelled"
  | "withdrawal.paid";

export type Webhook = {
  id: string;
  url: string;
  events: WebhookEvent[];
  active: boolean;
  deliveries: number;
  lastStatus: "never" | "delivered" | "failed";
  createdAt: string;
};

export type AbandonedCheckout = {
  id: string;
  customerName: string;
  customerEmail: string;
  itemTitle: string;
  amountMinor: number;
  productId?: string;
  planId?: string;
  at: string;
  recovered: boolean;
};

export type CommerceSettings = {
  storeName: string;
  currency: CurrencyCode;
  supportEmail: string;
  fromEmail: string;
  whatsappNumber: string;
  customDomain: string;
  domainStatus: "unconfigured" | "pending" | "verified";
};

export type CommerceState = {
  products: Product[];
  plans: MembershipPlan[];
  subscriptions: Subscription[];
  coupons: Coupon[];
  affiliates: Affiliate[];
  orders: Order[];
  refunds: Refund[];
  ledger: LedgerEntry[];
  withdrawals: Withdrawal[];
  payoutAccount: PayoutAccount | null;
  customers: CustomerNote[];
  abandonedCheckouts: AbandonedCheckout[];
  landingPages: LandingPage[];
  automations: Automation[];
  webhooks: Webhook[];
  settings: CommerceSettings;
};

export type CheckoutInput = {
  productId?: string;
  planId?: string;
  customerName: string;
  customerEmail: string;
  couponCode?: string;
  affiliateCode?: string;
  quantity?: number;
};

export type CheckoutResult =
  { ok: true; order: Order; subscriptionId?: string } | { ok: false; error: string };
