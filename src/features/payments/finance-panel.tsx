import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  Banknote,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  Clock,
  Landmark,
  Smartphone,
  Wallet,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
  Stat,
  buttonClass,
} from "@/components/ui";
import { relativeTime } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import { formatMinor } from "@/features/commerce/domain";
import {
  getCreatorFinanceFn,
  requestCreatorPayoutFn,
  savePayoutDestinationFn,
  savePayoutScheduleFn,
} from "@/features/commerce/commerce.functions";
import type {
  CreatorFinance,
  PayoutDestinationView,
  PayoutNetworkOption,
  PayoutScheduleView,
} from "@/server/payments/creator-finance";
import type { CurrencyCode } from "@/features/commerce/contracts";

/**
 * The creator's earnings screen.
 *
 * Three things, in the order a creator actually asks for them: money I can take now, money on its way
 * to me, and the rules that decide when. Everything shows why, not just what: a withheld balance says
 * what is holding it, a paused schedule says what to fix, and a failed payout says the money came back.
 *
 * The screen never invents a number. If the server cannot give real figures — no workspace, no
 * service key, payments not connected — it says so plainly instead of showing a fake zero balance.
 */

const CADENCE_LABELS: Readonly<Record<PayoutScheduleView["cadence"], string>> = Object.freeze({
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
  manual: "Only when I ask",
});

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function CreatorFinancePanel({ emptySlot }: { emptySlot: React.ReactNode }) {
  const { toast } = useToast();
  const [finance, setFinance] = useState<CreatorFinance | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [payoutMessage, setPayoutMessage] = useState("");
  const [payoutBusy, setPayoutBusy] = useState(false);
  // The idempotency key is kept across retries of the same request, so a network failure and a second
  // click cannot create two withdrawals. It is only replaced when the balance or destination changes.
  const payoutRequestRef = useRef<{ key: string; signature: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getCreatorFinanceFn({ data: {} })
      .then((result) => {
        if (cancelled) return;
        if (result.ok) setFinance(result.data);
        else setLoadError(result.error.message);
      })
      .catch(() => {
        if (!cancelled) setLoadError("Your earnings could not be loaded. Refresh to try again.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = async (): Promise<boolean> => {
    try {
      const result = await getCreatorFinanceFn({ data: {} });
      if (result.ok) {
        setFinance(result.data);
        return true;
      }
      toast("Could not refresh your earnings", result.error.message);
      return false;
    } catch {
      toast("Could not refresh your earnings", "Check your connection and try again.");
      return false;
    }
  };

  if (loadError) {
    return (
      <Card className="p-5">
        <p className="flex items-start gap-2 text-sm text-slate-700">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          {loadError}
        </p>
      </Card>
    );
  }

  if (!finance) {
    return <Card className="p-5 text-sm text-slate-600">Loading your earnings…</Card>;
  }

  if (!finance.connected || !finance.statement) {
    return <>{emptySlot}</>;
  }

  const statement = finance.statement;
  const currency = statement.currency;
  const selectedDestination = finance.destinations.find(
    (destination) => destination.id === finance.schedule?.destinationId,
  );
  const effectiveMinimumMinor = finance.schedule?.effectiveMinimumMinor ?? 0;
  // One reason, in the order that matters to a creator, for why the button is disabled. Every state
  // that can stop a withdrawal is covered, so the explanation always matches the disabled button.
  const withdrawBlocker: string | null = !finance.schedule
    ? "Save a payout schedule below before asking for a withdrawal."
    : !selectedDestination
      ? "Choose the payout account you want us to pay below."
      : selectedDestination.status !== "verified"
        ? "We are waiting for the payment provider to confirm this payout account."
        : !finance.availability.enabled.includes(selectedDestination.provider)
          ? (finance.availability.providers.find(
              (provider) => provider.provider === selectedDestination.provider,
            )?.detail ??
            finance.availability.closedReason ??
            "Withdrawals are unavailable for this payment provider.")
          : finance.schedule.paused
            ? (finance.schedule.refusal ?? "Automatic payouts are switched off.")
            : statement.availableMinor < effectiveMinimumMinor
              ? `Your available balance must reach ${formatMinor(effectiveMinimumMinor, currency)} before you can withdraw.`
              : statement.availableMinor <= 0
                ? "You have no balance available to withdraw yet."
                : null;
  const payoutAvailable = withdrawBlocker === null;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Available to withdraw"
          value={formatMinor(statement.availableMinor, currency)}
          hint="Yours now, after fees and refunds"
        />
        <Stat
          label="Still clearing"
          value={formatMinor(statement.clearingMinor, currency)}
          hint="Released after the holding period"
        />
        <Stat
          label="Held for a payout in flight"
          value={formatMinor(statement.reservedMinor, currency)}
          hint="Reserved while a withdrawal completes"
        />
        <Stat
          label="Earned in total"
          value={formatMinor(statement.lifetimeEarnedMinor, currency)}
          hint="Earned so far and not yet paid out"
        />
      </div>

      {finance.message ? <p className="text-sm text-slate-600">{finance.message}</p> : null}

      <Card className="p-5">
        {statement.missing.length > 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            Not enough activity yet for: {statement.missing.join(", ")}.
          </p>
        ) : null}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <PayoutAccountCard
          destinations={finance.destinations}
          payoutNetworks={finance.payoutNetworks}
          busy={busy}
          onSave={async (input) => {
            setBusy(true);
            try {
              const result = await savePayoutDestinationFn({ data: input });
              if (!result.ok) {
                toast("Payout account not saved", result.error.message);
                return false;
              }
              await refresh();
              toast(
                "Payout account saved",
                "Withdrawals remain disabled until the payment provider confirms this account.",
              );
              return true;
            } finally {
              setBusy(false);
            }
          }}
        />

        <ScheduleCard
          key={[
            finance.schedule?.id ?? "new",
            finance.schedule?.cadence ?? "",
            finance.schedule?.weekday ?? "",
            finance.schedule?.dayOfMonth ?? "",
            finance.schedule?.destinationId ?? "",
            finance.destinations.find((destination) => destination.status === "verified")?.id ?? "",
          ].join(":")}
          schedule={finance.schedule}
          currency={currency}
          destinations={finance.destinations}
          busy={busy}
          onSave={async (input) => {
            setBusy(true);
            try {
              const result = await savePayoutScheduleFn({ data: input });
              if (!result.ok) {
                toast("Schedule not saved", result.error.message);
                return;
              }
              await refresh();
              const saved = result.data.schedule;
              toast(
                "Payout schedule saved",
                saved?.paused
                  ? (saved.refusal ?? "Payouts are paused until this is resolved.")
                  : saved?.cadence === "manual"
                    ? "No automatic payout date is set. You can request a withdrawal when your balance is ready."
                    : "The next automatic payout date is shown on this page.",
              );
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
              <ArrowDownToLine className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Withdraw
              now
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Request your available balance to the payout account selected for your schedule.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={payoutBusy || !payoutAvailable}
            onClick={async () => {
              setPayoutBusy(true);
              setPayoutMessage("");
              try {
                // Reuse the same key until the request definitively succeeds, so a retry after a
                // timeout cannot create a second withdrawal.
                const signature = `${statement.availableMinor}:${selectedDestination?.id ?? ""}`;
                if (payoutRequestRef.current?.signature !== signature) {
                  payoutRequestRef.current = { key: crypto.randomUUID(), signature };
                }
                const result = await requestCreatorPayoutFn({
                  data: { idempotencyKey: payoutRequestRef.current.key },
                });
                if (!result.ok) {
                  setPayoutMessage(result.error.message);
                  return;
                }
                payoutRequestRef.current = null;
                setPayoutMessage(result.data.detail);
                await refresh();
              } finally {
                setPayoutBusy(false);
              }
            }}
          >
            <ArrowDownToLine className="h-4 w-4" /> Request payout
          </Button>
        </div>
        {payoutMessage ? (
          <p className="mt-3 text-sm text-slate-700" role="status">
            {payoutMessage}
          </p>
        ) : null}
        {withdrawBlocker ? <p className="mt-2 text-xs text-amber-800">{withdrawBlocker}</p> : null}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Banknote className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Payout history
          </h3>
        </div>
        {finance.payouts.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Wallet className="h-5 w-5" />}
              title="No payouts yet"
              description="Add a payout account and set a schedule. Once your balance passes the minimum, we pay you automatically."
              compact
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {finance.payouts.map((payout) => (
                  <tr key={payout.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-900">
                      {payout.reference}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatMinor(payout.amountMinor, payout.currency as CurrencyCode)}
                    </td>
                    <td className="px-4 py-3">
                      <PayoutStatusBadge status={payout.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">{relativeTime(payout.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Clock className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Recent activity
          </h3>
        </div>
        {statement.journals.length === 0 ? (
          <p className="px-4 py-5 text-sm text-slate-600">
            Nothing yet. Sales, refunds and payouts will appear here as they happen.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {statement.journals.map((entry) => (
              <li
                key={entry.journalId}
                className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <span className="min-w-0 text-slate-700">
                  {entry.label}
                  <span className="ml-2 text-xs text-slate-500">{entry.accountName}</span>
                </span>
                <span
                  className={
                    entry.direction === "in"
                      ? "font-semibold text-emerald-700"
                      : entry.direction === "out"
                        ? "font-semibold text-slate-900"
                        : "text-slate-500"
                  }
                >
                  {entry.direction === "in" ? "+" : entry.direction === "out" ? "−" : ""}
                  {formatMinor(entry.amountMinor, entry.currency as CurrencyCode)}{" "}
                  <span className="text-xs font-normal text-slate-500">{entry.currency}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="text-xs leading-5 text-slate-500">
        Payouts are made in {currency}. Fees, refunds and any chargeback are reflected here before
        the money becomes withdrawable, so the balance you see is the balance you can trust.
      </p>
    </div>
  );
}

function PayoutAccountCard({
  destinations,
  payoutNetworks,
  busy,
  onSave,
}: {
  destinations: readonly PayoutDestinationView[];
  payoutNetworks: readonly PayoutNetworkOption[];
  busy: boolean;
  onSave: (input: {
    provider: "paystack" | "flutterwave";
    type: "bank" | "mobile_money";
    bankCode: string;
    accountNumber: string;
    accountName: string;
  }) => Promise<boolean>;
}) {
  const [form, setForm] = useState({
    provider: "paystack" as "paystack" | "flutterwave",
    type: "mobile_money" as "bank" | "mobile_money",
    bankCode: "MTN",
    accountNumber: "",
    accountName: "",
  });
  const [error, setError] = useState("");
  const availableNetworks = payoutNetworks.filter((network) => network.provider === form.provider);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (form.accountName.trim().length < 2) return setError("Enter the name on the account.");
    if (
      form.type === "mobile_money" &&
      !availableNetworks.some((network) => network.code === form.bankCode)
    ) {
      return setError("Choose a Mobile Money network supported by the selected provider.");
    }
    if (form.type === "bank" && !form.bankCode.trim()) {
      return setError("Enter the provider bank code.");
    }
    const accountDigits = form.accountNumber.replace(/\D/g, "").length;
    if (form.type === "mobile_money" && (accountDigits < 9 || accountDigits > 13)) {
      return setError("Enter a Mobile Money number with 9 to 13 digits.");
    }
    if (form.type === "bank" && (accountDigits < 8 || accountDigits > 20)) {
      return setError("Enter a bank account number with 8 to 20 digits.");
    }
    setError("");
    const saved = await onSave(form);
    if (saved) setForm({ ...form, accountNumber: "" });
  };

  return (
    <Card className="p-5">
      <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
        <Landmark className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Where we pay you
      </h3>
      {destinations.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {destinations.map((destination) => (
            <li
              key={destination.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2">
                {destination.type === "mobile_money" ? (
                  <Smartphone className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                ) : (
                  <Landmark className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                )}
                <span className="min-w-0">
                  <span className="block truncate font-medium text-slate-900">
                    {destination.label}
                  </span>
                  <span className="text-xs text-slate-500">
                    {destination.type === "mobile_money" ? "Mobile money" : "Bank"} ·{" "}
                    {destination.maskedAccount}
                  </span>
                </span>
              </span>
              <Badge tone={destination.status === "verified" ? "green" : "amber"}>
                {destination.status === "verified" ? "Verified" : "Verification pending"}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-600">
          Add a bank account or Mobile Money number. Withdrawals stay disabled until the payment
          provider confirms the saved account.
        </p>
      )}

      <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submit} noValidate>
        <Field label="Paid through" htmlFor="payout-provider">
          <Select
            id="payout-provider"
            value={form.provider}
            onChange={(event) => {
              const provider = event.target.value as typeof form.provider;
              const nextNetwork = payoutNetworks.find((network) => network.provider === provider);
              setForm({
                ...form,
                provider,
                bankCode: form.type === "mobile_money" ? (nextNetwork?.code ?? "") : form.bankCode,
              });
            }}
          >
            <option value="paystack">Paystack</option>
            <option value="flutterwave">Flutterwave</option>
          </Select>
        </Field>
        <Field label="Type" htmlFor="payout-type">
          <Select
            id="payout-type"
            value={form.type}
            onChange={(event) => {
              const type = event.target.value as typeof form.type;
              const firstNetwork = payoutNetworks.find(
                (network) => network.provider === form.provider,
              );
              setForm({
                ...form,
                type,
                // A network code is not a bank code (and the reverse), so switching type clears it
                // rather than silently submitting the value left over from the other rail.
                bankCode: type === "mobile_money" ? (firstNetwork?.code ?? "") : "",
              });
            }}
          >
            <option value="mobile_money">Mobile money</option>
            <option value="bank">Bank account</option>
          </Select>
        </Field>
        {form.type === "mobile_money" ? (
          <Field label="Mobile Money network" htmlFor="payout-network" required>
            <Select
              id="payout-network"
              value={form.bankCode}
              onChange={(event) => setForm({ ...form, bankCode: event.target.value })}
            >
              <option value="">Choose a network</option>
              {availableNetworks.map((network) => (
                <option key={network.code} value={network.code}>
                  {network.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Account holder" htmlFor="payout-name" required>
          <Input
            id="payout-name"
            value={form.accountName}
            onChange={(event) => setForm({ ...form, accountName: event.target.value })}
            placeholder="Name on the account"
          />
        </Field>
        <Field
          label={form.type === "mobile_money" ? "Mobile money number" : "Account number"}
          htmlFor="payout-number"
          required
        >
          <Input
            id="payout-number"
            inputMode="numeric"
            value={form.accountNumber}
            onChange={(event) => setForm({ ...form, accountNumber: event.target.value })}
            placeholder={form.type === "mobile_money" ? "024 000 0000" : "0123456789"}
          />
        </Field>
        {form.type === "bank" ? (
          <Field
            label="Bank code"
            htmlFor="payout-bank"
            className="sm:col-span-2"
            hint="The short code the payment provider uses for your bank."
          >
            <Input
              id="payout-bank"
              value={form.bankCode}
              onChange={(event) => setForm({ ...form, bankCode: event.target.value })}
              placeholder="Enter the code provided by your bank or processor"
            />
          </Field>
        ) : null}
        {error ? (
          <p className="sm:col-span-2 text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : null}
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" disabled={busy}>
            <CheckCircle2 className="h-4 w-4" /> Save payout account
          </Button>
        </div>
      </form>
    </Card>
  );
}

function ScheduleCard({
  schedule,
  destinations,
  currency,
  busy,
  onSave,
}: {
  schedule: PayoutScheduleView | null;
  destinations: readonly PayoutDestinationView[];
  currency: CurrencyCode;
  busy: boolean;
  onSave: (input: {
    destinationId: string | null;
    cadence: PayoutScheduleView["cadence"];
    weekday: number | null;
    dayOfMonth: number | null;
  }) => Promise<void>;
}) {
  const [cadence, setCadence] = useState<PayoutScheduleView["cadence"]>(
    schedule?.cadence ?? "weekly",
  );
  const [weekday, setWeekday] = useState(schedule?.weekday ?? 5);
  const [dayOfMonth, setDayOfMonth] = useState(schedule?.dayOfMonth ?? 1);
  const verifiedDestinations = useMemo(
    () => destinations.filter((destination) => destination.status === "verified"),
    [destinations],
  );
  const [destinationId, setDestinationId] = useState(
    schedule?.destinationId &&
      verifiedDestinations.some((destination) => destination.id === schedule.destinationId)
      ? schedule.destinationId
      : (verifiedDestinations[0]?.id ?? ""),
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await onSave({
      destinationId: destinationId === "" ? null : destinationId,
      cadence,
      weekday: cadence === "weekly" ? weekday : null,
      dayOfMonth: cadence === "monthly" ? dayOfMonth : null,
    });
  };

  return (
    <Card className="p-5">
      <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
        <CalendarClock className="h-4 w-4 text-indigo-700" aria-hidden="true" /> When we pay you
      </h3>
      {schedule ? (
        <div className="mt-2 space-y-1 text-sm text-slate-700">
          <p>
            <strong>{CADENCE_LABELS[schedule.cadence]}</strong>
            {schedule.cadence === "weekly" && schedule.weekday
              ? `, on ${WEEKDAYS[schedule.weekday - 1]}s`
              : ""}
            {schedule.cadence === "monthly" && schedule.dayOfMonth
              ? `, on day ${schedule.dayOfMonth}`
              : ""}
            .
          </p>
          <p className="text-xs text-slate-500">
            {schedule.nextRunAt
              ? `Next run ${relativeTime(schedule.nextRunAt)}. `
              : "No automatic payout date. "}
            Minimum payout {formatMinor(schedule.effectiveMinimumMinor, currency)}.
          </p>
          {schedule.paused && schedule.refusal ? (
            <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {schedule.refusal}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-600">
          No payout schedule yet. Choose an automatic cadence, or select manual to withdraw only
          when you ask.
        </p>
      )}

      <form className="mt-4 grid gap-3" onSubmit={submit}>
        <Field label="How often" htmlFor="schedule-cadence">
          <Select
            id="schedule-cadence"
            value={cadence}
            onChange={(event) => setCadence(event.target.value as PayoutScheduleView["cadence"])}
          >
            <option value="daily">Every day</option>
            <option value="weekly">Every week</option>
            <option value="monthly">Every month</option>
            <option value="manual">Only when I ask</option>
          </Select>
        </Field>
        {cadence === "weekly" ? (
          <Field label="Day" htmlFor="schedule-weekday">
            <Select
              id="schedule-weekday"
              value={String(weekday)}
              onChange={(event) => setWeekday(Number(event.target.value))}
            >
              {WEEKDAYS.map((label, index) => (
                <option key={label} value={index + 1}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {cadence === "monthly" ? (
          <Field label="Day of the month" htmlFor="schedule-day">
            <Input
              id="schedule-day"
              inputMode="numeric"
              value={String(dayOfMonth)}
              onChange={(event) => {
                const next = Number(event.target.value.replace(/\D/g, ""));
                // A monthly day is 1–28 so every month has it, including February.
                setDayOfMonth(Math.min(28, Math.max(1, Number.isFinite(next) ? next : 1)));
              }}
            />
          </Field>
        ) : null}
        {verifiedDestinations.length > 0 ? (
          <Field label="Paid into" htmlFor="schedule-destination">
            <Select
              id="schedule-destination"
              value={destinationId}
              onChange={(event) => setDestinationId(event.target.value)}
            >
              {verifiedDestinations.map((destination) => (
                <option key={destination.id} value={destination.id}>
                  {destination.label} · {destination.maskedAccount}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <p className="text-xs text-slate-500">
            Save a payout account first — payouts only run after the provider confirms where your
            money goes.
          </p>
        )}
        <div>
          <Button
            type="submit"
            size="sm"
            disabled={busy || (verifiedDestinations.length === 0 && cadence !== "manual")}
          >
            <ArrowDownToLine className="h-4 w-4" /> Save schedule
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PayoutStatusBadge({ status }: { status: CreatorFinance["payouts"][number]["status"] }) {
  switch (status) {
    case "paid":
      return <Badge tone="green">Paid</Badge>;
    case "processing":
      return <Badge tone="indigo">On its way</Badge>;
    case "failed":
      return <Badge tone="clay">Failed — returned to your balance</Badge>;
    case "cancelled":
      return <Badge tone="slate">Cancelled</Badge>;
    default:
      return <Badge tone="amber">Preparing</Badge>;
  }
}

/**
 * Shown when real figures cannot be rendered. It explains the reason and offers the useful next step,
 * rather than displaying a zero balance that would look like "you earned nothing".
 */
export function CreatorFinanceUnavailable() {
  return (
    <Card className="p-6">
      <EmptyState
        icon={<Wallet className="h-5 w-5" />}
        title="Your earnings will appear here"
        description="Once payments are connected and you have published a product, this page shows your balance, your payout account and your payout schedule. Nothing is hidden from you: if a balance cannot be shown, the reason appears here."
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to="/dashboard/commerce" className={buttonClass("primary", "sm")}>
          Set up products
        </Link>
        <Link to="/help" className={buttonClass("secondary", "sm")}>
          How payouts work
        </Link>
      </div>
    </Card>
  );
}
