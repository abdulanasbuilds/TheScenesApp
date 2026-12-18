import { describe, expect, test } from "bun:test";
import {
  disputeJournal,
  disputeReversalJournal,
  disputeSettlementJournal,
  payoutJournal,
  rejectionJournal,
} from "../../src/server/payments/ledger-postings";
import {
  accountDeltas,
  ledgerAccountCode,
  sumSide,
  type Journal,
} from "../../src/server/payments/ledger-core";

/**
 * The dispute and failed-withdrawal postings.
 *
 * These journals decide who keeps money when a sale is contested or a withdrawal never arrives. The
 * assertions below are about *balances*, not entry shapes: what matters is that the creator's
 * withdrawable balance and the buyer's chargeback row end up where the business rule says they should.
 */

const CURRENCY = "GHS" as const;
const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const BUYER = "22222222-2222-4222-8222-222222222222";
const DISPUTE = "33333333-3333-4333-8333-333333333333";
const PAYOUT = "44444444-4444-4444-8444-444444444444";

function journalCodes(journal: Journal, slug: string): string[] {
  return [
    ...new Set(
      journal.entries
        .filter((entry) => entry.account.slug.split(".")[0] === slug)
        .map((entry) => ledgerAccountCode(entry.account)),
    ),
  ];
}

/**\n * The movement on a slug, in the direction that account naturally holds money: an asset grows when it\n * is debited, a liability grows when it is credited. That is what makes "the creator holds money" read\n * the same way for every account in the chart.\n */
function deltaFor(journal: Journal, slug: string): number {
  const deltas = accountDeltas(journal);
  return journalCodes(journal, slug).reduce((total, code) => total + (deltas.get(code) ?? 0), 0);
}

describe("disputes", () => {
  const base = {
    currency: CURRENCY,
    provider: "paystack" as const,
    workspaceId: WORKSPACE,
    buyerId: BUYER,
    disputeId: DISPUTE,
    orderId: null as string | null,
  };

  test("an opened dispute holds the money away from the creator", () => {
    const journal = disputeJournal({ ...base, amountMinor: 10_000 });

    expect(sumSide(journal.entries, "debit")).toBe(sumSide(journal.entries, "credit"));
    expect(deltaFor(journal, "customer_chargeback")).toBe(10_000);
    expect(deltaFor(journal, "creator_payable")).toBe(10_000);
  });

  test("a won dispute puts the hold back exactly where it started", () => {
    const hold = disputeJournal({ ...base, amountMinor: 10_000 });
    const release = disputeReversalJournal({ ...base, amountMinor: 10_000 });

    expect(deltaFor(hold, "creator_payable") + deltaFor(release, "creator_payable")).toBe(0);
    expect(deltaFor(hold, "customer_chargeback") + deltaFor(release, "customer_chargeback")).toBe(
      0,
    );
  });

  test("a lost dispute takes the money from the creator and credits the buyer", () => {
    const journal = disputeSettlementJournal({ ...base, amountMinor: 10_000 });

    expect(sumSide(journal.entries, "debit")).toBe(sumSide(journal.entries, "credit"));
    expect(journal.journalId).toBe(`dispute:${DISPUTE}:charged_back`);
    expect(deltaFor(journal, "customer_chargeback")).toBe(-10_000);
    expect(deltaFor(journal, "creator_payable")).toBe(-10_000);
  });

  test("no dispute journal moves real cash: the processor still holds it", () => {
    for (const slug of ["processor_cash", "bank"]) {
      for (const journal of [
        disputeJournal({ ...base, amountMinor: 10_000 }),
        disputeReversalJournal({ ...base, amountMinor: 10_000 }),
        disputeSettlementJournal({ ...base, amountMinor: 10_000 }),
      ]) {
        expect(journalCodes(journal, slug)).toEqual([]);
      }
    }
  });

  test("each dispute decision has its own journal id, so a replay is refused not double-posted", () => {
    const ids = new Set([
      disputeJournal({ ...base, amountMinor: 1 }).journalId,
      disputeReversalJournal({ ...base, amountMinor: 1 }).journalId,
      disputeSettlementJournal({ ...base, amountMinor: 1 }).journalId,
    ]);
    expect(ids.size).toBe(3);
  });
});

describe("failed withdrawals", () => {
  const base = {
    currency: CURRENCY,
    provider: "paystack" as const,
    workspaceId: WORKSPACE,
    buyerId: BUYER,
    payoutId: PAYOUT,
    payoutMinor: 50_000,
    feeMinor: 500,
    feeBearer: "creator" as const,
    reason: "the processor could not deliver the transfer",
  };

  test("a failed transfer returns the whole reserved amount to the creator's withdrawable balance", () => {
    const journal = rejectionJournal(base);

    expect(sumSide(journal.entries, "debit")).toBe(sumSide(journal.entries, "credit"));
    // The reservation parked the transfer plus the creator-borne fee, so both come back.
    expect(deltaFor(journal, "creator_withdrawals_payable")).toBe(-50_500);
    expect(deltaFor(journal, "creator_payable")).toBe(50_500);
  });

  test("a transfer that did not happen is not charged a fee", () => {
    const journal = rejectionJournal(base);
    expect(journalCodes(journal, "platform_commission")).toEqual([]);
  });

  test("the payout and its rejection use different journal ids", () => {
    const sent = payoutJournal(base);
    const refused = rejectionJournal(base);
    expect(sent.journalId).not.toBe(refused.journalId);
  });

  test("a zero amount is refused rather than posted as an empty journal", () => {
    expect(() => rejectionJournal({ ...base, payoutMinor: 0 })).toThrow();
  });
});
