import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import { createLocalId } from "@/lib/utils";
import { useIsomorphicLayoutEffect } from "@/features/shared/use-isomorphic-layout-effect";
import type {
  AbandonedCheckout,
  Affiliate,
  Automation,
  CheckoutInput,
  CheckoutResult,
  CommerceSettings,
  CommerceState,
  Coupon,
  CouponDiscount,
  LandingPage,
  MembershipInterval,
  MembershipPlan,
  Order,
  OrderLine,
  PayoutAccount,
  Product,
  ProductKind,
  Refund,
  Subscription,
  Webhook,
  WebhookEvent,
  Withdrawal,
} from "./contracts";
import {
  checkWithdrawal,
  checkoutInputError,
  findAffiliate,
  findCoupon,
  ledgerBalance,
  netReversalForRefund,
  orderLedgerEntries,
  orderReference,
  quoteOrder,
  refundStateAfter,
  slugify,
} from "./domain";

const STORAGE_KEY = "the-scenes-commerce-v1";
const SCHEMA_VERSION = 1;

const defaultSettings: CommerceSettings = {
  storeName: "Your studio",
  currency: "GHS",
  supportEmail: "",
  fromEmail: "",
  whatsappNumber: "",
  customDomain: "",
  domainStatus: "unconfigured",
};

const defaultAutomations: Automation[] = [
  {
    id: "auto-abandoned",
    kind: "abandoned-checkout",
    name: "Abandoned checkout recovery",
    channel: "email",
    delayMinutes: 60,
    enabled: false,
    sent: 0,
    recovered: 0,
    recoveredRevenueMinor: 0,
  },
  {
    id: "auto-welcome",
    kind: "welcome",
    name: "Welcome new members",
    channel: "email",
    delayMinutes: 0,
    enabled: true,
    sent: 0,
    recovered: 0,
    recoveredRevenueMinor: 0,
  },
  {
    id: "auto-receipt",
    kind: "receipt",
    name: "Send purchase receipts",
    channel: "email",
    delayMinutes: 0,
    enabled: true,
    sent: 0,
    recovered: 0,
    recoveredRevenueMinor: 0,
  },
  {
    id: "auto-winback",
    kind: "win-back",
    name: "Win back cancelled members",
    channel: "whatsapp",
    delayMinutes: 2880,
    enabled: false,
    sent: 0,
    recovered: 0,
    recoveredRevenueMinor: 0,
  },
];

export function createEmptyCommerceState(): CommerceState {
  return {
    products: [],
    plans: [],
    subscriptions: [],
    coupons: [],
    affiliates: [],
    orders: [],
    refunds: [],
    ledger: [],
    withdrawals: [],
    payoutAccount: null,
    customers: [],
    abandonedCheckouts: [],
    landingPages: [],
    automations: defaultAutomations.map((automation) => ({ ...automation })),
    webhooks: [],
    settings: { ...defaultSettings },
  };
}

/* ---------------------------------------------------------------------------- reducer */

type Action =
  | { type: "hydrate"; state: CommerceState }
  | { type: "reset" }
  | { type: "product.create"; product: Product }
  | { type: "product.update"; id: string; patch: Partial<Product> }
  | { type: "product.status"; id: string; status: Product["status"] }
  | { type: "plan.create"; plan: MembershipPlan }
  | { type: "plan.update"; id: string; patch: Partial<MembershipPlan> }
  | { type: "coupon.create"; coupon: Coupon }
  | { type: "coupon.status"; id: string; status: Coupon["status"] }
  | { type: "affiliate.create"; affiliate: Affiliate }
  | { type: "affiliate.status"; id: string; status: Affiliate["status"] }
  | { type: "checkout"; order: Order; subscription?: Subscription }
  | { type: "refund"; refund: Refund; order: Order; netReversalMinor: number }
  | { type: "subscription.cancel"; id: string }
  | { type: "payout.account"; account: PayoutAccount }
  | { type: "withdrawal.create"; withdrawal: Withdrawal }
  | { type: "withdrawal.status"; id: string; status: Withdrawal["status"]; at: string }
  | { type: "customer.note"; email: string; tags: string[]; note: string }
  | { type: "landing.create"; page: LandingPage }
  | { type: "landing.toggle"; id: string }
  | { type: "landing.visit"; id: string }
  | { type: "landing.conversion"; id: string }
  | { type: "landing.delete"; id: string }
  | { type: "automation.toggle"; id: string }
  | { type: "automation.sent"; id: string }
  | { type: "abandoned.record"; entry: AbandonedCheckout }
  | { type: "webhook.create"; webhook: Webhook }
  | { type: "webhook.toggle"; id: string }
  | { type: "webhook.test"; id: string }
  | { type: "settings"; patch: Partial<CommerceSettings> };

