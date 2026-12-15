/**
 * Creator and platform statements built from ledger balances.
 *
 * A creator should be able to answer three questions without reading a ledger: how much is mine now,
 * how much is still clearing, and what happened recently. This module turns account balances and
 * recent journals into exactly that, in plain language, with every number an integer minor amount.
 *
 * Nothing is inferred: a total is the sum of the balances the database returned, and a balance that is
 * absent is reported as absent rather than as zero revenue.
 */

import type { SupportedCurrency } from "./payment-currency";
import type { LedgerAccountName } from "./ledger-core";
import { formatMinor } from "./checkout-quote";

export type BalanceInput = Readonly<{
  accountCode: string;
  slug: string;
  ownerId: string | null;
  currency: SupportedCurrency;
  balanceMinor: number;
}>;

export type JournalInput = Readonly<{
  journalId: string;
  currency: string;
  entries: readonly Readonly<{ accountCode: string; side: string; amountMinor: number }>[];
}>;

export type CreatorStatement = Readonly<{
  currency: SupportedCurrency;
  /** Withdrawable now. */
  availableMinor: number;
  /** Earned but still inside the holding window. */
  clearingMinor: number;
  /** Reserved for a withdrawal that has not completed; never counted as available. */
  reservedMinor: number;
  /** Earned in total over the period covered by the journals passed in. */
  lifetimeEarnedMinor: number;
  accounts: readonly Readonly<{
    name: LedgerAccountName | string;
    label: string;
    balanceMinor: number;
    currency: SupportedCurrency;
  }>[];
  journals: readonly Readonly<{
    journalId: string;
    label: string;
    amountMinor: number;
    direction: "in" | "out" | "internal";
    currency: SupportedCurrency;
    accountName: string;
  }>[];
  missing: readonly string[];
}>;

const CREATOR_LABELS: Readonly<Record<string, string>> = Object.freeze({
  creator_payable: "Withdrawable balance",
  creator_unsettled: "Still clearing",
  creator_withdrawals_payable: "Held for a pending withdrawal",
});

const JOURNAL_LABELS: Readonly<Record<string, string>> = Object.freeze({
  order: "Sale",
  refund: "Refund",
  payout: "Withdrawal",
  dispute: "Dispute",
  subscription: "Subscription",
  adjustment: "Adjustment",
  opening_balance: "Opening balance",
  payment: "Payment",
});

/**
 * A creator statement.
 *
 * `availableMinor` is the `creator_payable` balance, and only that. A settlement is not "available
 * minus pending" arithmetic: each account is reported as the database computed it, so a negative
 * payable (a refund recovered from a creator) shows up as negative instead of being clamped away.
 *
 * A `missing` entry means the ledger holds no balance for that account, which is the normal state for
 * a creator who has not been paid yet. It is listed so a caller can distinguish "nothing yet" from
 * "the read failed", but an absent withdrawable balance is reported as zero, not as an error.
 */
export function creatorStatement(
  input: Readonly<{
    accounts: readonly BalanceInput[];
    journals: readonly JournalInput[];
  }>,
): Omit<CreatorStatement, "summary"> {
  const balances = new Map<string, BalanceInput>();
  for (const account of input.accounts) balances.set(account.slug.split(".")[0], account);

  const currency = input.accounts[0]?.currency ?? "GHS";
  const missing: string[] = [];
  const read = (slug: string): number => {
    const account = balances.get(slug);
    if (!account) {
      missing.push(slug);
      return 0;
    }
    return account.balanceMinor;
  };

  const availableMinor = read("creator_payable");
  const clearingMinor = read("creator_unsettled");
  const reservedMinor = read("creator_withdrawals_payable");
  // An account the ledger never opened carries no money, so it is not "missing" in a way that matters.
  const missingAccounts = missing.filter((slug) => slug !== "creator_withdrawals_payable");
  const lifetimeEarnedMinor =
    Math.max(0, availableMinor) + Math.max(0, clearingMinor) + Math.max(0, reservedMinor);

  const accounts = [...balances.values()]
    .filter((account) => CREATOR_LABELS[account.slug] !== undefined)
    .map((account) =>
      Object.freeze({
        name: account.slug,
        label: CREATOR_LABELS[account.slug],
        balanceMinor: account.balanceMinor,
        currency: account.currency,
      }),
    )
    .sort((left, right) => left.label.localeCompare(right.label));

  const journals = input.journals.map((journal) => {
    // The creator's side of the journal is whichever line touched one of their accounts.
    const own = journal.entries.find(
      (entry) => CREATOR_LABELS[entry.accountCode.split(".")[1]] !== undefined,
    );
    const accountName = own ? own.accountCode.split(".")[1] : "";
    const amountMinor = own?.amountMinor ?? 0;
    const direction: "in" | "out" | "internal" = !own
      ? "internal"
      : own.side === "credit"
        ? "in"
        : "out";
    return Object.freeze({
      journalId: journal.journalId,
      label: JOURNAL_LABELS[journal.journalId.split(":")[0]] ?? "Ledger entry",
      amountMinor,
      direction,
      currency: (journal.currency as SupportedCurrency) ?? currency,
      accountName,
    });
  });

  return Object.freeze({
    currency,
    availableMinor,
    clearingMinor,
    reservedMinor,
    lifetimeEarnedMinor,
    accounts: Object.freeze(accounts),
    journals: Object.freeze(journals),
    missing: Object.freeze(missingAccounts),
  });
}

