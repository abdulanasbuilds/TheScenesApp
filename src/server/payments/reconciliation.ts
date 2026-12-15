/**
 * Reconciliation: compare what the ledger believes with what the processor reports.
 *
 * Two independent sources of truth exist for every payment: our journals and the processor's
 * statement. They drift for ordinary reasons (a webhook that never arrived, a settled transfer we
 * marked pending, a fee change) and for bad ones (a forged event, a double posting). The reconciliation
 * engine classifies the drift instead of hiding it and never adjusts the ledger by itself: an admin
 * approves a correction, which is then posted as a journal.
 *
 * All amounts are integer minor units and every comparison is exact. A missing provider record is not
 * the same as a zero record, so presence is modelled explicitly.
 */

import type { SupportedCurrency } from "./payment-currency";
import type { PaymentProviderId } from "./payment-capabilities";

export type SettlementRecord = Readonly<{
  /** Reference the processor knows, e.g. `TSC-…`. */
  reference: string;
  amountMinor: number;
  currency: SupportedCurrency;
  /** What the processor says it kept. */
  processorFeeMinor: number;
  state: "success" | "pending" | "failed" | "reversed";
}>;

export type LedgerRecord = Readonly<{
  reference: string;
  amountMinor: number;
  currency: SupportedCurrency;
  processorFeeMinor: number;
  state: "settled" | "pending" | "failed" | "reversed";
}>;

export type VarianceKind =
  | "missing_in_ledger"
  | "missing_at_processor"
  | "amount_mismatch"
  | "fee_mismatch"
  | "currency_mismatch"
  | "state_mismatch"
  | "duplicate_in_ledger";

export type Variance = Readonly<{
  kind: VarianceKind;
  reference: string;
  /** Signed difference in minor units where it makes sense; zero otherwise. */
  differenceMinor: number;
  explanation: string;
  /** Whether the platform may correct this with a journal, or must query the provider first. */
  correctiveAction: "post_journal" | "query_provider" | "manual_review";
}>;

export type ReconciliationReport = Readonly<{
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  window: Readonly<{ from: string; to: string }>;
  counts: Readonly<{
    processorRecords: number;
    ledgerRecords: number;
    matched: number;
    variances: number;
  }>;
  totals: Readonly<{
    processorMinor: number;
    ledgerMinor: number;
    differenceMinor: number;
  }>;
  variances: readonly Variance[];
  /** True only when both sides agree line by line. Never "true because nothing was checked". */
  balanced: boolean;
  generatedAt: string;
}>;

/**
 * Compare two record sets by reference.
 *
 * Duplicate ledger entries for one reference are reported as a variance rather than summed, because a
 * duplicate posting is exactly the failure this check exists to catch.
 */