function reducer(state: CommerceState, action: Action): CommerceState {
  switch (action.type) {
    case "hydrate":
      return action.state;
    case "reset":
      return createEmptyCommerceState();
    case "product.create":
      return { ...state, products: [action.product, ...state.products] };
    case "product.update":
      return {
        ...state,
        products: state.products.map((product) =>
          product.id === action.id ? { ...product, ...action.patch } : product,
        ),
      };
    case "product.status":
      return {
        ...state,
        products: state.products.map((product) =>
          product.id === action.id ? { ...product, status: action.status } : product,
        ),
      };
    case "plan.create":
      return { ...state, plans: [action.plan, ...state.plans] };
    case "plan.update":
      return {
        ...state,
        plans: state.plans.map((plan) =>
          plan.id === action.id ? { ...plan, ...action.patch } : plan,
        ),
      };
    case "coupon.create":
      return { ...state, coupons: [action.coupon, ...state.coupons] };
    case "coupon.status":
      return {
        ...state,
        coupons: state.coupons.map((coupon) =>
          coupon.id === action.id ? { ...coupon, status: action.status } : coupon,
        ),
      };
    case "affiliate.create":
      return { ...state, affiliates: [action.affiliate, ...state.affiliates] };
    case "affiliate.status":
      return {
        ...state,
        affiliates: state.affiliates.map((affiliate) =>
          affiliate.id === action.id ? { ...affiliate, status: action.status } : affiliate,
        ),
      };
    case "checkout": {
      const order = action.order;
      return {
        ...state,
        orders: [order, ...state.orders],
        subscriptions: action.subscription
          ? [action.subscription, ...state.subscriptions]
          : state.subscriptions,
        products: state.products.map((product) => {
          const line = order.lines.find((item) => item.productId === product.id);
          return line ? { ...product, sales: product.sales + line.quantity } : product;
        }),
        coupons: order.couponCode
          ? state.coupons.map((coupon) =>
              coupon.code === order.couponCode
                ? { ...coupon, redemptions: coupon.redemptions + 1 }
                : coupon,
            )
          : state.coupons,
        affiliates: order.affiliateCode
          ? state.affiliates.map((affiliate) =>
              affiliate.code === order.affiliateCode
                ? { ...affiliate, conversions: affiliate.conversions + 1 }
                : affiliate,
            )
          : state.affiliates,
        ledger: [...orderLedgerEntries(order), ...state.ledger],
        abandonedCheckouts: state.abandonedCheckouts.map((entry) =>
          !entry.recovered &&
          entry.customerEmail.toLowerCase() === order.customerEmail.toLowerCase() &&
          (entry.productId ? entry.productId === order.lines[0]?.productId : true)
            ? { ...entry, recovered: true }
            : entry,
        ),
        automations: state.automations.map((automation) => {
          if (automation.kind !== "abandoned-checkout") return automation;
          const recovered = state.abandonedCheckouts.some(
            (entry) =>
              !entry.recovered &&
              entry.customerEmail.toLowerCase() === order.customerEmail.toLowerCase() &&
              (entry.productId ? entry.productId === order.lines[0]?.productId : true),
          );
          return recovered
            ? {
                ...automation,
                recovered: automation.recovered + 1,
                recoveredRevenueMinor: automation.recoveredRevenueMinor + order.totalMinor,
              }
            : automation;
        }),
      };
    }
    case "refund":
      return {
        ...state,
        orders: state.orders.map((order) => (order.id === action.order.id ? action.order : order)),
        refunds: [action.refund, ...state.refunds],
        ledger: [
          {
            id: `led-${action.refund.id}`,
            at: action.refund.createdAt,
            type: "refund",
            amountMinor: -action.netReversalMinor,
            description: `Refund ${action.order.reference}`,
            orderId: action.order.id,
          },
          ...state.ledger,
        ],
      };
    case "subscription.cancel":
      return {
        ...state,
        subscriptions: state.subscriptions.map((subscription) =>
          subscription.id === action.id
            ? { ...subscription, status: "cancelled", cancelledAt: new Date().toISOString() }
            : subscription,
        ),
      };
    case "payout.account":
      return { ...state, payoutAccount: action.account };
    case "withdrawal.create":
      return {
        ...state,
        withdrawals: [action.withdrawal, ...state.withdrawals],
        ledger: [
          {
            id: `led-${action.withdrawal.id}`,
            at: action.withdrawal.requestedAt,
            type: "payout",
            amountMinor: -action.withdrawal.amountMinor,
            description: `Withdrawal ${action.withdrawal.reference}`,
            withdrawalId: action.withdrawal.id,
          },
          ...state.ledger,
        ],
      };
    case "withdrawal.status": {
      const withdrawal = state.withdrawals.find((item) => item.id === action.id);
      if (!withdrawal) return state;
      const rejecting = action.status === "rejected" && withdrawal.status !== "rejected";
      return {
        ...state,
        withdrawals: state.withdrawals.map((item) =>
          item.id === action.id
            ? {
                ...item,
                status: action.status,
                ...(action.status === "paid" ? { paidAt: action.at } : {}),
              }
            : item,
        ),
        ledger: rejecting
          ? [
              {
                id: `led-${withdrawal.id}-return`,
                at: action.at,
                type: "adjustment",
                amountMinor: withdrawal.amountMinor,
                description: `Withdrawal returned ${withdrawal.reference}`,
                withdrawalId: withdrawal.id,
              },
              ...state.ledger,
            ]
          : state.ledger,
      };
    }
    case "customer.note": {
      const exists = state.customers.some((customer) => customer.email === action.email);
      return {
        ...state,
        customers: exists
          ? state.customers.map((customer) =>
              customer.email === action.email
                ? { ...customer, tags: action.tags, note: action.note }
                : customer,
            )
          : [...state.customers, { email: action.email, tags: action.tags, note: action.note }],
      };
    }
    case "landing.create":
      return { ...state, landingPages: [action.page, ...state.landingPages] };
    case "landing.toggle":
      return {
        ...state,
        landingPages: state.landingPages.map((page) =>
          page.id === action.id ? { ...page, published: !page.published } : page,
        ),
      };
    case "landing.visit":
      return {
        ...state,
        landingPages: state.landingPages.map((page) =>
          page.id === action.id ? { ...page, visits: page.visits + 1 } : page,
        ),
      };
    case "landing.conversion":
      return {
        ...state,
        landingPages: state.landingPages.map((page) =>
          page.id === action.id ? { ...page, conversions: page.conversions + 1 } : page,
        ),
      };
    case "landing.delete":
      return {
        ...state,
        landingPages: state.landingPages.filter((page) => page.id !== action.id),
      };
    case "automation.toggle":
      return {
        ...state,
        automations: state.automations.map((automation) =>
          automation.id === action.id
            ? { ...automation, enabled: !automation.enabled }
            : automation,
        ),
      };
    case "automation.sent": {
      const pending = state.abandonedCheckouts.filter((entry) => !entry.recovered);
      const recoveredRevenueMinor = pending.reduce((sum, entry) => sum + entry.amountMinor, 0);
      return {
        ...state,
        // A queued recovery closes the pending checkouts in the sandbox queue.
        abandonedCheckouts: state.abandonedCheckouts.map((entry) =>
          entry.recovered ? entry : { ...entry, recovered: true },
        ),
        automations: state.automations.map((automation) =>
          automation.id === action.id
            ? {
                ...automation,
                sent: automation.sent + pending.length,
                recovered: automation.recovered + pending.length,
                recoveredRevenueMinor: automation.recoveredRevenueMinor + recoveredRevenueMinor,
              }
            : automation,
        ),
      };
    }
    case "abandoned.record":
      return { ...state, abandonedCheckouts: [action.entry, ...state.abandonedCheckouts] };
    case "webhook.create":
      return { ...state, webhooks: [action.webhook, ...state.webhooks] };
    case "webhook.toggle":
      return {
        ...state,
        webhooks: state.webhooks.map((webhook) =>
          webhook.id === action.id ? { ...webhook, active: !webhook.active } : webhook,
        ),
      };
    case "webhook.test":
      return {
        ...state,
        webhooks: state.webhooks.map((webhook) =>
          webhook.id === action.id
            ? { ...webhook, deliveries: webhook.deliveries + 1, lastStatus: "delivered" }
            : webhook,
        ),
      };
    case "settings":
      return { ...state, settings: { ...state.settings, ...action.patch } };
    default:
      return state;
  }
}

