import "@tanstack/react-start/server-only";
import { randomUUID } from "node:crypto";
import type { Journal } from "./ledger-core";
import { JournalPostError } from "./journal-errors";
import { PaymentsRepository } from "../repositories/payments.repository.server";
import {
  refundJournal,
  payoutJournal,
  rejectionJournal,
  payoutReservationJournal,
  saleJournal,
  type PayoutJournalInput,
  type RefundJournalInput,
  type SaleJournalInput,
} from "./ledger-postings";
import { adminBalances, creatorStatement, describeStatement } from "./ledger-statement";

/**
 * The ledger service: the only code that posts a journal to the database.
 *
 * Every posting is idempotent by construction. A journal id is derived from the business event
 * (`order:<order id>`, `refund:<refund id>`, `payout:<payout id>`), and the database refuses a repeated
 * journal key, so a retried webhook, a redelivered provider event or a double-click cannot post the
 * same money twice. A duplicate is reported as `already_posted`, not as a failure, and never retried
 * with a new key.
 */

export type LedgerPostOutcome = Readonly<{
  ok: boolean;
  /** True when this exact journal was already in the books. */
  alreadyPosted: boolean;
  journalId: string;
  code?: string;
}>;

export class LedgerService {
  constructor(
    private readonly repository: PaymentsRepository,
    private readonly requestId: () => string = () => randomUUID(),
  ) {}

  /**
   * Post one journal. An unbalanced journal is a bug and throws before a request is made.
   */
  async post(journal: Journal, workspaceId: string | null): Promise<LedgerPostOutcome> {
    const result = await this.repository.postJournal(journal, {
      workspaceId,
      requestId: this.requestId(),
    });
    if (result.ok) {
      return Object.freeze({ ok: true, alreadyPosted: false, journalId: journal.journalId });
    }
    if (result.code === "duplicate_journal") {
      return Object.freeze({ ok: true, alreadyPosted: true, journalId: journal.journalId });
    }
    return Object.freeze({
      ok: false,
      alreadyPosted: false,
      journalId: journal.journalId,
      ...(result.code ? { code: result.code } : {}),
    });
  }

  /** Post a sale, then insist it is in the books: a settled payment must always be recorded. */
  async postSale(input: SaleJournalInput): Promise<LedgerPostOutcome> {
    return this.postRequired(saleJournal(input), input.workspaceId);
  }

  async postRefund(input: RefundJournalInput): Promise<LedgerPostOutcome> {
    return this.postRequired(refundJournal(input), input.workspaceId);
  }

  /** Post a payout reservation: `creator_payable` → `creator_withdrawals_payable`. */
  async postReservation(input: PayoutJournalInput): Promise<LedgerPostOutcome> {
    return this.postRequired(payoutReservationJournal(input), input.workspaceId);
  }

  /** Post the settlement of a paid payout against its reservation. */
  async postPayout(input: PayoutJournalInput): Promise<LedgerPostOutcome> {
    return this.postRequired(payoutJournal(input), input.workspaceId);
  }

  /** Post the release of a failed or cancelled payout back to `creator_payable`. */
  async postRejection(
    input: PayoutJournalInput & Readonly<{ reason: string }>,
  ): Promise<LedgerPostOutcome> {
    return this.postRequired(rejectionJournal(input), input.workspaceId);
  }

  private async postRequired(
    journal: Journal,
    workspaceId: string | null,
  ): Promise<LedgerPostOutcome> {
    const outcome = await this.post(journal, workspaceId);
    if (!outcome.ok) {
      throw new JournalPostError(journal.journalId, outcome.code ?? "unavailable");
    }
    return outcome;
  }

  /** A creator's own statement: balances plus the journals that produced them. */
  async statement(workspaceId: string): Promise<
    Readonly<{
      accounts: ReturnType<typeof creatorStatement>["accounts"];
      journals: ReturnType<typeof creatorStatement>["journals"];
      summary: string;
    }>
  > {
    const [accounts, journals] = await Promise.all([
      this.repository.ledgerAccounts(workspaceId),
      this.repository.ledgerJournals(workspaceId, 50),
    ]);
    const statement = creatorStatement({ accounts, journals });
    return Object.freeze({ ...statement, summary: describeStatement(statement) });
  }
}

/** Platform-wide balances for the admin finance page. Service-role reads only. */
export function platformBalances(
  repository: PaymentsRepository,
  workspaceIds: readonly string[],
): Promise<ReturnType<typeof adminBalances>> {
  return Promise.all(
    workspaceIds.map(async (workspaceId) => ({
      workspaceId,
      accounts: await repository.ledgerAccounts(workspaceId),
    })),
  ).then((entries) => adminBalances(entries));
}
