import { useState, type FormEvent } from "react";
import { ArrowUpRight, CalendarClock, Crown, Plus, RefreshCw, Users } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
  Stat,
  Textarea,
} from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import type { MembershipInterval } from "./contracts";
import { activeSubscriberCount, formatMinor, mrrMinor, parseMoneyToMinor } from "./domain";
import { useCommerce } from "./store";
import { InlineError, PanelHeading } from "./ui";

export function MembershipsPanel() {
  const { state, createPlan, togglePlan, cancelSubscription } = useCommerce();
  const { toast } = useToast();
  const [draft, setDraft] = useState({
    name: "",
    price: "",
    interval: "month" as MembershipInterval,
    description: "",
    perks: "",
  });
  const [error, setError] = useState("");

  const mrr = mrrMinor(state.subscriptions, state.plans);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const priceMinor = parseMoneyToMinor(draft.price);
    if (!draft.name.trim()) return setError("Give the membership a name.");
    if (priceMinor === null || priceMinor <= 0) return setError("Enter a monthly or yearly price.");
    createPlan({
      name: draft.name,
      description: draft.description,
      priceMinor,
      interval: draft.interval,
      perks: draft.perks
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    });
    setDraft({ name: "", price: "", interval: "month", description: "", perks: "" });
    setError("");
    toast("Membership created", "Share the join link from the membership card below.");
  };

  return (
    <div className="space-y-6">
      <PanelHeading
        title="Recurring memberships"
        description="Monthly or yearly access with a real subscription state: active, past due or cancelled. Members join through the public checkout."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Monthly recurring revenue"
          value={formatMinor(mrr)}
          hint="Yearly plans normalised to a month"
        />
        <Stat
          label="Active members"
          value={String(activeSubscriberCount(state.subscriptions))}
          hint={`${state.subscriptions.length} subscriptions total`}
        />
        <Stat
          label="Plans"
          value={String(state.plans.filter((plan) => plan.status === "active").length)}
          hint={`${state.plans.length} created`}
        />
      </div>

      <Card className="p-5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
          <Crown className="h-4 w-4 text-indigo-700" aria-hidden="true" /> New membership
        </h3>
        <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
          <Field label="Membership name" htmlFor="plan-name" required>
            <Input
              id="plan-name"
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              placeholder="e.g. Studio membership"
            />
          </Field>
          <Field label="Price (GH₵)" htmlFor="plan-price" required>
            <Input
              id="plan-price"
              inputMode="decimal"
              value={draft.price}
              onChange={(event) => setDraft({ ...draft, price: event.target.value })}
              placeholder="120"
            />
          </Field>
          <Field label="Billing interval" htmlFor="plan-interval">
            <Select
              id="plan-interval"
              value={draft.interval}
              onChange={(event) =>
                setDraft({ ...draft, interval: event.target.value as MembershipInterval })
              }
            >
              <option value="month">Every month</option>
              <option value="year">Every year</option>
            </Select>
          </Field>
          <Field label="Perks" htmlFor="plan-perks" hint="Comma separated.">
            <Input
              id="plan-perks"
              value={draft.perks}
              onChange={(event) => setDraft({ ...draft, perks: event.target.value })}
              placeholder="Office hours, resource library, forum"
            />
          </Field>
          <Field label="Description" htmlFor="plan-description" className="sm:col-span-2">
            <Textarea
              id="plan-description"
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              placeholder="Who this membership is for and what members get each month."
            />
          </Field>
          {error ? (
            <div className="sm:col-span-2">
              <InlineError>{error}</InlineError>
            </div>
          ) : null}
          <div className="sm:col-span-2">
            <Button type="submit">
              <Plus className="h-4 w-4" /> Create membership
            </Button>
          </div>
        </form>
      </Card>

      {state.plans.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" />}
            title="No memberships yet"
            description="Create a plan to open recurring revenue. The sandbox charges nothing but records a real subscription you can cancel and report on."
          />
        </Card>
      ) : (
        <div className="grid gap-3">
          {state.plans.map((plan) => {
            const members = state.subscriptions.filter(
              (subscription) => subscription.planId === plan.id && subscription.status === "active",
            ).length;
            return (
              <Card key={plan.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-semibold text-slate-950">{plan.name}</h4>
                      <Badge tone={plan.status === "active" ? "green" : "slate"}>
                        {plan.status === "active" ? "Open" : "Paused"}
                      </Badge>
                    </div>
                    <p className="mt-1 max-w-xl text-sm text-slate-600">{plan.description}</p>
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      {formatMinor(plan.priceMinor)} / {plan.interval}
                      <span className="ml-3 text-xs font-normal text-slate-500">
                        {members} active member{members === 1 ? "" : "s"}
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/marketplace/${plan.id}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
                    >
                      Join page <ArrowUpRight className="h-3 w-3" />
                    </a>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        togglePlan(plan.id);
                        toast(
                          plan.status === "active" ? "Membership paused" : "Membership reopened",
                        );
                      }}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {plan.status === "active" ? "Pause" : "Reopen"}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Users className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Subscriptions
          </h3>
          <span className="text-xs text-slate-500">{state.subscriptions.length} total</span>
        </div>
        {state.subscriptions.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-600">
            No subscriptions yet. A member creates one by joining a membership through checkout.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Member</th>
                  <th className="px-4 py-2.5">Plan</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Renews</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.subscriptions.map((subscription) => {
                  const plan = state.plans.find((item) => item.id === subscription.planId);
                  return (
                    <tr key={subscription.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{subscription.customerName}</p>
                        <p className="text-xs text-slate-500">{subscription.customerEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{plan?.name ?? "Removed plan"}</td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            subscription.status === "active"
                              ? "green"
                              : subscription.status === "past_due"
                                ? "amber"
                                : "slate"
                          }
                        >
                          {subscription.status === "active"
                            ? "Active"
                            : subscription.status === "past_due"
                              ? "Past due"
                              : "Cancelled"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDate(subscription.currentPeriodEnd)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {subscription.status === "active" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              cancelSubscription(subscription.id);
                              toast("Subscription cancelled", "Access runs to the period end.");
                            }}
                          >
                            Cancel
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