/* ------------------------------------------------------------------------- persistence */

type StoredEnvelope = { version: number; state: CommerceState };

function loadState(): CommerceState {
  if (typeof window === "undefined") return createEmptyCommerceState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyCommerceState();
    const parsed = JSON.parse(raw) as StoredEnvelope;
    if (parsed.version !== SCHEMA_VERSION || !parsed.state) return createEmptyCommerceState();
    return { ...createEmptyCommerceState(), ...parsed.state };
  } catch {
    return createEmptyCommerceState();
  }
}

/* --------------------------------------------------------------------------- provider */

type ProductDraft = {
  title: string;
  kind: ProductKind;
  description: string;
  priceMinor: number;
  compareAtMinor?: number;
  deliveryUrl?: string;
  includes: string[];
};

type PlanDraft = {
  name: string;
  description: string;
  priceMinor: number;
  interval: MembershipInterval;
  perks: string[];
};

type CouponDraft = {
  code: string;
  label: string;
  discount: CouponDiscount;
  productIds: string[];
  minSubtotalMinor: number;
  maxRedemptions: number;
};

type AffiliateDraft = {
  name: string;
  email: string;
  code: string;
  commissionPercent: number;
};

type LandingDraft = {
  title: string;
  headline: string;
  subheadline: string;
  productIds: string[];
};

