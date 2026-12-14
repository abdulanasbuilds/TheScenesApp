import { useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  Banknote,
  Building2,
  History,
  Landmark,
  Smartphone,
  Wallet,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Stat } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import {
  formatMinor,
  MINIMUM_WITHDRAWAL_MINOR,
  parseMoneyToMinor,
  pendingWithdrawalsTotal,
  totalsByType,
} from "./domain";
import { useCommerce } from "./store";
import { InlineError, PanelHeading, WithdrawalStatusBadge } from "./ui";

const methodLabels = {
  bank: "Bank transfer",
  "mobile-money": "Mobile money",
  paypal: "PayPal",
} as const;

export function PayoutsPanel() {
  const {
    state,
    balanceMinor,
    savePayoutAccount,
    requestWithdrawal,
    advanceWithdrawal,
    rejectWithdrawal,
  } = useCommerce();
  const { toast } = useToast();
  const [account, setAccount] = useState({
    holder: state.payoutAccount?.holder ?? "",
    method: state.payoutAccount?.method ?? ("mobile-money" as const),
    destination: state.payoutAccount?.destination ?? "",
  });
  const [accountError, setAccountError] = useState("");
  const [amount, setAmount] = useState(String(Math.max(balanceMinor, 0) / 100));
  const [withdrawError, setWithdrawError] = useState("");

  const pending = pendingWithdrawalsTotal(state.withdrawals);
  const paidOut = totalsByType(state.ledger).payout;
  const lifetimeSales = totalsByType(state.ledger).sale;
  const sortedLedger = [...state.ledger].sort((a, b) => (a.at < b.at ? -1 : 1));
  const ledgerRows = sortedLedger
    .map((entry, index) => ({
      entry,
      balance: sortedLedger.slice(0, index + 1).reduce((sum, item) => sum + item.amountMinor, 0),
    }))
    .reverse();

  const saveAccount = (event: FormEvent) => {
    event.preventDefault();
    if (!account.holder.trim()) return setAccountError("Enter the account holder's name.");
    if (!account.destination.trim()) return setAccountError("Enter the account destination.");
    savePayoutAccount({ ...account });
    setAccountError("");
    toast("Payout account saved", "Stored locally in this sandbox workspace.");
  };

  const submitWithdrawal = (event: FormEvent) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount);
    if (minor === null) return setWithdrawError("Enter an amount to withdraw.");
    const message = requestWithdrawal(minor);
    if (message) return setWithdrawError(message);
    setWithdrawError("");
    setAmount("");
    toast(
      "Withdrawal requested",
      "Move it to processing and then paid to complete the sandbox payout.",
    );
  };

  return (
    <div className="space-y-6">
      <PanelHeading
        title="Earnings and withdrawals"
        description="A signed ledger: sales add to the balance, affiliate commission and refunds subtract, and every payout is a traceable transaction."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Available balance"
          value={formatMinor(balanceMinor)}
          hint="Accrued net after fees, refunds and payouts"
        />
        <Stat label="Lifetime sales" value={formatMinor(lifetimeSales)} hint="Creator share" />
        <Stat label="Pending payouts" value={formatMinor(pending)} hint="Requested or processing" />
        <Stat
          label="Paid out"
          value={formatMinor(-paidOut)}
          hint={`${state.withdrawals.length} withdrawals`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Landmark className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Payout account
          </h3>
          {state.payoutAccount ? (
            <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              Paying to {state.payoutAccount.holder} · {methodLabels[state.payoutAccount.method]} ·{" "}
              {state.payoutAccount.destination}
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-600">
              Add where payouts should land before requesting a withdrawal.
            </p>
          )}
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={saveAccount} noValidate>
            <Field label="Account holder" htmlFor="payout-holder" required>
              <Input
                id="payout-holder"
                value={account.holder}
                onChange={(event) => setAccount({ ...account, holder: event.target.value })}
                placeholder="Name on the account"
              />
            </Field>
            <Field label="Method" htmlFor="payout-method">
              <Select
                id="payout-method"
                value={account.method}
                onChange={(event) =>
                  setAccount({
                    ...account,
                    method: event.target.value as typeof account.method,
                  })
                }
              >
                <option value="mobile-money">Mobile money</option>
                <option value="bank">Bank transfer</option>
                <option value="paypal">PayPal</option>
              </Select>
            </Field>
            <Field
              label="Destination"
              htmlFor="payout-destination"
              required
              className="sm:col-span-2"
              hint="A phone number, account number or PayPal email. Stored locally only."
            >
              <Input
                id="payout-destination"
                value={account.destination}
                onChange={(event) => setAccount({ ...account, destination: event.target.value })}
                placeholder="024 000 0000"
              />
            </Field>
            {accountError ? (
              <div className="sm:col-span-2">
                <InlineError>{accountError}</InlineError>
              </div>
            ) : null}
            <div className="sm:col-span-2">
              <Button type="submit" size="sm">
                <Building2 className="h-4 w-4" /> Save payout account
              </Button>
            </div>
          </form>
        </Card>

        <Card className="p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <ArrowDownToLine className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Withdraw
          </h3>
          <p className="mt-2 text-sm text-slate-600">
            Minimum {formatMinor(MINIMUM_WITHDRAWAL_MINOR)}. Available now:{" "}
            <strong>{formatMinor(balanceMinor)}</strong>.
          </p>
          <form className="mt-4 space-y-3" onSubmit={submitWithdrawal} noValidate>
            <Field label="Amount (GH₵)" htmlFor="withdraw-amount" required>
              <Input
                id="withdraw-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="50"
              />
            </Field>
            {withdrawError ? <InlineError>{withdrawError}</InlineError> : null}
            <Button type="submit" disabled={balanceMinor < MINIMUM_WITHDRAWAL_MINOR}>
              <Wallet className="h-4 w-4" /> Request withdrawal
            </Button>
          </form>
          <p className="mt-3 text-xs leading-5 text-slate-500">
            Sandbox payouts move through requested → processing → paid. Rejecting a payout credits
            the amount back to your available balance.
          </p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <Banknote className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Withdrawal history
          </h3>
        </div>
        {state.withdrawals.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Smartphone className="h-5 w-5" />}
              title="No withdrawals yet"
              description="Once you have a balance above the minimum and a payout account, request your first withdrawal here."
              compact
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5">Amount</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Requested</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.withdrawals.map((withdrawal) => (
                  <tr key={withdrawal.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-900">
                      {withdrawal.reference}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatMinor(withdrawal.amountMinor)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {methodLabels[withdrawal.method]}
                      <p className="text-xs text-slate-500">{withdrawal.destination}</p>
                    </td>
                    <td className="px-4 py-3">
                      <WithdrawalStatusBadge status={withdrawal.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatDate(withdrawal.requestedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {withdrawal.status === "requested" || withdrawal.status === "processing" ? (
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              advanceWithdrawal(withdrawal.id);
                              toast(
                                withdrawal.status === "requested"
                                  ? "Payout marked processing"
                                  : "Payout marked paid",
                              );
                            }}
                          >
                            {withdrawal.status === "requested" ? "Process" : "Mark paid"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              rejectWithdrawal(withdrawal.id);
                              toast("Payout rejected", "The amount is back in your balance.");
                            }}
                          >
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Closed</span>
                      )}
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
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-950">
            <History className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Transaction history
          </h3>
        </div>
        {state.ledger.length === 0 ? (
          <p className="px-4 py-5 text-sm text-slate-600">No ledger entries yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerRows.map(({ entry, balance }) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-3 text-slate-600">{formatDate(entry.at)}</td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          entry.type === "sale"
                            ? "green"
                            : entry.type === "payout"
                              ? "indigo"
                              : entry.type === "refund" || entry.type === "affiliate"
                                ? "amber"
                                : "slate"
                        }
                      >
                        {entry.type === "sale"
                          ? "Sale"
                          : entry.type === "payout"
                            ? "Payout"
                            : entry.type === "refund"
                              ? "Refund"
                              : entry.type === "affiliate"
                                ? "Affiliate"
                                : "Adjustment"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{entry.description}</td>
                    <td
                      className={`px-4 py-3 text-right font-semibold ${
                        entry.amountMinor >= 0 ? "text-emerald-700" : "text-slate-900"
                      }`}
                    >
                      {entry.amountMinor >= 0 ? "+" : ""}
                      {formatMinor(entry.amountMinor)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600">{formatMinor(balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