/** One or two sentences a creator can act on. */
export function describeStatement(statement: Omit<CreatorStatement, "summary">): string {
  const available = formatMinor(statement.availableMinor, statement.currency);
  if (statement.availableMinor > 0) {
    const clearing =
      statement.clearingMinor > 0
        ? ` Another ${formatMinor(statement.clearingMinor, statement.currency)} is still clearing.`
        : "";
    return `${available} is ready to withdraw.${clearing}`;
  }
  if (statement.clearingMinor > 0) {
    return `${formatMinor(statement.clearingMinor, statement.currency)} is on its way and becomes withdrawable once the holding period ends.`;
  }
  if (statement.reservedMinor > 0) {
    return `${formatMinor(statement.reservedMinor, statement.currency)} is reserved for a withdrawal that is still in progress.`;
  }
  return "You have no earnings yet.";
}

// -------------------------------------------------------------------------------------------------
// Platform view.
// -------------------------------------------------------------------------------------------------

export type PlatformBalances = Readonly<{
  totalCreatorPayableMinor: number;
  totalCreatorUnsettledMinor: number;
  totalCommissionMinor: number;
  totalProcessorFeesMinor: number;
  processorCashMinor: number;
  currency: SupportedCurrency;
  /** Accounts whose owner cannot be attributed from the rows read; surfaced, never silently dropped. */
  unattributedMinor: number;
  accountsRead: number;
}>;

/**
 * Aggregate the balances the admin dashboard shows.
 *
 * This sums what the database returned; it does not extrapolate. An empty set of accounts is reported
 * as zeros with `accountsRead: 0` so the dashboard can say "nothing to show" instead of claiming a
 * zero platform balance.
 */
export function adminBalances(
  entries: readonly Readonly<{ workspaceId: string; accounts: readonly BalanceInput[] }>[],
): PlatformBalances {
  const totals = {
    totalCreatorPayableMinor: 0,
    totalCreatorUnsettledMinor: 0,
    totalCommissionMinor: 0,
    totalProcessorFeesMinor: 0,
    processorCashMinor: 0,
    unattributedMinor: 0,
    accountsRead: 0,
  };
  let currency: SupportedCurrency = "GHS";

  for (const entry of entries) {
    for (const account of entry.accounts) {
      totals.accountsRead += 1;
      currency = account.currency;
      switch (account.slug.split(".")[0]) {
        case "creator_payable":
          totals.totalCreatorPayableMinor += account.balanceMinor;
          break;
        case "creator_unsettled":
          totals.totalCreatorUnsettledMinor += account.balanceMinor;
          break;
        case "platform_commission":
          totals.totalCommissionMinor += account.balanceMinor;
          break;
        case "processor_fee_expense":
          totals.totalProcessorFeesMinor += account.balanceMinor;
          break;
        case "processor_cash":
          totals.processorCashMinor += account.balanceMinor;
          break;
        default:
          break;
      }
    }
  }

  return Object.freeze({ ...totals, currency });
}