type CommerceContextValue = {
  state: CommerceState;
  balanceMinor: number;
  createProduct: (draft: ProductDraft) => Product;
  updateProduct: (id: string, patch: Partial<Product>) => void;
  setProductStatus: (id: string, status: Product["status"]) => void;
  createPlan: (draft: PlanDraft) => MembershipPlan;
  togglePlan: (id: string) => void;
  createCoupon: (draft: CouponDraft) => Coupon | null;
  toggleCoupon: (id: string) => void;
  createAffiliate: (draft: AffiliateDraft) => Affiliate | null;
  toggleAffiliate: (id: string) => void;
  checkout: (input: CheckoutInput) => CheckoutResult;
  refundOrder: (orderId: string, amountMinor: number, reason: string) => string | null;
  cancelSubscription: (id: string) => void;
  savePayoutAccount: (account: PayoutAccount) => void;
  requestWithdrawal: (amountMinor: number) => string | null;
  advanceWithdrawal: (id: string) => void;
  rejectWithdrawal: (id: string) => void;
  saveCustomerNote: (email: string, tags: string[], note: string) => void;
  createLandingPage: (draft: LandingDraft) => LandingPage;
  toggleLandingPage: (id: string) => void;
  recordLandingVisit: (id: string) => void;
  recordLandingConversion: (id: string) => void;
  deleteLandingPage: (id: string) => void;
  toggleAutomation: (id: string) => void;
  sendRecovery: (id: string) => void;
  recordAbandonment: (input: {
    customerName: string;
    customerEmail: string;
    itemTitle: string;
    amountMinor: number;
    productId?: string;
    planId?: string;
  }) => void;
  createWebhook: (url: string, events: WebhookEvent[]) => Webhook;
  toggleWebhook: (id: string) => void;
  testWebhook: (id: string) => void;
  updateSettings: (patch: Partial<CommerceSettings>) => void;
  loadSandboxData: () => void;
  resetAll: () => void;
};

const CommerceContext = createContext<CommerceContextValue | null>(null);

