import { useMemo, useState, type FormEvent } from "react";
import {
  BarChart3,
  Download,
  Mail,
  PenLine,
  Search,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Stat,
  Textarea,
} from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import type { CustomerRecord } from "./contracts";
import {
  analyticsSnapshot,
  buildCustomers,
  formatMinor,
  ordersInLastDays,
  revenueSeries,
  summariseSales,
  topProducts,
} from "./domain";
import { useCommerce } from "./store";
import { InlineError, PanelHeading, SandboxNotice, SimpleBars } from "./ui";

const ranges = [7, 30, 90] as const;

export function AnalyticsPanel() {
  const { state, saveCustomerNote } = useCommerce();
  const { toast } = useToast();
  const [days, setDays] = useState<(typeof ranges)[number]>(30);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const [tags, setTags] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const customers = useMemo(
    () => buildCustomers(state.orders, state.subscriptions, state.customers),
    [state.orders, state.subscriptions, state.customers],
  );
  const snapshot = useMemo(() => analyticsSnapshot(state, customers), [state, customers]);
  const series = useMemo(() => revenueSeries(state.orders, days), [state.orders, days]);
  const rangeSales = useMemo(
    () => summariseSales(ordersInLastDays(state.orders, days), state.refunds),
    [state.orders, days],
  );
  const top = useMemo(() => topProducts(state.orders, 5), [state.orders]);

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return customers;
    return customers.filter((customer) =>
      `${customer.name} ${customer.email} ${customer.tags.join(" ")}`
        .toLowerCase()
        .includes(normalized),
    );
  }, [customers, query]);

  const openCustomer = (customer: CustomerRecord) => {
    setEditing(customer);
    setTags(customer.tags.join(", "));
    setNote(customer.note);
    setError("");
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const email = editing.email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("That email is not valid.");
    saveCustomerNote(
      email,
      tags
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
      note.trim(),
    );
    toast("Customer updated", "Tags and notes are saved in this sandbox workspace.");
    setEditing(null);
  };

  const reportRows = [
    ["Date", "Revenue (GHS)", "Orders"],
    ...series.map((point) => [
      point.date,
      (point.revenueMinor / 100).toFixed(2),
      String(point.orderCount),
    ]),
  ];
  const csv = reportRows.map((row) => row.join(",")).join("\n");
  const csvHref = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;

  return (
    <div className="space-y-6">
      <SandboxNotice />
      <PanelHeading
        title="Sales analytics and customers"
        description="Revenue over time, product performance, refunds and the customer book that every order builds automatically."
        action={
          <div className="flex flex-wrap gap-2">
            {ranges.map((range) => (
              <Button
                key={range}
                variant={days === range ? "primary" : "secondary"}
                size="sm"
                onClick={() => setDays(range)}
              >
                {range}d
              </Button>
            ))}
            <a
              href={csvHref}
              download={`the-scenes-revenue-${days}d.csv`}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </a>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={`Revenue, ${days} days`}
          value={formatMinor(rangeSales.grossMinor)}
          hint={`${rangeSales.orderCount} orders`}
        />
        <Stat
          label="Average order"
          value={formatMinor(rangeSales.averageOrderMinor)}
          hint="Gross ÷ paid orders"
        />
        <Stat
          label="Net after fees and refunds"
          value={formatMinor(rangeSales.netMinor)}
          hint="Creator share in range"
        />
        <Stat
          label="Refunded"
          value={formatMinor(rangeSales.refundedMinor)}
          hint={`${(rangeSales.refundRate * 100).toFixed(1)}% of gross`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <BarChart3 className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Revenue report
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Gross order value after refunds, bucketed by UTC day.
          </p>
          <div className="mt-4">
            <SimpleBars data={series} label={`Revenue for the last ${days} days`} />
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <TrendingUp className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Business health
          </h3>
          <ul className="mt-3 space-y-2 text-sm">
            <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Monthly recurring revenue</span>
              <span className="font-semibold text-slate-900">{formatMinor(snapshot.mrrMinor)}</span>
            </li>
            <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Active members</span>
              <span className="font-semibold text-slate-900">{snapshot.subscribers}</span>
            </li>
            <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Landing conversion</span>
              <span className="font-semibold text-slate-900">
                {(snapshot.conversionRate * 100).toFixed(1)}%
              </span>
            </li>
            <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Recovered revenue</span>
              <span className="font-semibold text-slate-900">
                {formatMinor(snapshot.recoveredRevenueMinor)}
              </span>
            </li>
          </ul>
          <p className="mt-3 text-xs leading-5 text-slate-500">
            Recovered revenue is attributed when a customer who abandoned checkout later completes
            the same purchase.
          </p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="font-display text-base font-bold text-slate-950">Top products</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            After discounts and refunds, matching the revenue chart.
          </p>
        </div>
        {top.length === 0 ? (
          <p className="px-4 py-5 text-sm text-slate-600">
            No paid orders yet. Product performance appears after the first checkout.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {top.map((product) => (
              <li
                key={product.productId}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{product.title}</p>
                  <p className="text-xs text-slate-500">{product.units} sold</p>
                </div>
                <span className="text-sm font-semibold text-slate-900">
                  {formatMinor(product.revenueMinor)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Users className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Customer book
          </h3>
          <label className="relative">
            <span className="sr-only">Search customers</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, email or tag"
              className="h-9 w-64 pl-9"
            />
          </label>
        </div>
        {visible.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title={customers.length === 0 ? "No customers yet" : "No matches"}
              description={
                customers.length === 0
                  ? "Customers appear automatically from paid orders and active memberships. Complete a sandbox checkout to see one."
                  : "Try a different name, email or tag."
              }
              compact
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Orders</th>
                  <th className="px-4 py-2.5 text-right">Spent</th>
                  <th className="px-4 py-2.5">Membership</th>
                  <th className="px-4 py-2.5">Last order</th>
                  <th className="px-4 py-2.5">Tags</th>
                  <th className="px-4 py-2.5 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((customer) => (
                  <tr key={customer.email}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Avatar name={customer.name} size={30} />
                        <div>
                          <p className="font-medium text-slate-900">{customer.name}</p>
                          <p className="text-xs text-slate-500">{customer.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{customer.orders}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {formatMinor(customer.spentMinor)}
                    </td>
                    <td className="px-4 py-3">
                      {customer.subscription ? (
                        <Badge tone={customer.subscription === "active" ? "green" : "slate"}>
                          {customer.subscription === "active" ? "Active" : "Cancelled"}
                        </Badge>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {customer.lastOrderAt ? formatDate(customer.lastOrderAt) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {customer.tags.length ? (
                          customer.tags.map((tag) => (
                            <Badge key={tag} tone="outline">
                              {tag}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => openCustomer(customer)}>
                        <PenLine className="h-3.5 w-3.5" /> Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(editing)}
        onOpenChange={(next) => {
          if (!next) setEditing(null);
        }}
        title="Customer record"
        description={editing?.email}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" form="customer-form">
              Save customer
            </Button>
          </>
        }
      >
        <form id="customer-form" className="space-y-4" onSubmit={save} noValidate>
          <div className="flex flex-wrap gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1">
              <Wallet className="h-3 w-3" /> {formatMinor(editing?.spentMinor ?? 0)} lifetime
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1">
              <Mail className="h-3 w-3" /> {editing?.orders ?? 0} orders
            </span>
          </div>
          <Field label="Tags" htmlFor="customer-tags" hint="Comma separated, e.g. vip, cohort-1">
            <Input
              id="customer-tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
            />
          </Field>
          <Field label="Private note" htmlFor="customer-note">
            <Textarea
              id="customer-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Context, follow-ups or support history."
            />
          </Field>
          {error ? <InlineError>{error}</InlineError> : null}
        </form>
      </Modal>
    </div>
  );
}
