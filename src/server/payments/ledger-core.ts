/**
 * Double-entry ledger primitives.
 *
 * Every money movement in The Scenes is described once, as a journal: a set of debit/credit lines in
 * one currency that must balance to zero. Nothing here knows about Paystack, Flutterwave, orders or
 * payouts; providers and product surfaces only decide *which* entries to post.
 *
 * Invariants enforced by this module (and re-enforced by database constraints and triggers):
 *
 *   1. A journal has at least two lines.
 *   2. A journal has exactly one currency; lines never carry a currency of their own.
 *   3. Every amount is a positive integer in the currency's minor unit. Direction comes from the
 *      side, never from the sign.
 *   4. Total debits equal total credits, exactly, to the minor unit.
 *   5. A posted journal is immutable. Mistakes are corrected with a reversal, never an edit.
 *   6. A journal identifier is deterministic per business event, so retrying a webhook or a job
 *      cannot post the same money twice.
 */

import {
  SUPPORTED_CURRENCIES,
  currencySymbol,
  normalizeCurrency,
  type SupportedCurrency,
} from "./payment-currency";

// -------------------------------------------------------------------------------------------------
// Accounts.
// -------------------------------------------------------------------------------------------------

export type LedgerAccountType =
  "asset" | "liability" | "equity" | "revenue" | "expense" | "clearing";

/**
 * What an account belongs to.
 *
 *   * `platform` — The Scenes itself (processor cash, fee income).
 *   * `creator`  — a creator workspace's earnings and withdrawals.
 *   * `customer` — a buyer's refundable card balance.
 *   * `processor`— clearing accounts owned by one payment processor.
 */
export type LedgerOwnerKind = "platform" | "creator" | "customer" | "processor";

export type LedgerEntrySide = "debit" | "credit";

export type LedgerAccountRef = Readonly<{
  type: LedgerAccountType;
  /** Stable account slug, e.g. `processor_cash`, `creator_payable`, `customer_refunds`. */
  slug: string;
  ownerKind: LedgerOwnerKind;
  /** Null for platform/processor accounts; a workspace or profile id for creator/customer accounts. */
  ownerId: string | null;
  currency: SupportedCurrency;
}>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Canonical account code, e.g. `asset.processor_cash.paystack.::₵` or
 * `liability.creator_payable.workspace.<uuid>:₵`.
 *
 * The code is the database uniqueness key, so it must contain everything that separates one account
 * balance from another: type, slug, owner and currency.
 */
export function ledgerAccountCode(ref: LedgerAccountRef): string {
  const owner = ref.ownerId === null ? "" : `.${ref.ownerId}`;
  return `${ref.type}.${ref.slug}.${ref.ownerKind}${owner}:${currencySymbol(ref.currency)}`;
}

/** Parses a canonical account code back into its parts; null when it is not canonical. */
export function parseLedgerAccountCode(code: string): LedgerAccountRef | null {
  const match =
    /^([a-z_]+)\.([a-z0-9_.]+)\.(platform|creator|customer|processor)(?:\.([^:]+))?:(\S+)$/.exec(
      code,
    );
  if (!match) return null;
  const [, type, slug, ownerKind, ownerId, symbol] = match;
  const currency = SUPPORTED_CURRENCIES.find((candidate) => currencySymbol(candidate) === symbol);
  if (!currency) return null;
  if (!ACCOUNT_TYPES.includes(type as LedgerAccountType)) return null;
  if ((ownerKind === "creator" || ownerKind === "customer") && !isUuid(ownerId)) return null;
  if ((ownerKind === "platform" || ownerKind === "processor") && ownerId !== undefined) return null;
  const account = Object.freeze({
    type: type as LedgerAccountType,
    slug,
    ownerKind: ownerKind as LedgerOwnerKind,
    ownerId: ownerId ?? null,
    currency,
  });
  // Reject a code the encoder would not produce, so parsing can never yield a second alias.
  return ledgerAccountCode(account) === code ? account : null;
}

