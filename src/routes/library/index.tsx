import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, FlaskConical, Library, LockKeyhole, RotateCcw } from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import { Badge, Card, EmptyState, Stat, buttonClass } from "@/components/ui";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { formatMinor, libraryItems } from "@/features/commerce/domain";
import { useCommerce } from "@/features/commerce/store";
import { ConnectedLibrary } from "@/features/commerce/connected";
import { listMyEntitlementsFn } from "@/features/commerce/commerce.functions";
import type { CommerceEntitlement } from "@/features/commerce/commerce-wire";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";
import { formatDate } from "@/lib/utils";

export const Route = createFileRoute("/library/")({
  loader: async () => {
    await requireAuthenticatedViewer("/library");
    if ((await resolveRuntimeDataMode()) === "fixtures") {
      return { connected: false as const, entitlements: [] as CommerceEntitlement[] };
    }
    const entitlements = await listMyEntitlementsFn({ data: {} });
    return {
      connected: true as const,
      entitlements: entitlements.ok ? [...entitlements.data] : [],
    };
  },
  head: () => ({
    meta: [
      { title: "Your library — The Scenes" },
      {
        name: "description",
        content: "Everything you have bought, with access tied to the confirmed order ledger.",
      },
    ],
  }),
  component: LibraryRoute,
});

function LibraryRoute() {
  const data = Route.useLoaderData();
  if (data.connected) {
    return (
      <MemberShell active="library">
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
            <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
              Your purchases
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
              Library
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Access is read straight from the confirmed order ledger, so a paid order unlocks the
              product and a full refund closes it again.
            </p>
          </div>
        </section>
        <ConnectedLibrary initialEntitlements={data.entitlements} />
      </MemberShell>
    );
  }
  return <LibraryPage />;
}

const kindLabels: Record<string, string> = {
  template: "Template",
  download: "Download",
  course: "Course",
  lesson: "Lesson",
  community: "Community",
  coaching: "Coaching",
};

function LibraryPage() {
  const { state } = useCommerce();
  const items = libraryItems(state.products, state.orders);
  const active = items.filter((item) => !item.revoked);
  const revoked = items.filter((item) => item.revoked);

  return (
    <MemberShell active="library">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
          <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
            Your purchases
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Sandbox library
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Access is read straight from the order ledger, so a paid order unlocks the product and a
            full refund closes it again.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="leading-6">
            <strong className="font-semibold">Sandbox library.</strong> These purchases exist only
            in this browser. No card was charged and nothing is stored on a server.
          </p>
        </div>

        {items.length ? (
          <>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <Stat label="Items owned" value={active.length} hint="Active access" />
              <Stat
                label="Total paid"
                value={formatMinor(active.reduce((sum, item) => sum + item.paidMinor, 0))}
                hint="Across active items"
              />
              <Stat label="Refunded" value={revoked.length} hint="Access ended" />
            </div>

            <ul className="mt-6 space-y-3">
              {items.map((item) => (
                <li key={item.product.id}>
                  <Card className="flex flex-wrap items-center gap-3 p-4">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                      {item.revoked ? (
                        <LockKeyhole className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Library className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                        {item.product.title}
                        <Badge tone="outline">
                          {kindLabels[item.product.kind] ?? item.product.kind}
                        </Badge>
                        {item.revoked ? <Badge tone="clay">Refunded</Badge> : null}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {item.revoked ? "Access ended" : "Purchased"} {formatDate(item.purchasedAt)}{" "}
                        · paid {formatMinor(item.paidMinor)} · order{" "}
                        <span className="font-mono">{item.order.reference}</span>
                      </p>
                    </div>
                    {item.revoked ? (
                      <a
                        href={`/marketplace/${item.product.slug}`}
                        className={buttonClass("secondary", "sm")}
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Buy again
                      </a>
                    ) : (
                      <a
                        href={`/library/${item.product.slug}`}
                        className={buttonClass("primary", "sm")}
                      >
                        Open <ArrowRight className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <EmptyState
            className="mt-6"
            icon={<Library className="h-5 w-5" />}
            title="Nothing in your library yet"
            description="Buy a product in the sandbox marketplace and it appears here with access tied to the order. Nothing is charged."
            action={
              <a href="/marketplace" className={buttonClass("primary", "md")}>
                Browse the marketplace
              </a>
            }
          />
        )}
      </div>
    </MemberShell>
  );
}