export function reconcileRecords(input: {
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  window: Readonly<{ from: string; to: string }>;
  processor: readonly SettlementRecord[];
  ledger: readonly LedgerRecord[];
  now?: Date;
}): ReconciliationReport {
  const processorByRef = new Map<string, SettlementRecord>();
  for (const record of input.processor) {
    if (record.currency !== input.currency) continue;
    processorByRef.set(record.reference, record);
  }

  const ledgerByRef = new Map<string, LedgerRecord[]>();
  for (const record of input.ledger) {
    if (record.currency !== input.currency) continue;
    const list = ledgerByRef.get(record.reference) ?? [];
    list.push(record);
    ledgerByRef.set(record.reference, list);
  }

  const variances: Variance[] = [];
  let matched = 0;
  let processorMinor = 0;
  let ledgerMinor = 0;

  for (const record of processorByRef.values()) {
    if (record.state === "success") processorMinor += record.amountMinor;
  }
  for (const list of ledgerByRef.values()) {
    for (const record of list) {
      if (record.state === "settled") ledgerMinor += record.amountMinor;
    }
  }

  for (const [reference, entries] of ledgerByRef) {
    if (entries.length > 1) {
      variances.push(
        variance(
          "duplicate_in_ledger",
          reference,
          0,
          `${entries.length} ledger entries claim reference ${reference}; exactly one payment can exist.`,
          "manual_review",
        ),
      );
      continue;
    }
    const ledgerEntry = entries[0];
    const processorEntry = processorByRef.get(reference);
    if (!processorEntry) {
      variances.push(
        variance(
          "missing_at_processor",
          reference,
          0,
          `The ledger recorded ${reference} but the processor reports no such payment.`,
          "query_provider",
        ),
      );
      continue;
    }
    const entryVariances = compareEntry(reference, processorEntry, ledgerEntry);
    if (entryVariances.length === 0) {
      matched += 1;
    } else {
      variances.push(...entryVariances);
    }
  }

  for (const [reference, processorEntry] of processorByRef) {
    if (!ledgerByRef.has(reference)) {
      variances.push(
        variance(
          "missing_in_ledger",
          reference,
          processorEntry.state === "success" ? processorEntry.amountMinor : 0,
          `The processor holds a payment ${reference} that the ledger does not know about.`,
          "post_journal",
        ),
      );
    }
  }

  const differenceMinor = processorMinor - ledgerMinor;
  if (differenceMinor !== 0 && variances.length === 0) {
    // Totals that disagree without a per-record variance mean the records were filtered differently.
    variances.push(
      variance(
        "amount_mismatch",
        "*",
        differenceMinor,
        "The totals disagree without a matching per-payment variance; check the window boundaries.",
        "manual_review",
      ),
    );
  }

  return Object.freeze({
    provider: input.provider,
    currency: input.currency,
    window: input.window,
    counts: Object.freeze({
      processorRecords: processorByRef.size,
      ledgerRecords: input.ledger.length,
      matched,
      variances: variances.length,
    }),
    totals: Object.freeze({ processorMinor, ledgerMinor, differenceMinor }),
    variances: Object.freeze(variances),
    balanced:
      variances.length === 0 &&
      (processorByRef.size > 0 || ledgerByRef.size > 0 || input.processor.length > 0),
    generatedAt: (input.now ?? new Date()).toISOString(),
  });
}

function compareEntry(
  reference: string,
  processor: SettlementRecord,
  ledger: LedgerRecord,
): Variance[] {
  const differences: Variance[] = [];
  if (processor.currency !== ledger.currency) {
    differences.push(
      variance(
        "currency_mismatch",
        reference,
        0,
        `The processor says ${processor.currency}, the ledger says ${ledger.currency}.`,
        "manual_review",
      ),
    );
  }
  if (processor.amountMinor !== ledger.amountMinor) {
    differences.push(
      variance(
        "amount_mismatch",
        reference,
        processor.amountMinor - ledger.amountMinor,
        `The processor collected ${processor.amountMinor}, the ledger recorded ${ledger.amountMinor}.`,
        "query_provider",
      ),
    );
  }
  if (processor.processorFeeMinor !== ledger.processorFeeMinor) {
    differences.push(
      variance(
        "fee_mismatch",
        reference,
        processor.processorFeeMinor - ledger.processorFeeMinor,
        `The processor kept ${processor.processorFeeMinor}, the ledger recorded ${ledger.processorFeeMinor}.`,
        "post_journal",
      ),
    );
  }
  const processorSettled = processor.state === "success";
  const ledgerSettled = ledger.state === "settled";
  if (processorSettled !== ledgerSettled) {
    differences.push(
      variance(
        "state_mismatch",
        reference,
        0,
        `The processor reports ${processor.state}, the ledger reports ${ledger.state}.`,
        "query_provider",
      ),
    );
  }
  return differences;
}

function variance(
  kind: VarianceKind,
  reference: string,
  differenceMinor: number,
  explanation: string,
  correctiveAction: Variance["correctiveAction"],
): Variance {
  return Object.freeze({ kind, reference, differenceMinor, explanation, correctiveAction });
}

/**
 * A worked example the admin dashboard uses as the shipped explanation of the report, and that tests
 * use as the reference behaviour.
 */
export function describeReconciliation(report: ReconciliationReport): string {
  if (report.counts.processorRecords === 0 && report.counts.ledgerRecords === 0) {
    return "No payments were made in this period, so there is nothing to compare.";
  }
  if (report.balanced) {
    return `All ${report.counts.matched} payments in this period match the ${report.provider} statement.`;
  }
  return `${report.counts.variances} difference(s) found between the ledger and ${report.provider}; ${report.counts.matched} payment(s) match.`;
}
