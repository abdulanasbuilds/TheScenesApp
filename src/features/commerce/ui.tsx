import { AlertTriangle, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { OrderStatus, WithdrawalStatus } from "./contracts";
import { formatMinor } from "./domain";

/**
 * Every commerce surface renders through this notice. The ledger is a local sandbox: no card is
 * charged, no money moves and no provider is contacted. Saying so on the page is part of the
 * product contract, not decoration.
 */
export function SandboxNotice({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950",
        className,
      )}
    >
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="leading-6">
        <strong className="font-semibold">Sandbox ledger.</strong> Checkout, refunds and withdrawals
        are simulated locally so the full creator workflow can be tested. No card is charged, no
        money moves and no payment provider is contacted.
      </p>
    </div>
  );
}

export function Money({
  amountMinor,
  currency = "GHS",
  className,
}: {
  amountMinor: number;
  currency?: "GHS" | "USD" | "NGN" | "KES" | "ZAR";
  className?: string;
}) {
  return (
    <span className={cn("tabular-nums", className)}>{formatMinor(amountMinor, currency)}</span>
  );
}

const orderTone: Record<OrderStatus, "green" | "amber" | "slate"> = {
  paid: "green",
  partially_refunded: "amber",
  refunded: "slate",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const label = status === "paid" ? "Paid" : status === "refunded" ? "Refunded" : "Partly refunded";
  return <Badge tone={orderTone[status]}>{label}</Badge>;
}

const withdrawalTone: Record<WithdrawalStatus, "amber" | "green" | "slate" | "clay"> = {
  requested: "amber",
  processing: "clay",
  paid: "green",
  rejected: "slate",
};

export function WithdrawalStatusBadge({ status }: { status: WithdrawalStatus }) {
  const label =
    status === "requested"
      ? "Requested"
      : status === "processing"
        ? "Processing"
        : status === "paid"
          ? "Paid"
          : "Rejected";
  return <Badge tone={withdrawalTone[status]}>{label}</Badge>;
}

export function PanelHeading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-2xl">
        <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-950">
          {title}
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function InlineError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

export function SimpleBars({
  data,
  currency = "GHS",
  label,
}: {
  data: Array<{ date: string; revenueMinor: number }>;
  currency?: "GHS" | "USD" | "NGN" | "KES" | "ZAR";
  label: string;
}) {
  const max = Math.max(1, ...data.map((point) => point.revenueMinor));
  return (
    <div>
      <div
        role="img"
        aria-label={`${label}: ${data
          .map((point) => `${point.date} ${formatMinor(point.revenueMinor, currency)}`)
          .join(", ")}`}
        className="flex h-32 items-end gap-1"
      >
        {data.map((point) => (
          <div key={point.date} className="group relative flex flex-1 flex-col justify-end">
            <div
              className="w-full rounded-t bg-indigo-600/85 transition-colors group-hover:bg-indigo-700"
              style={{ height: `${Math.max(2, (point.revenueMinor / max) * 100)}%` }}
            />
            <span className="sr-only">
              {point.date}: {formatMinor(point.revenueMinor, currency)}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[10px] font-medium text-slate-400">
        <span>{data[0]?.date}</span>
        <span>{data[data.length - 1]?.date}</span>
      </div>
    </div>
  );
}
