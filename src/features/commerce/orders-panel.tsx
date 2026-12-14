import { useState, type FormEvent } from "react";
import { ReceiptText, RotateCcw } from "lucide-react";
import {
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
import type { Order } from "./contracts";
import {
  formatMinor,
  parseMoneyToMinor,
  paidOrders,
  refundableMinor,
  summariseSales,
} from "./domain";
import { useCommerce } from "./store";
import { InlineError, OrderStatusBadge, PanelHeading } from "./ui";

export function OrdersPanel() {
  const { state, refundOrder } = useCommerce();
  const { toast } = useToast();
  const [target, setTarget] = useState<Order | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const orders = paidOrders(state.orders);
  const summary = summariseSales(state.orders, state.refunds);

  const open = (order: Order) => {
    setTarget(order);
    setAmount(String(refundableMinor(order) / 100));
    setReason("");
    setError("");
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;
    const minor = parseMoneyToMinor(amount);
    if (minor === null) return setError("Enter a refund amount.");
    const message = refundOrder(target.id, minor, reason);
    if (message) return setError(message);
    toast("Refund recorded", `${formatMinor(minor)} returned in the sandbox ledger.`);
    setTarget(null);
  };

  return (
    <div className="space-y-6">
      <PanelHeading
        title="Orders and refunds"
        description="Every sandbox purchase, what the creator earned after the platform fee and affiliate commission, and refunds that reverse the right share of net."
      />

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Orders" value={String(summary.orderCount)} />
        <Stat label="Gross" value={formatMinor(summary.grossMinor)} />
        <Stat label="Refunded" value={formatMinor(summary.refundedMinor)} />
        <Stat
          label="Refund rate"
          value={`${(summary.refundRate * 100).toFixed(1)}%`}
          hint="Refunded ÷ gross"
        />
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <ReceiptText className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Order history
          </h3>
          <span className="text-xs text-slate-500">{orders.length} paid orders</span>
        </div>
        {orders.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<ReceiptText className="h-5 w-5" />}
              title="No orders yet"
              description="Publish a product, open its marketplace page and complete the sandbox checkout. The order, earnings and customer record appear here instantly."
              compact
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Order</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Item</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Your net</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Refund</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {order.reference}
                      </p>
                      <p className="text-xs text-slate-500">{formatDate(order.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{order.customerName}</p>
                      <p className="text-xs text-slate-500">{order.customerEmail}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-700">{order.lines[0]?.title}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {order.couponCode ? <Badge tone="amber">{order.couponCode}</Badge> : null}
                        {order.affiliateCode ? (
                          <Badge tone="outline">{order.affiliateCode}</Badge>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-900">
                      {formatMinor(order.totalMinor)}
                      {order.discountMinor ? (
                        <p className="text-[11px] font-normal text-emerald-700">
                          −{formatMinor(order.discountMinor)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {formatMinor(order.netMinor)}
                    </td>
                    <td className="px-4 py-3">
                      <OrderStatusBadge status={order.status} />
                      {order.refundedMinor ? (
                        <p className="mt-1 text-[11px] text-slate-500">
                          {formatMinor(order.refundedMinor)} refunded
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={refundableMinor(order) === 0}
                        onClick={() => open(order)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Refund
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="font-display text-base font-bold text-slate-950">Refund log</h3>
        </div>
        {state.refunds.length === 0 ? (
          <p className="px-4 py-5 text-sm text-slate-600">No refunds recorded.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {state.refunds.map((refund) => {
              const order = state.orders.find((item) => item.id === refund.orderId);
              return (
                <li
                  key={refund.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {formatMinor(refund.amountMinor)} · {order?.reference ?? refund.orderId}
                    </p>
                    <p className="text-xs text-slate-500">
                      {refund.reason} · {formatDate(refund.createdAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <Badge tone="green">Approved</Badge>
                    <p className="mt-1 text-[11px] text-slate-500">
                      net reversal {formatMinor(refund.netReversalMinor)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Modal
        open={Boolean(target)}
        onOpenChange={(next) => {
          if (!next) setTarget(null);
        }}
        title="Record a refund"
        description={
          target
            ? `Order ${target.reference} · ${formatMinor(refundableMinor(target))} still refundable.`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="refund-form">
              <RotateCcw className="h-4 w-4" /> Record refund
            </Button>
          </>
        }
      >
        <form id="refund-form" className="space-y-4" onSubmit={submit} noValidate>
          <Field label="Amount (GH₵)" htmlFor="refund-amount" required>
            <Input
              id="refund-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Reason" htmlFor="refund-reason" hint="Kept on the refund record.">
            <Textarea
              id="refund-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. Buyer requested a refund within the guarantee window."
            />
          </Field>
          {error ? <InlineError>{error}</InlineError> : null}
        </form>
      </Modal>
    </div>
  );
}
