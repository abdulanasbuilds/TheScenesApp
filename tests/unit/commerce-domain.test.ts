import { describe, expect, test } from "bun:test";
import {
  analyticsSnapshot,
  buildCustomers,
  checkCoupon,
  checkWithdrawal,
  checkoutInputError,
  formatMinor,
  hasProductAccess,
  ledgerBalance,
  libraryItems,
  mrrMinor,
  netReversalForRefund,
  orderLedgerEntries,
  parseMoneyToMinor,
  priceLabel,
  quoteOrder,
  refundStateAfter,
  refundableMinor,
  revenueSeries,
  summariseSales,
  totalsByType,
  topProducts,
} from "../../src/features/commerce/domain";
import type {
  Affiliate,
  Coupon,
  CustomerRecord,
  MembershipPlan,
  Order,
  Product,
  Subscription,
} from "../../src/features/commerce/contracts";

const product: Product = {
  id: "p1",
  title: "Toolkit",
  slug: "toolkit",
  kind: "template",
  description: "A toolkit",
  priceMinor: 10_000,
  currency: "GHS",
  status: "published",
  includes: [],
  sales: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const coupon: Coupon = {
  id: "c1",
  code: "SAVE20",
  label: "20%",
  discount: { type: "percent", percent: 20 },
  productIds: [],
  minSubtotalMinor: 0,
  maxRedemptions: 10,
  redemptions: 0,
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const affiliate: Affiliate = {
  id: "a1",
  name: "Partner",
  email: "p@example.com",
  code: "PART10",
  commissionPercent: 10,
  clicks: 0,
  conversions: 0,
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const plan: MembershipPlan = {
  id: "plan1",
  name: "Studio",
  description: "",
  priceMinor: 12_000,
  interval: "month",
  perks: [],
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
};

function paidOrder(partial: Partial<Order> = {}): Order {
  return {
    id: "o1",
    reference: "TS-1",
    createdAt: "2026-01-10T10:00:00.000Z",
    customerName: "Buyer",
    customerEmail: "buyer@example.com",
    lines: [
      {
        productId: product.id,
        title: product.title,
        kind: product.kind,
        unitPriceMinor: 10_000,
        quantity: 1,
      },
    ],
    subtotalMinor: 10_000,
    discountMinor: 0,
    affiliateCommissionMinor: 0,
    platformFeeMinor: 1_000,
    netMinor: 9_000,
    totalMinor: 10_000,
    currency: "GHS",
    status: "paid",
    refundedMinor: 0,
    ...partial,
  };
}

describe("commerce money helpers", () => {
  test("formats GHS minor units", () => {
    expect(formatMinor(18_000)).toContain("180");
    expect(formatMinor(0)).toContain("0");
    expect(formatMinor(-5_050)).toContain("50.50");
  });

  test("parses human money input to minor units", () => {
    expect(parseMoneyToMinor("1,250.50")).toBe(125_050);
    expect(parseMoneyToMinor("GH₵ 180")).toBe(18_000);
    expect(parseMoneyToMinor("0")).toBe(0);
    expect(parseMoneyToMinor("")).toBeNull();
    expect(parseMoneyToMinor("not money")).toBeNull();
  });
});

describe("coupon validation", () => {
  test("applies a percentage discount", () => {
    const result = checkCoupon(coupon, 10_000, [product.id]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.discountMinor).toBe(2_000);
  });

  test("caps a fixed discount at the subtotal", () => {
    const fixed: Coupon = { ...coupon, discount: { type: "fixed", amountMinor: 50_000 } };
    const result = checkCoupon(fixed, 10_000, [product.id]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.discountMinor).toBe(10_000);
  });

  test("rejects paused, exhausted, below-minimum and wrong-product codes", () => {
    expect(checkCoupon({ ...coupon, status: "paused" }, 10_000, [product.id]).ok).toBe(false);
    expect(checkCoupon({ ...coupon, redemptions: 10 }, 10_000, [product.id]).ok).toBe(false);
    expect(checkCoupon({ ...coupon, minSubtotalMinor: 20_000 }, 10_000, [product.id]).ok).toBe(
      false,
    );
    expect(checkCoupon({ ...coupon, productIds: ["other"] }, 10_000, [product.id]).ok).toBe(false);
  });
});

describe("order quoting", () => {
  test("applies the platform fee and quantity", () => {
    const result = quoteOrder({ product, quantity: 2 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quote.subtotalMinor).toBe(20_000);
    expect(result.quote.platformFeeMinor).toBe(2_000);
    expect(result.quote.netMinor).toBe(18_000);
    expect(result.quote.totalMinor).toBe(20_000);
  });

  test("stacks coupon and affiliate in the right order", () => {
    const result = quoteOrder({ product, coupon, affiliate });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quote.discountMinor).toBe(2_000);
    expect(result.quote.totalMinor).toBe(8_000);
    expect(result.quote.platformFeeMinor).toBe(800);
    expect(result.quote.affiliateCommissionMinor).toBe(800);
    expect(result.quote.netMinor).toBe(6_400);
  });

  test("rejects unpublished products and paused plans", () => {
    expect(quoteOrder({ product: { ...product, status: "draft" } }).ok).toBe(false);
    expect(quoteOrder({ plan: { ...plan, status: "paused" } }).ok).toBe(false);
    expect(quoteOrder({}).ok).toBe(false);
  });

  test("validates checkout input", () => {
    expect(
      checkoutInputError({ customerName: "", customerEmail: "a@b.co", productId: "p1" }),
    ).not.toBeNull();
    expect(
      checkoutInputError({ customerName: "A", customerEmail: "bad", productId: "p1" }),
    ).not.toBeNull();
    expect(
      checkoutInputError({ customerName: "A", customerEmail: "a@b.co", productId: "p1" }),
    ).toBeNull();
  });
});

describe("ledger", () => {
  test("sale plus affiliate entries net to the quoted creator share", () => {
    const result = quoteOrder({ product, affiliate });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const order = paidOrder({
      affiliateCommissionMinor: result.quote.affiliateCommissionMinor,
      netMinor: result.quote.netMinor,
      platformFeeMinor: result.quote.platformFeeMinor,
    });
    const entries = orderLedgerEntries(order);
    expect(entries).toHaveLength(2);
    expect(ledgerBalance(entries)).toBe(result.quote.netMinor);
    expect(totalsByType(entries).affiliate).toBeLessThan(0);
  });

  test("a payout debits the balance", () => {
    const entries = [
      ...orderLedgerEntries(paidOrder()),
      {
        id: "w1",
        at: "2026-01-11T00:00:00.000Z",
        type: "payout" as const,
        amountMinor: -4_000,
        description: "Withdrawal",
      },
    ];
    expect(ledgerBalance(entries)).toBe(5_000);
  });
});

describe("refunds", () => {
  test("reverses net proportionally and caps at the refundable balance", () => {
    const order = paidOrder();
    expect(netReversalForRefund(order, 5_000)).toBe(4_500);
    expect(refundStateAfter(order, 5_000)).toEqual({
      status: "partially_refunded",
      refundedMinor: 5_000,
    });
    expect(refundStateAfter(order, 10_000).status).toBe("refunded");
    expect(refundableMinor({ ...order, refundedMinor: 2_500 })).toBe(7_500);
  });
});

describe("withdrawals", () => {
  test("requires an account, a minimum amount and enough balance", () => {
    expect(checkWithdrawal({ amountMinor: 5_000, availableMinor: 10_000, account: null }).ok).toBe(
      false,
    );
    expect(
      checkWithdrawal({
        amountMinor: 1_000,
        availableMinor: 10_000,
        account: { holder: "A", method: "bank", destination: "1" },
      }).ok,
    ).toBe(false);
    expect(
      checkWithdrawal({
        amountMinor: 11_000,
        availableMinor: 10_000,
        account: { holder: "A", method: "bank", destination: "1" },
      }).ok,
    ).toBe(false);
    expect(
      checkWithdrawal({
        amountMinor: 10_000,
        availableMinor: 10_000,
        account: { holder: "A", method: "bank", destination: "1" },
      }).ok,
    ).toBe(true);
  });
});

describe("recurring revenue and customers", () => {
  const subscriptions: Subscription[] = [
    {
      id: "s1",
      planId: plan.id,
      customerEmail: "m1@example.com",
      customerName: "M1",
      status: "active",
      startedAt: "2026-01-01T00:00:00.000Z",
      currentPeriodEnd: "2026-02-01T00:00:00.000Z",
    },
    {
      id: "s2",
      planId: "yearly",
      customerEmail: "m2@example.com",
      customerName: "M2",
      status: "active",
      startedAt: "2026-01-01T00:00:00.000Z",
      currentPeriodEnd: "2027-01-01T00:00:00.000Z",
    },
    {
      id: "s3",
      planId: plan.id,
      customerEmail: "m3@example.com",
      customerName: "M3",
      status: "cancelled",
      startedAt: "2026-01-01T00:00:00.000Z",
      currentPeriodEnd: "2026-02-01T00:00:00.000Z",
    },
  ];
  const plans: MembershipPlan[] = [
    plan,
    { ...plan, id: "yearly", name: "Yearly", interval: "year", priceMinor: 120_000 },
  ];

  test("normalises yearly plans to a month and excludes cancelled members", () => {
    expect(mrrMinor(subscriptions, plans)).toBe(12_000 + 10_000);
  });

  test("derives customers from orders, refunds and subscriptions", () => {
    const orders = [
      paidOrder(),
      paidOrder({
        id: "o2",
        totalMinor: 20_000,
        netMinor: 18_000,
        refundedMinor: 5_000,
        customerEmail: "buyer@example.com",
      }),
    ];
    const customers = buildCustomers(orders, subscriptions, [
      { email: "buyer@example.com", tags: ["vip"], note: "Priority" },
    ]);
    const buyer = customers.find((customer) => customer.email === "buyer@example.com");
    expect(buyer?.orders).toBe(2);
    expect(buyer?.spentMinor).toBe(25_000);
    expect(buyer?.tags).toEqual(["vip"]);
    const member = customers.find((customer) => customer.email === "m1@example.com");
    expect(member?.subscription).toBe("active");
  });
});

describe("analytics", () => {
  test("excludes abandoned checkouts from sales totals", () => {
    const summary = summariseSales([
      paidOrder(),
      paidOrder({ id: "abandoned", abandonsCheckout: true, totalMinor: 99_000 }),
    ]);
    expect(summary.orderCount).toBe(1);
    expect(summary.grossMinor).toBe(10_000);
  });

  test("net revenue subtracts the creator share reversed by refunds", () => {
    const partly = paidOrder({ refundedMinor: 5_000 });
    expect(summariseSales([partly]).netMinor).toBe(4_500);

    const fully = paidOrder({ refundedMinor: 10_000 });
    expect(summariseSales([fully]).netMinor).toBe(0);

    // Gross and refunded stay separate so the refund rate is still meaningful.
    const summary = summariseSales([partly]);
    expect(summary.grossMinor).toBe(10_000);
    expect(summary.refundedMinor).toBe(5_000);
    expect(summary.netMinor).toBe(4_500);
  });

  test("recorded refund entries drive the exact net reversal", () => {
    const order = paidOrder({ refundedMinor: 5_000 });
    const approved = summariseSales(
      [order],
      [
        {
          id: "r1",
          orderId: order.id,
          amountMinor: 5_000,
          netReversalMinor: 4_000,
          reason: "Goodwill",
          status: "approved",
          createdAt: "2026-01-12T00:00:00.000Z",
        },
      ],
    );
    expect(approved.netMinor).toBe(5_000);

    const rejected = summariseSales(
      [order],
      [
        {
          id: "r2",
          orderId: order.id,
          amountMinor: 5_000,
          netReversalMinor: 4_000,
          reason: "Declined",
          status: "rejected",
          createdAt: "2026-01-12T00:00:00.000Z",
        },
      ],
    );
    expect(rejected.netMinor).toBe(4_500);
  });

  test("buckets revenue by UTC day", () => {
    const now = new Date("2026-01-12T12:00:00.000Z");
    const series = revenueSeries([paidOrder({ createdAt: "2026-01-10T10:00:00.000Z" })], 3, now);
    expect(series.map((point) => point.date)).toEqual(["2026-01-10", "2026-01-11", "2026-01-12"]);
    expect(series[0]?.revenueMinor).toBe(10_000);
    expect(series[1]?.revenueMinor).toBe(0);
  });

  test("aggregates top products across orders", () => {
    const top = topProducts([paidOrder(), paidOrder({ id: "o2" })]);
    expect(top[0]).toMatchObject({ productId: product.id, units: 2, revenueMinor: 20_000 });
  });

  test("top products reflect a coupon discount and any refund", () => {
    const order = paidOrder({
      subtotalMinor: 10_000,
      discountMinor: 2_000,
      totalMinor: 8_000,
      refundedMinor: 3_000,
      status: "partially_refunded",
    });
    expect(topProducts([order])[0]).toMatchObject({
      productId: product.id,
      units: 1,
      revenueMinor: 5_000,
    });
  });

  test("a fully refunded order is not counted as a top-product sale", () => {
    const refunded = paidOrder({ status: "refunded", refundedMinor: 10_000 });
    expect(topProducts([refunded])).toEqual([]);
  });

  test("computes landing conversion and recovered revenue", () => {
    const snapshot = analyticsSnapshot(
      {
        orders: [paidOrder()],
        subscriptions: [{ ...subscriptionsPlan() }],
        plans: [plan],
        landingPages: [
          {
            id: "l1",
            slug: "x",
            title: "X",
            headline: "H",
            subheadline: "",
            productIds: [],
            published: true,
            visits: 200,
            conversions: 20,
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
        automations: [
          {
            id: "auto",
            kind: "abandoned-checkout",
            name: "A",
            channel: "email",
            delayMinutes: 60,
            enabled: true,
            sent: 2,
            recovered: 1,
            recoveredRevenueMinor: 10_000,
          },
        ],
        refunds: [],
      },
      [
        {
          email: "a@b.co",
          name: "A",
          orders: 1,
          spentMinor: 10_000,
          refundedMinor: 0,
          lastOrderAt: "2026-01-10T10:00:00.000Z",
          firstOrderAt: "2026-01-10T10:00:00.000Z",
          subscription: null,
          tags: [],
          note: "",
        } satisfies CustomerRecord,
      ],
    );
    expect(snapshot.conversionRate).toBeCloseTo(0.1);
    expect(snapshot.recoveredRevenueMinor).toBe(10_000);
    expect(snapshot.subscribers).toBe(1);
  });
});

function subscriptionsPlan(): Subscription {
  return {
    id: "s1",
    planId: plan.id,
    customerEmail: "m1@example.com",
    customerName: "M1",
    status: "active",
    startedAt: "2026-01-01T00:00:00.000Z",
    currentPeriodEnd: "2026-02-01T00:00:00.000Z",
  };
}

describe("priceLabel", () => {
  test("labels a zero-price item Free instead of GH₵0", () => {
    expect(priceLabel(0)).toBe("Free");
    expect(priceLabel(-100)).toBe("Free");
  });

  test("formats a positive price in the currency", () => {
    expect(priceLabel(15_000)).toBe(formatMinor(15_000));
  });
});

describe("individual lesson and community products", () => {
  test("a lesson product quotes like any other product", () => {
    const lesson: Product = { ...product, id: "l1", kind: "lesson", priceMinor: 3_500 };
    const result = quoteOrder({ product: lesson });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quote.kind).toBe("lesson");
    expect(result.quote.totalMinor).toBe(3_500);
  });

  test("a free community product quotes a zero total and zero net", () => {
    const community: Product = { ...product, id: "c1", kind: "community", priceMinor: 0 };
    const result = quoteOrder({ product: community });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quote.kind).toBe("community");
    expect(result.quote.totalMinor).toBe(0);
    expect(result.quote.platformFeeMinor).toBe(0);
    expect(result.quote.netMinor).toBe(0);
  });
});

describe("sandbox library entitlements", () => {
  const lesson: Product = {
    ...product,
    id: "p2",
    title: "Single lesson",
    slug: "single-lesson",
    kind: "lesson",
    priceMinor: 3_500,
  };

  test("a paid order grants access to every product it contains", () => {
    const orders = [
      paidOrder({
        lines: [
          {
            productId: product.id,
            title: product.title,
            kind: product.kind,
            unitPriceMinor: 10_000,
            quantity: 1,
          },
          {
            productId: lesson.id,
            title: lesson.title,
            kind: lesson.kind,
            unitPriceMinor: 3_500,
            quantity: 1,
          },
        ],
      }),
    ];
    expect(hasProductAccess(orders, product.id)).toBe(true);
    expect(hasProductAccess(orders, lesson.id)).toBe(true);
    const items = libraryItems([product, lesson], orders);
    expect(items.map((item) => item.product.id)).toEqual(["p1", "p2"]);
    expect(items.every((item) => item.revoked === false)).toBe(true);
  });

  test("abandoned checkouts never grant access", () => {
    const orders = [paidOrder({ abandonsCheckout: true })];
    expect(hasProductAccess(orders, product.id)).toBe(false);
    expect(libraryItems([product], orders)).toHaveLength(0);
  });

  test("a fully refunded order keeps history but revokes access", () => {
    const orders = [paidOrder({ status: "refunded" })];
    expect(hasProductAccess(orders, product.id)).toBe(false);
    const items = libraryItems([product], orders);
    expect(items).toHaveLength(1);
    expect(items[0]?.revoked).toBe(true);
  });

  test("the newest purchase is shown first and products without an order are omitted", () => {
    const newer = paidOrder({ id: "o2", createdAt: "2026-02-01T10:00:00.000Z" });
    const older = paidOrder({
      id: "o1",
      createdAt: "2026-01-01T10:00:00.000Z",
      lines: [
        {
          productId: lesson.id,
          title: lesson.title,
          kind: lesson.kind,
          unitPriceMinor: 3_500,
          quantity: 1,
        },
      ],
    });
    const items = libraryItems([product, lesson], [older, newer]);
    expect(items.map((item) => item.product.id)).toEqual(["p1", "p2"]);
    expect(items[0]?.paidMinor).toBe(10_000);
  });

  test("a coupon discount is reflected in the amount shown as paid", () => {
    const discounted = paidOrder({
      subtotalMinor: 10_000,
      discountMinor: 2_000,
      totalMinor: 8_000,
      couponCode: "SAVE20",
    });
    expect(libraryItems([product], [discounted])[0]?.paidMinor).toBe(8_000);
  });

  test("a multi-line order splits its paying total in proportion to each line", () => {
    const multi = paidOrder({
      lines: [
        {
          productId: product.id,
          title: product.title,
          kind: product.kind,
          unitPriceMinor: 10_000,
          quantity: 1,
        },
        {
          productId: lesson.id,
          title: lesson.title,
          kind: lesson.kind,
          unitPriceMinor: 3_500,
          quantity: 1,
        },
      ],
      subtotalMinor: 13_500,
      discountMinor: 1_500,
      totalMinor: 12_000,
    });
    const paid = new Map(
      libraryItems([product, lesson], [multi]).map((item) => [item.product.id, item.paidMinor]),
    );
    expect(paid.get(product.id)).toBe(8_889);
    expect(paid.get(lesson.id)).toBe(3_111);
    expect((paid.get(product.id) ?? 0) + (paid.get(lesson.id) ?? 0)).toBe(12_000);
  });
});