const ACCOUNT_TYPES: readonly LedgerAccountType[] = [
  "asset",
  "liability",
  "equity",
  "revenue",
  "expense",
  "clearing",
];

// -------------------------------------------------------------------------------------------------
// The chart of accounts.
// -------------------------------------------------------------------------------------------------

export type LedgerAccountName =
  | "processor_cash"
  | "creator_payable"
  | "creator_unsettled"
  | "creator_withdrawals_payable"
  | "platform_commission"
  | "platform_processing_revenue"
  | "platform_momo_bearer_fee"
  | "customer_sales_tax_payable"
  | "customer_refunds_payable"
  | "customer_chargeback"
  | "customer_unprocessed_payments"
  | "processor_fee_expense"
  | "processor_split_expense";

type AccountDefinition = Readonly<{
  name: LedgerAccountName;
  type: LedgerAccountType;
  ownerKind: LedgerOwnerKind;
  /** `positive` normal balance as seen on a statement: assets/expenses are `debit`. */
  normalBalance: LedgerEntrySide;
  description: string;
}>;

/**
 * The platform chart of accounts.
 *
 * Names follow the settlement vocabulary of the payments industry (Paystack Split, Whop, Podia) so an
 * accountant can map them to a processor statement without translation.
 */
export const CHART_OF_ACCOUNTS: Readonly<Record<LedgerAccountName, AccountDefinition>> =
  Object.freeze({
    processor_cash: {
      name: "processor_cash",
      type: "asset",
      ownerKind: "processor",
      normalBalance: "debit",
      description:
        "Money sitting with the processor on the platform's behalf: collected but not yet settled, or held for creator withdrawals.",
    },
    creator_payable: {
      name: "creator_payable",
      type: "liability",
      ownerKind: "creator",
      normalBalance: "credit",
      description:
        "Settled creator earnings available for withdrawal (platform-managed settlement).",
    },
    creator_unsettled: {
      name: "creator_unsettled",
      type: "liability",
      ownerKind: "creator",
      normalBalance: "credit",
      description:
        "Creator earnings that are earned but still inside the holding window and therefore not yet withdrawable.",
    },
    creator_withdrawals_payable: {
      name: "creator_withdrawals_payable",
      type: "liability",
      ownerKind: "creator",
      normalBalance: "credit",
      description:
        "Withdrawals reserved for a creator whose payout instruction failed or was rejected. An admin reissues or releases it; it is never withdrawn twice.",
    },
    platform_commission: {
      name: "platform_commission",
      type: "revenue",
      ownerKind: "platform",
      normalBalance: "credit",
      description: "The Scenes' commission on a sale (percentage and/or fixed amount).",
    },
    platform_processing_revenue: {
      name: "platform_processing_revenue",
      type: "revenue",
      ownerKind: "platform",
      normalBalance: "credit",
      description:
        "The margin created when a disclosed customer-paid processing fee exceeds what the processor took.",
    },
    platform_momo_bearer_fee: {
      name: "platform_momo_bearer_fee",
      type: "revenue",
      ownerKind: "platform",
      normalBalance: "credit",
      description:
        "Covers the processor fee a Mobile Money channel charges the merchant, where the processor does not let the payer bear it. Only used when the provider documents the behaviour for that channel.",
    },
    customer_sales_tax_payable: {
      name: "customer_sales_tax_payable",
      type: "liability",
      ownerKind: "customer",
      normalBalance: "credit",
      description:
        "Tax collected from the buyer but not remitted (Ghana VAT, E-levy where applicable). Empty until a jurisdiction is enabled with a published rate.",
    },
    customer_refunds_payable: {
      name: "customer_refunds_payable",
      type: "liability",
      ownerKind: "customer",
      normalBalance: "credit",
      description: "Refundable balance held in the processor account for a buyer after a refund.",
    },
    customer_chargeback: {
      name: "customer_chargeback",
      type: "asset",
      ownerKind: "customer",
      normalBalance: "debit",
      description: "Disputed amount the processor has debited and not yet resolved.",
    },
    customer_unprocessed_payments: {
      name: "customer_unprocessed_payments",
      type: "liability",
      ownerKind: "customer",
      normalBalance: "credit",
      description:
        "A verified payment that could not be matched to an order. Held so nothing is silently kept, and surfaced for reconciliation.",
    },
    processor_fee_expense: {
      name: "processor_fee_expense",
      type: "expense",
      ownerKind: "processor",
      normalBalance: "debit",
      description: "The processor's charge on a payment, recognised when it is incurred.",
    },
    processor_split_expense: {
      name: "processor_split_expense",
      type: "expense",
      ownerKind: "processor",
      normalBalance: "debit",
      description:
        "A settled direct split: the processor has already sent this part of the sale to the creator's own processor account.",
    },
  });