export function CommerceProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, createEmptyCommerceState);
  const hydratedRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    dispatch({ type: "hydrate", state: loadState() });
    hydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: SCHEMA_VERSION, state } satisfies StoredEnvelope),
      );
    } catch {
      // A full or blocked storage quota must not break the workspace; the session keeps its
      // in-memory ledger and simply will not survive a reload.
    }
  }, [state]);

  const balanceMinor = useMemo(() => ledgerBalance(state.ledger), [state.ledger]);

  const createProduct = useCallback((draft: ProductDraft) => {
    const product: Product = {
      id: createLocalId("prod"),
      title: draft.title.trim(),
      slug: slugify(draft.title) || createLocalId("item"),
      kind: draft.kind,
      description: draft.description.trim(),
      priceMinor: Math.max(0, Math.round(draft.priceMinor)),
      ...(draft.compareAtMinor ? { compareAtMinor: draft.compareAtMinor } : {}),
      currency: "GHS",
      status: "draft",
      ...(draft.deliveryUrl ? { deliveryUrl: draft.deliveryUrl.trim() } : {}),
      includes: draft.includes.filter(Boolean),
      sales: 0,
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: "product.create", product });
    return product;
  }, []);

  const createPlan = useCallback((draft: PlanDraft) => {
    const plan: MembershipPlan = {
      id: createLocalId("plan"),
      name: draft.name.trim(),
      description: draft.description.trim(),
      priceMinor: Math.max(0, Math.round(draft.priceMinor)),
      interval: draft.interval,
      perks: draft.perks.filter(Boolean),
      status: "active",
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: "plan.create", plan });
    return plan;
  }, []);

  const createCoupon = useCallback((draft: CouponDraft) => {
    const code = draft.code.trim().toUpperCase();
    if (!code) return null;
    const coupon: Coupon = {
      id: createLocalId("coupon"),
      code,
      label: draft.label.trim() || code,
      discount: draft.discount,
      productIds: draft.productIds,
      minSubtotalMinor: Math.max(0, Math.round(draft.minSubtotalMinor)),
      maxRedemptions: Math.max(1, Math.round(draft.maxRedemptions)),
      redemptions: 0,
      status: "active",
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: "coupon.create", coupon });
    return coupon;
  }, []);

  const createAffiliate = useCallback((draft: AffiliateDraft) => {
    const code = draft.code.trim().toUpperCase();
    if (!code) return null;
    const affiliate: Affiliate = {
      id: createLocalId("affiliate"),
      name: draft.name.trim(),
      email: draft.email.trim(),
      code,
      commissionPercent: Math.max(0, Math.min(90, Math.round(draft.commissionPercent))),
      clicks: 0,
      conversions: 0,
      status: "active",
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: "affiliate.create", affiliate });
    return affiliate;
  }, []);

  const checkout = useCallback(
    (input: CheckoutInput): CheckoutResult => {
      const inputError = checkoutInputError(input);
      if (inputError) return { ok: false, error: inputError };

      const product = input.productId
        ? state.products.find((item) => item.id === input.productId)
        : undefined;
      const plan = input.planId ? state.plans.find((item) => item.id === input.planId) : undefined;
      if (!product && !plan) return { ok: false, error: "That item is no longer available." };

      const coupon = input.couponCode ? findCoupon(state.coupons, input.couponCode) : undefined;
      if (input.couponCode && !coupon)
        return { ok: false, error: "That coupon code does not exist." };
      const affiliate = input.affiliateCode
        ? findAffiliate(state.affiliates, input.affiliateCode)
        : undefined;
      if (input.affiliateCode && !affiliate)
        return { ok: false, error: "That affiliate code does not exist." };

      const quoted = quoteOrder({ product, plan, quantity: input.quantity, coupon, affiliate });
      if (!quoted.ok) return { ok: false, error: quoted.error };
      const quote = quoted.quote;

      const now = new Date();
      const sequence = state.orders.length + 1;
      const line: OrderLine = {
        productId: quote.productId,
        ...(quote.planId ? { planId: quote.planId } : {}),
        title: quote.title,
        kind: quote.kind,
        unitPriceMinor: quote.unitPriceMinor,
        quantity: quote.quantity,
      };
      const order: Order = {
        id: createLocalId("order"),
        reference: orderReference(sequence, now),
        createdAt: now.toISOString(),
        customerName: input.customerName.trim(),
        customerEmail: input.customerEmail.trim().toLowerCase(),
        lines: [line],
        subtotalMinor: quote.subtotalMinor,
        discountMinor: quote.discountMinor,
        ...(quote.couponCode ? { couponCode: quote.couponCode } : {}),
        ...(quote.affiliateCode ? { affiliateCode: quote.affiliateCode } : {}),
        affiliateCommissionMinor: quote.affiliateCommissionMinor,
        platformFeeMinor: quote.platformFeeMinor,
        netMinor: quote.netMinor,
        totalMinor: quote.totalMinor,
        currency: product?.currency ?? "GHS",
        status: "paid",
        refundedMinor: 0,
      };

      let subscription: Subscription | undefined;
      if (plan) {
        const periodEnd = new Date(now);
        if (plan.interval === "year") periodEnd.setUTCFullYear(periodEnd.getUTCFullYear() + 1);
        else periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1);
        subscription = {
          id: createLocalId("sub"),
          planId: plan.id,
          customerEmail: order.customerEmail,
          customerName: order.customerName,
          status: "active",
          startedAt: now.toISOString(),
          currentPeriodEnd: periodEnd.toISOString(),
        };
      }

      dispatch({ type: "checkout", order, ...(subscription ? { subscription } : {}) });
      return { ok: true, order, ...(subscription ? { subscriptionId: subscription.id } : {}) };
    },
    [state],
  );

  const refundOrder = useCallback(
    (orderId: string, amountMinor: number, reason: string) => {
      const order = state.orders.find((item) => item.id === orderId);
      if (!order) return "That order does not exist.";
      const refundable = order.totalMinor - order.refundedMinor;
      if (!Number.isFinite(amountMinor) || amountMinor <= 0)
        return "Enter a refund amount greater than zero.";
      if (amountMinor > refundable) return "That is more than the refundable balance.";
      const netReversalMinor = netReversalForRefund(order, amountMinor);
      const next = refundStateAfter(order, amountMinor);
      const refund: Refund = {
        id: createLocalId("refund"),
        orderId,
        amountMinor,
        netReversalMinor,
        reason: reason.trim() || "Creator-initiated refund",
        status: "approved",
        createdAt: new Date().toISOString(),
      };
      dispatch({
        type: "refund",
        refund,
        order: { ...order, ...next },
        netReversalMinor,
      });
      return null;
    },
    [state.orders],
  );

  const requestWithdrawal = useCallback(
    (amountMinor: number) => {
      const check = checkWithdrawal({
        amountMinor,
        availableMinor: ledgerBalance(state.ledger),
        account: state.payoutAccount,
      });
      if (!check.ok) return check.error;
      const account = state.payoutAccount!;
      const withdrawal: Withdrawal = {
        id: createLocalId("withdrawal"),
        amountMinor,
        method: account.method,
        destination: account.destination,
        status: "requested",
        requestedAt: new Date().toISOString(),
        reference: `WD-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(
          state.withdrawals.length + 1,
        ).padStart(3, "0")}`,
      };
      dispatch({ type: "withdrawal.create", withdrawal });
      return null;
    },
    [state.ledger, state.payoutAccount, state.withdrawals.length],
  );

  const advanceWithdrawal = useCallback(
    (id: string) => {
      const withdrawal = state.withdrawals.find((item) => item.id === id);
      if (!withdrawal) return;
      const at = new Date().toISOString();
      const next = withdrawal.status === "requested" ? "processing" : "paid";
      dispatch({ type: "withdrawal.status", id, status: next, at });
    },
    [state.withdrawals],
  );

  const rejectWithdrawal = useCallback((id: string) => {
    dispatch({
      type: "withdrawal.status",
      id,
      status: "rejected",
      at: new Date().toISOString(),
    });
  }, []);

  const createLandingPage = useCallback((draft: LandingDraft) => {
    const page: LandingPage = {
      id: createLocalId("landing"),
      slug: slugify(draft.title) || createLocalId("page"),
      title: draft.title.trim(),
      headline: draft.headline.trim(),
      subheadline: draft.subheadline.trim(),
      productIds: draft.productIds,
      published: false,
      visits: 0,
      conversions: 0,
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: "landing.create", page });
    return page;
  }, []);

  const createWebhook = useCallback((url: string, events: WebhookEvent[]) => {
    const webhook: Webhook = {
      id: createLocalId("webhook"),
      url: url.trim(),
      events,
      active: true,
      deliveries: 0,
      lastStatus: "never",
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: "webhook.create", webhook });
    return webhook;
  }, []);

  const sendRecovery = useCallback(
    (id: string) => {
      const automation = state.automations.find((item) => item.id === id);
      if (!automation || automation.kind !== "abandoned-checkout") return;
      const pending = state.abandonedCheckouts.filter((entry) => !entry.recovered).length;
      if (pending === 0) return;
      dispatch({ type: "automation.sent", id });
    },
    [state.abandonedCheckouts, state.automations],
  );

  const recordAbandonment = useCallback(
    (input: {
      customerName: string;
      customerEmail: string;
      itemTitle: string;
      amountMinor: number;
      productId?: string;
      planId?: string;
    }) => {
      const email = input.customerEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
      const duplicate = state.abandonedCheckouts.some(
        (entry) =>
          entry.customerEmail === email && !entry.recovered && entry.itemTitle === input.itemTitle,
      );
      if (duplicate) return;
      dispatch({
        type: "abandoned.record",
        entry: {
          id: createLocalId("abandoned"),
          customerName: input.customerName.trim() || "Guest",
          customerEmail: email,
          itemTitle: input.itemTitle,
          amountMinor: input.amountMinor,
          ...(input.productId ? { productId: input.productId } : {}),
          ...(input.planId ? { planId: input.planId } : {}),
          at: new Date().toISOString(),
          recovered: false,
        },
      });
    },
    [state.abandonedCheckouts],
  );

  const value = useMemo<CommerceContextValue>(
    () => ({
      state,
      balanceMinor,
      createProduct,
      updateProduct: (id, patch) => dispatch({ type: "product.update", id, patch }),
      setProductStatus: (id, status) => dispatch({ type: "product.status", id, status }),
      createPlan,
      togglePlan: (id) => {
        const plan = state.plans.find((item) => item.id === id);
        if (!plan) return;
        dispatch({
          type: "plan.update",
          id,
          patch: { status: plan.status === "active" ? "paused" : "active" },
        });
      },
      createCoupon,
      toggleCoupon: (id) => {
        const coupon = state.coupons.find((item) => item.id === id);
        if (!coupon) return;
        dispatch({
          type: "coupon.status",
          id,
          status: coupon.status === "active" ? "paused" : "active",
        });
      },
      createAffiliate,
      toggleAffiliate: (id) => {
        const affiliate = state.affiliates.find((item) => item.id === id);
        if (!affiliate) return;
        dispatch({
          type: "affiliate.status",
          id,
          status: affiliate.status === "active" ? "paused" : "active",
        });
      },
      checkout,
      refundOrder,
      cancelSubscription: (id) => dispatch({ type: "subscription.cancel", id }),
      savePayoutAccount: (account) => dispatch({ type: "payout.account", account }),
      requestWithdrawal,
      advanceWithdrawal,
      rejectWithdrawal,
      saveCustomerNote: (email, tags, note) =>
        dispatch({ type: "customer.note", email, tags, note }),
      createLandingPage,
      toggleLandingPage: (id) => dispatch({ type: "landing.toggle", id }),
      recordLandingVisit: (id) => dispatch({ type: "landing.visit", id }),
      recordLandingConversion: (id) => dispatch({ type: "landing.conversion", id }),
      deleteLandingPage: (id) => dispatch({ type: "landing.delete", id }),
      toggleAutomation: (id) => dispatch({ type: "automation.toggle", id }),
      sendRecovery,
      recordAbandonment,
      createWebhook,
      toggleWebhook: (id) => dispatch({ type: "webhook.toggle", id }),
      testWebhook: (id) => dispatch({ type: "webhook.test", id }),
      updateSettings: (patch) => dispatch({ type: "settings", patch }),
      loadSandboxData: () => dispatch({ type: "hydrate", state: buildSandboxState() }),
      resetAll: () => dispatch({ type: "reset" }),
    }),
    [
      advanceWithdrawal,
      balanceMinor,
      checkout,
      createAffiliate,
      createCoupon,
      createLandingPage,
      createPlan,
      createProduct,
      createWebhook,
      recordAbandonment,
      refundOrder,
      rejectWithdrawal,
      requestWithdrawal,
      sendRecovery,
      state,
    ],
  );

  return <CommerceContext.Provider value={value}>{children}</CommerceContext.Provider>;
}

