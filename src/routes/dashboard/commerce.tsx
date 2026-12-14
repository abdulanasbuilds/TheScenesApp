import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Store } from "lucide-react";
import { CreatorShell } from "@/components/layout/creator-shell";
import { Tabs, TabsContent, TabsList, TabsTrigger, buttonClass } from "@/components/ui";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import {
  listCreatorPayoutsFn,
  listCreatorOrdersFn,
  listCreatorProductsFn,
  getPaymentSettingsFn,
} from "@/features/commerce/commerce.functions";
import { ConnectedCreatorCommerce } from "@/features/commerce/connected";
import type { CommerceProduct, PaymentSettings } from "@/features/commerce/commerce-wire";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import { MarketingPanel } from "@/features/commerce/marketing-panel";
import { MembershipsPanel } from "@/features/commerce/memberships-panel";
import { OrdersPanel } from "@/features/commerce/orders-panel";
import { OverviewPanel } from "@/features/commerce/overview-panel";
import { PayoutsPanel } from "@/features/commerce/payouts-panel";
import { ProductsPanel } from "@/features/commerce/products-panel";

const PAYMENT_SETTINGS_FALLBACK: PaymentSettings = {
  providers: [],
  anyReady: false,
  message: "Checkout is prepared but no payment processor is connected yet.",
};

export const Route = createFileRoute("/dashboard/commerce")({
  loader: async () => {
    await requireAuthenticatedViewer("/dashboard/commerce");
    if ((await resolveRuntimeDataMode()) === "fixtures") {
      return {
        connected: false as const,
        products: [] as CommerceProduct[],
        settings: PAYMENT_SETTINGS_FALLBACK,
      };
    }
    const [products, orders, payouts, settings] = await Promise.all([
      listCreatorProductsFn({ data: {} }),
      listCreatorOrdersFn({ data: {} }),
      listCreatorPayoutsFn({ data: {} }),
      getPaymentSettingsFn({ data: {} }),
    ]);
    return {
      connected: true as const,
      products: products.ok ? [...products.data.products] : [],
      orders: orders.ok ? [...orders.data.orders] : [],
      payouts: payouts.ok ? [...payouts.data.payouts] : [],
      availableMinor: payouts.ok
        ? payouts.data.availableMinor
        : orders.ok
          ? orders.data.availableMinor
          : 0,
      settings: settings.ok ? settings.data : PAYMENT_SETTINGS_FALLBACK,
    };
  },
  head: () => ({ meta: [{ title: "Commerce — The Scenes creator workspace" }] }),
  component: CreatorCommerceRoute,
});

function CreatorCommerceRoute() {
  const data = Route.useLoaderData();
  if (data.connected) {
    return (
      <CreatorShell active="commerce">
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                  Creator tools
                </p>
                <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                  Commerce
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                  Publish products, watch real orders arrive, issue refunds and withdraw your
                  settled balance — all through your connected payment processor.
                </p>
              </div>
              <a href="/marketplace" className={buttonClass("secondary", "md")}>
                <Store className="h-4 w-4" /> View marketplace
              </a>
            </div>
          </div>
        </section>
        <ConnectedCreatorCommerce
          initialProducts={data.products}
          initialOrders={data.orders}
          initialPayouts={data.payouts}
          initialAvailableMinor={data.availableMinor}
          settings={data.settings}
        />
      </CreatorShell>
    );
  }
  return <CreatorCommercePage />;
}

function CreatorCommercePage() {
  const [tab, setTab] = useState("overview");

  return (
    <CreatorShell active="commerce">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                Creator tools
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                Commerce
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Products, memberships, coupons, affiliates, refunds and withdrawals in one ledger.
                Everything here works end to end in the local sandbox.
              </p>
            </div>
            <a href="/marketplace" className={buttonClass("secondary", "md")}>
              <Store className="h-4 w-4" /> View marketplace
            </a>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-6">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="products">Products</TabsTrigger>
            <TabsTrigger value="memberships">Memberships</TabsTrigger>
            <TabsTrigger value="marketing">Coupons &amp; affiliates</TabsTrigger>
            <TabsTrigger value="orders">Orders &amp; refunds</TabsTrigger>
            <TabsTrigger value="payouts">Payouts</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            <OverviewPanel onTab={setTab} />
          </TabsContent>
          <TabsContent value="products">
            <ProductsPanel />
          </TabsContent>
          <TabsContent value="memberships">
            <MembershipsPanel />
          </TabsContent>
          <TabsContent value="marketing">
            <MarketingPanel />
          </TabsContent>
          <TabsContent value="orders">
            <OrdersPanel />
          </TabsContent>
          <TabsContent value="payouts">
            <PayoutsPanel />
          </TabsContent>
        </Tabs>
      </div>
    </CreatorShell>
  );
}