/** An account pinned to one provider (and optionally one country), used for processor-owned rows. */
export function chartAccount(
  name: LedgerAccountName,
  currency: SupportedCurrency,
  owner?: { provider?: string; ownerId?: string | null },
): LedgerAccountRef {
  const definition = CHART_OF_ACCOUNTS[name];
  const providerSuffix =
    definition.ownerKind === "processor" && owner?.provider ? `.${owner.provider}` : "";
  return Object.freeze({
    type: definition.type,
    slug: `${definition.name}${providerSuffix}`,
    ownerKind: definition.ownerKind,
    ownerId:
      definition.ownerKind === "platform" || definition.ownerKind === "processor"
        ? null
        : (owner?.ownerId ?? null),
    currency,
  });
}

// -------------------------------------------------------------------------------------------------
// Entries and journals.
// -------------------------------------------------------------------------------------------------

export type LedgerEntry = Readonly<{
  account: LedgerAccountRef;
  side: LedgerEntrySide;
  amountMinor: number;
  memo?: string;
}>;

export type JournalSourceKind =
  | "order"
  | "payout"
  | "refund"
  | "dispute"
  | "subscription"
  | "adjustment"
  | "opening_balance"
  | "payment";

const SOURCE_KINDS: readonly JournalSourceKind[] = [
  "order",
  "payout",
  "refund",
  "dispute",
  "subscription",
  "adjustment",
  "opening_balance",
  "payment",
];

export type Journal = Readonly<{
  /** Deterministic id: `${sourceKind}:${sourceId}:${suffix}`. Repeated posting is a no-op. */
  journalId: string;
  sourceKind: JournalSourceKind;
  sourceId: string;
  currency: SupportedCurrency;
  entries: readonly LedgerEntry[];
  postedAt: string;
}>;

export class LedgerError extends Error {
  constructor(
    readonly code:
      | "unbalanced"
      | "single_line"
      | "invalid_amount"
      | "currency_mismatch"
      | "invalid_journal_id"
      | "lowercase_currency",
    message: string,
  ) {
    super(message);
    this.name = "LedgerError";
  }
}

export function debit(account: LedgerAccountRef, amountMinor: number, memo?: string): LedgerEntry {
  return Object.freeze({ account, side: "debit", amountMinor, ...(memo ? { memo } : {}) });
}

export function credit(account: LedgerAccountRef, amountMinor: number, memo?: string): LedgerEntry {
  return Object.freeze({ account, side: "credit", amountMinor, ...(memo ? { memo } : {}) });
}

/** Total of one side, ignoring any validation error so callers can inspect both sides. */
export function sumSide(entries: readonly LedgerEntry[], side: LedgerEntrySide): number {
  return entries.reduce(
    (total, entry) => (entry.side === side ? total + entry.amountMinor : total),
    0,
  );
}

/**
 * Build a journal and validate every invariant that does not need the database.
 *
 * Zero-amount entries are rejected rather than silently dropped: a zero line almost always means a
 * caller computed a fee or a split that should have been handled by a different code path, and
 * dropping it would hide that bug.
 */
