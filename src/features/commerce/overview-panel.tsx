import { useMemo, useState } from "react";
import {
  ArrowRight,
  BadgeDollarSign,
  Boxes,
  ChevronRight,
  FlaskConical,
  RotateCcw,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Badge, Button, Card, Stat } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import { analyticsSnapshot, buildCustomers, formatMinor, revenueSeries } from "./domain";
import { useCommerce } from "./store";
import { PanelHeading, SandboxNotice, SimpleBars } from "./ui";

export function OverviewPanel({ onTab }: { onTab: (tab: string) => void }) {
  const { state, balanceMinor, loadSandboxData, resetAll } = useCommerce();
  const { toast } = useToast();
  const [confirmReset, setConfirmReset] = useState(false);

  const customers = useMemo(
    () => buildCustomers(state.orders, state.subscriptions, state.customers),
    [state.orders, state.subscriptions, state.customers],
  );
  const snapshot = useMemo(() => analyticsSnapshot(state, customers), [state, customers]);
  const series = useMemo(() => revenueSeries(state.orders, 14), [state.orders]);
  const recentOrders = state.orders.slice(0, 4);

  const quickLinks = [
    { label: "Products", detail: "Create and publish what you sell", tab: "products", icon: Boxes },
    {
      label: "Memberships",
      detail: "Recurring plans and members",
      tab: "memberships",
      icon: BadgeDollarSign,
    },
    {
      label: "Coupons & affiliates",
      detail: "Promotions and partner codes",
      tab: "marketing",
      icon: TrendingUp,
    },
    { label: "Orders", detail: "Refunds and receipts", tab: "orders", icon: Users },
    { label: "Payouts", detail: "Balance, withdrawals, ledger", tab: "payouts", icon: Wallet },
  ];

  return (
    <div className="space-y-6">
      <SandboxNotice />

      <PanelHeading
        title="Your business at a glance"
        description="Revenue, members, customers and the money available to withdraw — calculated from the same ledger that records every sale and refund."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => loadSandboxData()}>
              <FlaskConical className="h-4 w-4" /> Load sandbox sample
            </Button>
            {confirmReset ? (
              <>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    resetAll();
                    setConfirmReset(false);
                    toast("Sandbox cleared", "Your local commerce data was removed.");
                  }}
                >
                  Confirm reset
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
                <RotateCcw className="h-4 w-4" /> Reset
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Available balance"
          value={formatMinor(balanceMinor)}
          hint="After fees, refunds and payouts"
        />
        <Stat
          label="Net sales revenue"
          value={formatMinor(snapshot.summary.netMinor)}
          hint={`${snapshot.summary.orderCount} paid orders`}
        />
        <Stat
          label="Monthly recurring"
          value={formatMinor(snapshot.mrrMinor)}
          hint={`${snapshot.subscribers} active members`}
        />
        <Stat
          label="Customers"
          value={String(snapshot.customers)}
          hint={`${state.products.filter((p) => p.status === "published").length} live products`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-slate-950">
                Revenue, last 14 days
              </h3>
              <p className="text-xs text-slate-500">Gross order value after refunds</p>
            </div>
            <Badge tone="outline">{formatMinor(snapshot.summary.averageOrderMinor)} AOV</Badge>
          </div>
          <div className="mt-4">
            <SimpleBars data={series} label="Revenue for the last fourteen days" />
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="font-display text-base font-bold text-slate-950">Set up</h3>
          <p className="mt-1 text-xs text-slate-500">
            Everything a creator business needs, in the order it matters.
          </p>
          <ul className="mt-3 divide-y divide-slate-100">
            {quickLinks.map((link) => {
              const Icon = link.icon;
              return (
                <li key={link.tab}>
                  <button
                    type="button"
                    onClick={() => onTab(link.tab)}
                    className="flex w-full items-center gap-3 py-2.5 text-left hover:text-indigo-700"
                  >
                    <Icon className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">
                        {link.label}
                      </span>
                      <span className="block text-xs text-slate-500">{link.detail}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-300" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-slate-950">Recent orders</h3>
            <button
              type="button"
              onClick={() => onTab("orders")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
            >
              View all <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {recentOrders.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">
              No orders yet. Publish a product and complete a sandbox checkout to see the full
              lifecycle.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {recentOrders.map((order) => (
                <li key={order.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {order.lines[0]?.title ?? "Purchase"}
                    </p>
                    <p className="text-xs text-slate-500">
                      {order.customerName} · {formatDate(order.createdAt)}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-slate-900 tabular-nums">
                    {formatMinor(order.totalMinor)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="font-display text-base font-bold text-slate-950">Needs attention</h3>
          <ul className="mt-3 space-y-2 text-sm">
            <li className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Abandoned checkouts</span>
              <Badge
                tone={
                  state.abandonedCheckouts.filter((entry) => !entry.recovered).length
                    ? "amber"
                    : "slate"
                }
              >
                {state.abandonedCheckouts.filter((entry) => !entry.recovered).length}
              </Badge>
            </li>
            <li className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Pending payouts</span>
              <Badge
                tone={
                  state.withdrawals.some(
                    (item) => item.status === "requested" || item.status === "processing",
                  )
                    ? "amber"
                    : "slate"
                }
              >
                {
                  state.withdrawals.filter(
                    (item) => item.status === "requested" || item.status === "processing",
                  ).length
                }
              </Badge>
            </li>
            <li className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Payout account</span>
              <Badge tone={state.payoutAccount ? "green" : "slate"}>
                {state.payoutAccount ? "Ready" : "Not set"}
              </Badge>
            </li>
            <li className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Refund rate</span>
              <Badge tone={snapshot.summary.refundRate > 0.1 ? "amber" : "green"}>
                {(snapshot.summary.refundRate * 100).toFixed(1)}%
              </Badge>
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
