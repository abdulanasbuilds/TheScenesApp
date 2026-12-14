import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRight, Boxes, Search, ShoppingBag, Sparkles } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Badge, Card, CoverArt, EmptyState, Input } from "@/components/ui";
import { formatMinor, priceLabel } from "@/features/commerce/domain";
import { useCommerce } from "@/features/commerce/store";
import { SandboxNotice } from "@/features/commerce/ui";
import { ConnectedMarketplace } from "@/features/commerce/connected";
import {
  getPaymentSettingsFn,
  listMarketplaceProductsFn,
} from "@/features/commerce/commerce.functions";
import type { PaymentSettings } from "@/features/commerce/commerce-wire";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import { cn } from "@/lib/utils";

type MarketplaceSearch = { ref?: string };

const PAYMENT_SETTINGS_FALLBACK: PaymentSettings = {
  providers: [],
  anyReady: false,
  message: "Checkout is prepared but no payment processor is connected yet.",
};

export const Route = createFileRoute("/marketplace/")({
  validateSearch: (search: Record<string, unknown>): MarketplaceSearch =>
    typeof search.ref === "string" && search.ref ? { ref: search.ref } : {},
  loader: async () => {
    if ((await resolveRuntimeDataMode()) === "fixtures") {
      return { connected: false as const, products: [], settings: PAYMENT_SETTINGS_FALLBACK };
    }
    const [products, settings] = await Promise.all([
      listMarketplaceProductsFn({ data: {} }),
      getPaymentSettingsFn({ data: {} }),
    ]);
    return {
      connected: true as const,
      products: products.ok ? products.data : [],
      settings: settings.ok ? settings.data : PAYMENT_SETTINGS_FALLBACK,
    };
  },
  head: () => ({
    meta: [
      { title: "Marketplace — The Scenes" },
      {
        name: "description",
        content:
          "Digital products, resources and memberships from independent creators on The Scenes.",
      },
    ],
  }),
  component: MarketplaceRoute,
});

function MarketplaceRoute() {
  const data = Route.useLoaderData();
  if (!data.connected) return <SandboxMarketplacePage />;
  return (
    <PublicShell active="/marketplace">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-700 uppercase">
            Creator marketplace
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            Buy the work, not the hype.
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Templates, downloads, courses, single lessons and paid communities published by
            creators. Every listing here is live and every checkout runs through the connected
            payment processor.
          </p>
        </div>
      </section>
      <ConnectedMarketplace products={data.products} settings={data.settings} />
    </PublicShell>
  );
}

function SandboxMarketplacePage() {
  const { state } = useCommerce();
  const search = Route.useSearch();
  const [query, setQuery] = useState("");

  const products = useMemo(
    () =>
      state.products
        .filter((product) => product.status === "published")
        .filter((product) => {
          const normalized = query.trim().toLowerCase();
          if (!normalized) return true;
          return `${product.title} ${product.description} ${product.kind}`
            .toLowerCase()
            .includes(normalized);
        }),
    [state.products, query],
  );
  const plans = useMemo(
    () => state.plans.filter((plan) => plan.status === "active"),
    [state.plans],
  );
  const ref = search.ref ? `?ref=${encodeURIComponent(search.ref)}` : "";

  return (
    <PublicShell active="/marketplace">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.16em] text-indigo-700 uppercase">
                Creator marketplace
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
                Buy the work, not the hype.
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Templates, downloads, courses, single lessons, paid communities and memberships
                published by creators. Every listing here is live and every checkout runs through
                the real pricing, coupon and affiliate rules.
              </p>
            </div>
            <label className="relative w-full max-w-xs">
              <span className="sr-only">Search the marketplace</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search products"
                className="pl-10"
              />
            </label>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <SandboxNotice />

        {ref ? (
          <p className="flex items-center gap-2 text-sm text-slate-600">
            <Sparkles className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            Referred by <strong className="font-mono">{search.ref}</strong> — the code is applied at
            checkout.
          </p>
        ) : null}

        {plans.length ? (
          <section aria-labelledby="memberships-heading">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="memberships-heading"
                className="font-display text-xl font-extrabold text-slate-950"
              >
                Memberships
              </h2>
              <Badge tone="outline">{plans.length} open</Badge>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((plan) => (
                <Card key={plan.id} className="flex flex-col p-5">
                  <div className="flex items-center gap-2">
                    <Badge tone="indigo">Recurring</Badge>
                    <span className="text-xs text-slate-500">
                      {plan.interval === "year" ? "Billed yearly" : "Billed monthly"}
                    </span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-bold text-slate-950">
                    {plan.name}
                  </h3>
                  <p className="mt-1 flex-1 text-sm leading-6 text-slate-600">{plan.description}</p>
                  <p className="mt-3 font-display text-2xl font-extrabold text-slate-950">
                    {formatMinor(plan.priceMinor)}
                    <span className="text-sm font-medium text-slate-500"> /{plan.interval}</span>
                  </p>
                  <a
                    href={`/marketplace/${plan.id}${ref}`}
                    className="mt-3 inline-flex h-10 items-center justify-center gap-2 rounded-full bg-indigo-700 px-4 text-sm font-semibold text-white hover:bg-indigo-800"
                  >
                    Join membership <ArrowRight className="h-4 w-4" />
                  </a>
                </Card>
              ))}
            </div>
          </section>
        ) : null}

        <section aria-labelledby="products-heading">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="products-heading"
              className="font-display text-xl font-extrabold text-slate-950"
            >
              Products
            </h2>
            <Badge tone="outline">{products.length} listed</Badge>
          </div>
          {products.length === 0 ? (
            <Card className="mt-3 p-6">
              <EmptyState
                icon={<ShoppingBag className="h-5 w-5" />}
                title={query ? "No products match that search" : "Nothing is listed yet"}
                description={
                  query
                    ? "Try a different word, or clear the search to see everything on sale."
                    : "Creators have not published a product yet. Nothing is fabricated here — a listing appears the moment a creator publishes it in their commerce workspace."
                }
                action={
                  <a
                    href="/dashboard/commerce"
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-indigo-700 px-4 text-sm font-semibold text-white hover:bg-indigo-800"
                  >
                    <Boxes className="h-4 w-4" /> Open the creator workspace
                  </a>
                }
                compact
              />
            </Card>
          ) : (
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <Card key={product.id} as="article" className="flex flex-col overflow-hidden">
                  <CoverArt
                    seed={product.slug}
                    hue={(product.title.charCodeAt(0) * 7) % 360}
                    label={product.kind}
                    rounded="rounded-none"
                    className="h-36"
                  />
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="outline">{product.kind}</Badge>
                      {product.priceMinor <= 0 ? <Badge tone="green">Free</Badge> : null}
                      {product.compareAtMinor ? <Badge tone="amber">On offer</Badge> : null}
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold text-slate-950">
                      {product.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 flex-1 text-sm text-slate-600">
                      {product.description}
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <p className="text-base font-extrabold text-slate-950">
                        {priceLabel(product.priceMinor)}
                        {product.compareAtMinor ? (
                          <span className="ml-2 text-xs font-normal text-slate-400 line-through">
                            {formatMinor(product.compareAtMinor)}
                          </span>
                        ) : null}
                      </p>
                      <a
                        href={`/marketplace/${product.slug}${ref}`}
                        className={cn(
                          "inline-flex h-9 items-center gap-1.5 rounded-full bg-indigo-700 px-3.5 text-[13px] font-semibold text-white hover:bg-indigo-800",
                        )}
                      >
                        View <ArrowRight className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>
    </PublicShell>
  );
}