export function buildJournal(input: {
  journalId: string;
  sourceKind: JournalSourceKind;
  sourceId: string;
  currency: string;
  entries: readonly LedgerEntry[];
}): Journal {
  const currency = normalizeCurrency(input.currency);
  if (!currency) {
    throw new LedgerError("lowercase_currency", "journal currency is not a supported currency");
  }
  if (!/^[a-z_]+:[^\s:]+(:[a-z0-9_]+)?$/.test(input.journalId)) {
    throw new LedgerError(
      "invalid_journal_id",
      `journal id must be ${"<sourceKind>:<sourceId>[:<suffix>]"}`,
    );
  }
  if (!SOURCE_KINDS.includes(input.sourceKind)) {
    throw new LedgerError("invalid_journal_id", "unknown journal source kind");
  }
  if (input.entries.length < 2) {
    throw new LedgerError("single_line", "a journal needs at least two lines");
  }

  for (const entry of input.entries) {
    if (!Number.isInteger(entry.amountMinor) || entry.amountMinor <= 0) {
      throw new LedgerError(
        "invalid_amount",
        "every ledger amount must be a positive integer in minor units",
      );
    }
    if (entry.account.currency !== currency) {
      throw new LedgerError("currency_mismatch", "every line in a journal must share its currency");
    }
    if (!ledgerAccountCodeLooksCanonical(entry.account)) {
      throw new LedgerError("currency_mismatch", "ledger account reference is incomplete");
    }
  }

  const debits = sumSide(input.entries, "debit");
  const credits = sumSide(input.entries, "credit");
  if (debits !== credits) {
    throw new LedgerError(
      "unbalanced",
      `journal ${input.journalId} is unbalanced: debits ${debits} vs credits ${credits}`,
    );
  }

  return Object.freeze({
    journalId: input.journalId,
    sourceKind: input.sourceKind,
    sourceId: input.sourceId,
    currency,
    entries: Object.freeze([...input.entries]),
    postedAt: new Date().toISOString(),
  });
}

function ledgerAccountCodeLooksCanonical(ref: LedgerAccountRef): boolean {
  // Provider-suffixed processor accounts look like `processor_cash.paystack`; the base name before
  // the first dot is still a chart row. Anything else must resolve to a chart row of the same type.
  const baseName = ref.slug.split(".")[0] as LedgerAccountName;
  const definition = CHART_OF_ACCOUNTS[baseName];
  if (!definition) return false;
  if (definition.type !== ref.type) return false;
  if (definition.ownerKind !== ref.ownerKind) return false;
  if (ref.ownerKind === "creator" || ref.ownerKind === "customer") return isUuid(ref.ownerId);
  return ref.ownerId === null;
}

/**
 * The reversal of a journal. A reversal is a new journal with the sides swapped; the original is never
 * changed. This is the only correction mechanism the ledger allows.
 */
export function reverseJournal(journal: Journal, reason: string): Journal {
  return buildJournal({
    journalId: `${journal.sourceKind}:${journal.sourceId}:reversal`,
    sourceKind: journal.sourceKind,
    sourceId: journal.sourceId,
    currency: journal.currency,
    entries: journal.entries.map((entry) =>
      Object.freeze({
        account: entry.account,
        side: entry.side === "debit" ? ("credit" as const) : ("debit" as const),
        amountMinor: entry.amountMinor,
        memo: reason,
      }),
    ),
  });
}

/** Collapse a journal into a per-account delta, signed so a positive value increases the balance. */
export function accountDeltas(journal: Journal): Map<string, number> {
  const deltas = new Map<string, number>();
  for (const entry of journal.entries) {
    const definition = CHART_OF_ACCOUNTS[entry.account.slug.split(".")[0] as LedgerAccountName];
    const sign = definition
      ? entry.side === definition.normalBalance
        ? 1
        : -1
      : entry.side === "debit"
        ? 1
        : -1;
    const code = ledgerAccountCode(entry.account);
    deltas.set(code, (deltas.get(code) ?? 0) + sign * entry.amountMinor);
  }
  return deltas;
}