export function useCommerce() {
  const context = useContext(CommerceContext);
  if (!context) throw new Error("useCommerce must be used inside <CommerceProvider>");
  return context;
}

/* ------------------------------------------------------------------------ sandbox seed */

/**
 * A deterministic sample business for the fixture preview.
 *
 * It exists so a reviewer can see the ledger, analytics and recovery flows without inventing an
 * account. Every surface that loads it labels it "sandbox sample", and it never runs automatically.
 */
export function buildSandboxState(now: Date = new Date()): CommerceState {
  const state = createEmptyCommerceState();
  const at = (daysAgo: number, hour = 10) => {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - daysAgo);
    date.setUTCHours(hour, 0, 0, 0);
    return date.toISOString();
  };

  const toolkit: Product = {
    id: "sample-product-toolkit",
    title: "Content Systems Toolkit",
    slug: "content-systems-toolkit",
    kind: "template",
    description:
      "A sample digital product used only in the sandbox preview: planning boards, a publishing checklist and a reusable brief.",
    priceMinor: 18_000,
    compareAtMinor: 24_000,
    currency: "GHS",
    status: "published",
    deliveryUrl: "https://example.com/sample-download",
    includes: ["Notion board", "Publishing checklist", "Brief template"],
    sales: 0,
    createdAt: at(40),
  };
  const cohort: Product = {
    id: "sample-product-cohort",
    title: "Launch Sprint",
    slug: "launch-sprint",
    kind: "course",
    description:
      "A sample four-week cohort used only in the sandbox preview to exercise course sales and refunds.",
    priceMinor: 45_000,
    currency: "GHS",
    status: "published",
    includes: ["4 live sessions", "Worksheets", "Peer review"],
    sales: 0,
    createdAt: at(38),
  };
  const voice: Product = {
    id: "sample-product-voice",
    title: "Brand Voice Templates",
    slug: "brand-voice-templates",
    kind: "download",
    description: "Sample copy prompts and a tone-of-voice worksheet for the sandbox preview.",
    priceMinor: 9_500,
    currency: "GHS",
    status: "published",
    includes: ["Prompt library", "Tone worksheet"],
    sales: 0,
    createdAt: at(30),
  };
  const lesson: Product = {
    id: "sample-product-lesson",
    title: "Single lesson: Repurpose one post",
    slug: "single-lesson-repurpose-one-post",
    kind: "lesson",
    description:
      "A sample standalone lesson sold on its own in the sandbox preview, so individual lesson sales can be exercised.",
    priceMinor: 3_500,
    currency: "GHS",
    status: "published",
    includes: ["18-minute video lesson", "Repurposing worksheet"],
    sales: 0,
    createdAt: at(22),
  };
  const freeCommunity: Product = {
    id: "sample-product-community-free",
    title: "Open Studio (free community)",
    slug: "open-studio-free-community",
    kind: "community",
    description:
      "A sample free community used only in the sandbox preview to show a zero-price listing.",
    priceMinor: 0,
    currency: "GHS",
    status: "published",
    includes: ["Member feed", "Weekly prompt"],
    sales: 0,
    createdAt: at(26),
  };
  const paidCommunity: Product = {
    id: "sample-product-community-paid",
    title: "Builders Circle",
    slug: "builders-circle",
    kind: "community",
    description:
      "A sample paid community used only in the sandbox preview to show a one-off community access sale.",
    priceMinor: 15_000,
    currency: "GHS",
    status: "published",
    includes: ["Private member space", "Monthly build log review"],
    sales: 0,
    createdAt: at(24),
  };
  const plan: MembershipPlan = {
    id: "sample-plan-studio",
    name: "Studio membership",
    description: "Monthly access to the sample community, office hours and the resource library.",
    priceMinor: 12_000,
    interval: "month",
    perks: ["Monthly office hours", "Resource library", "Member forum"],
    status: "active",
    createdAt: at(35),
  };
  const coupon: Coupon = {
    id: "sample-coupon-launch",
    code: "LAUNCH20",
    label: "Launch 20% off",
    discount: { type: "percent", percent: 20 },
    productIds: [],
    minSubtotalMinor: 0,
    maxRedemptions: 100,
    redemptions: 0,
    status: "active",
    createdAt: at(20),
  };
  const affiliate: Affiliate = {
    id: "sample-affiliate-ama",
    name: "Ama (sample partner)",
    email: "ama@example.com",
    code: "AMA10",
    commissionPercent: 10,
    clicks: 48,
    conversions: 0,
    status: "active",
    createdAt: at(20),
  };

  type Sale = {
    product: Product;
    name: string;
    email: string;
    daysAgo: number;
    coupon?: Coupon;
    affiliate?: Affiliate;
    quantity?: number;
  };
  const sales: Sale[] = [
    {
      product: toolkit,
      name: "Sample buyer A",
      email: "buyer.a@example.com",
      daysAgo: 12,
      coupon,
    },
    { product: cohort, name: "Sample buyer B", email: "buyer.b@example.com", daysAgo: 9 },
    {
      product: voice,
      name: "Sample buyer C",
      email: "buyer.c@example.com",
      daysAgo: 7,
      affiliate,
    },
    { product: toolkit, name: "Sample buyer D", email: "buyer.d@example.com", daysAgo: 5 },
    { product: cohort, name: "Sample buyer E", email: "buyer.e@example.com", daysAgo: 2 },
    {
      product: lesson,
      name: "Sample buyer G",
      email: "buyer.g@example.com",
      daysAgo: 3,
    },
    {
      product: paidCommunity,
      name: "Sample buyer H",
      email: "buyer.h@example.com",
      daysAgo: 4,
    },
    {
      product: voice,
      name: "Sample buyer F",
      email: "buyer.f@example.com",
      daysAgo: 1,
      affiliate,
      quantity: 2,
    },
  ];

  let orders: Order[] = [];
  let ledger = [...state.ledger];
  sales.forEach((sale, index) => {
    const quoted = quoteOrder({
      product: sale.product,
      quantity: sale.quantity,
      coupon: sale.coupon,
      affiliate: sale.affiliate,
      now: new Date(at(sale.daysAgo)),
    });
    if (!quoted.ok) return;
    const quote = quoted.quote;
    const order: Order = {
      id: `sample-order-${index + 1}`,
      reference: orderReference(index + 1, new Date(at(sale.daysAgo))),
      createdAt: at(sale.daysAgo),
      customerName: sale.name,
      customerEmail: sale.email,
      lines: [
        {
          productId: sale.product.id,
          title: sale.product.title,
          kind: sale.product.kind,
          unitPriceMinor: sale.product.priceMinor,
          quantity: quote.quantity,
        },
      ],
      subtotalMinor: quote.subtotalMinor,
      discountMinor: quote.discountMinor,
      ...(quote.couponCode ? { couponCode: quote.couponCode } : {}),
      ...(quote.affiliateCode ? { affiliateCode: quote.affiliateCode } : {}),
      affiliateCommissionMinor: quote.affiliateCommissionMinor,
      platformFeeMinor: quote.platformFeeMinor,
      netMinor: quote.netMinor,
      totalMinor: quote.totalMinor,
      currency: "GHS",
      status: "paid",
      refundedMinor: 0,
    };
    orders = [order, ...orders];
    ledger = [...orderLedgerEntries(order), ...ledger];
  });

  const refundedOrder = orders[orders.length - 1];
  let refunds: Refund[] = [];
  if (refundedOrder) {
    const amountMinor = Math.round(refundedOrder.totalMinor / 2);
    const netReversalMinor = netReversalForRefund(refundedOrder, amountMinor);
    const next = refundStateAfter(refundedOrder, amountMinor);
    orders = orders.map((order) => (order.id === refundedOrder.id ? { ...order, ...next } : order));
    const refund: Refund = {
      id: "sample-refund-1",
      orderId: refundedOrder.id,
      amountMinor,
      netReversalMinor,
      reason: "Sample partial refund",
      status: "approved",
      createdAt: at(10),
    };
    refunds = [refund];
    ledger = [
      {
        id: `led-${refund.id}`,
        at: refund.createdAt,
        type: "refund",
        amountMinor: -netReversalMinor,
        description: `Refund ${refundedOrder.reference}`,
        orderId: refundedOrder.id,
      },
      ...ledger,
    ];
  }

  const subscriptions: Subscription[] = [
    {
      id: "sample-sub-1",
      planId: plan.id,
      customerEmail: "member.a@example.com",
      customerName: "Sample member A",
      status: "active",
      startedAt: at(20),
      currentPeriodEnd: at(-10),
    },
    {
      id: "sample-sub-2",
      planId: plan.id,
      customerEmail: "member.b@example.com",
      customerName: "Sample member B",
      status: "cancelled",
      startedAt: at(60),
      currentPeriodEnd: at(30),
      cancelledAt: at(35),
    },
  ];

  const landing: LandingPage = {
    id: "sample-landing-1",
    slug: "content-systems",
    title: "Content Systems",
    headline: "Publish consistently without burning out",
    subheadline: "The sample landing page used to demonstrate conversion tracking in the preview.",
    productIds: [toolkit.id],
    published: true,
    visits: 420,
    conversions: 38,
    createdAt: at(18),
  };

  return {
    ...state,
    products: [toolkit, cohort, voice, lesson, freeCommunity, paidCommunity],
    plans: [plan],
    subscriptions,
    coupons: [{ ...coupon, redemptions: 1 }],
    affiliates: [{ ...affiliate, conversions: 2 }],
    orders,
    refunds,
    ledger,
    landingPages: [landing],
    abandonedCheckouts: [
      {
        id: "sample-abandoned-1",
        customerName: "Sample visitor",
        customerEmail: "visitor@example.com",
        itemTitle: toolkit.title,
        amountMinor: toolkit.priceMinor,
        productId: toolkit.id,
        at: at(1, 16),
        recovered: false,
      },
    ],
  };
}
