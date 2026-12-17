import "@tanstack/react-start/server-only";
import { randomUUID } from "node:crypto";
import { getPaymentProvider } from "./payment-provider.server";
import { readPaymentConfig } from "./payment-config.server";
import type { PaymentProviderId } from "./payment-capabilities";
import type { TransferState } from "./settlement-rules";
import {
  settleVerifiedSale,
  refundSale,
  runScheduledPayout,
  type OrderSnapshot,
  type PaymentsPorts,
  type PayoutRunInput,
  type PayoutRunOutcome,
  type ProviderPort,
  type RefundOutcome,
  type SettleOutcome,
  type VerifiedPayment,
} from "./payments-orchestrator";
import { decideScheduleRun } from "./payout-schedule";
import { resolveProviderStatus } from "./payout-lifecycle";
import { readPaymentsMode } from "./payment-mode.server";
import type { PaymentsRepository } from "../repositories/payments.repository.server";
import { PaymentsRepository as Repository } from "../repositories/payments.repository.server";
import { CommerceServiceRepository } from "../repositories/commerce.repository.server";
import { LedgerService } from "./ledger-service.server";
import {
  disputeJournal,
  payoutJournal,
  rejectionJournal,
  disputeReversalJournal,
  disputeSettlementJournal,
  unmatchedPaymentJournal,
} from "./ledger-postings";
import type { SupportedCurrency } from "./payment-currency";
import { createServiceRoleClient } from "../supabase/service-client.server";
import { PublicAppError } from "../../features/shared/safe-handler";

/**
 * The production wiring for the money orchestrator.
 *
 * The orchestrator decides *what* may happen; this file only supplies *how* it reaches the database and
 * the processors. Keeping the two apart is what makes the money rules testable without a network, and
 * it keeps every "is this provider reachable in this mode" question in one place.
 *
 * Nothing here reaches a processor unless `PAYMENTS_MODE` is `test_keys`, or `live` after an explicit
 * approval. In `fixture` mode the caller is told plainly that payments are not connected, rather than
 * being shown a fake success.
 */

export type CheckoutMode = Readonly<{
  mode: "fixture" | "test_keys" | "live";
  /** True when a real processor can be called for this provider. */
  processorAvailable: boolean;
  detail: string;
}>;

/** What the checkout surface may do, in the current mode, before a buyer is asked to pay. */
export function checkoutMode(provider: PaymentProviderId): CheckoutMode {
  const mode = readPaymentsMode();
  if (mode === "fixture") {
    return Object.freeze({
      mode,
      processorAvailable: false,
      detail:
        "Payments are not connected yet, so nothing is charged and no order is created until the platform owner connects a payment provider.",
    });
  }
  const config = readPaymentConfig()[provider];
  if (config.state !== "ready") {
    return Object.freeze({
      mode,
      processorAvailable: false,
      detail: `${config.label} is not connected yet. ${config.detail}`,
    });
  }
  return Object.freeze({
    mode,
    processorAvailable: true,
    detail:
      mode === "live"
        ? "Live payments are on. Buyers are charged real money."
        : "Test payments are on. Real money is never charged in this mode.",
  });
}

function requireProcessor(provider: PaymentProviderId): void {
  const availability = checkoutMode(provider);
  if (!availability.processorAvailable) {
    throw new PublicAppError("UNAVAILABLE", availability.detail);
  }
}

function requireServiceRole(action: string) {
  const service = createServiceRoleClient();
  if (!service) {
    throw new PublicAppError(
      "UNAVAILABLE",
      `The server service-role key is needed for ${action}. Contact the platform owner.`,
    );
  }
  return service;
}

function providerPort(provider: PaymentProviderId): ProviderPort {
  const adapter = getPaymentProvider(provider);
  return {
    async refund(input) {
      const result = await adapter.refund({
        providerReference: input.providerReference,
        amountMinor: input.amountMinor,
        reason: input.reason,
      });
      return { status: result.status, providerReference: result.providerReference };
    },
    async payout(input) {
      const result = await adapter.payout({
        destination: {
          type: input.destination.type,
          name: input.destination.name,
          accountNumber: input.destination.accountNumber,
          bankCode: input.destination.bankCode,
          currency: input.destination.currency,
        },
        amountMinor: input.amountMinor,
        currency: input.currency,
        reason: input.reason,
        reference: input.reference,
      });
      return { providerReference: result.providerReference, status: result.status };
    },
    async transferStatus(reference) {
      const result = await adapter.transferStatus(reference);
      return { providerReference: result.providerReference, status: result.status };
    },
  };
}

function toPort(result: { ok: boolean; reason?: string }): { ok: boolean; code?: string } {
  if (result.ok) return { ok: true };
  return { ok: false, ...(result.reason ? { code: result.reason } : {}) };
}

export type Ports = Readonly<{
  ports: PaymentsPorts;
  payments: PaymentsRepository;
}>;

/**
 * Bind the orchestrator to the database. The database is the judge of duplicates: a repeated
 * fulfilment, journal or payout window comes back as a refusal, never as a second record.
 */
export function createPorts(
  client: NonNullable<ReturnType<typeof createServiceRoleClient>>,
  requestId: () => string = () => randomUUID(),
): Ports {
  const payments = new Repository(client);
  const commerce = new CommerceServiceRepository(client);
  const ledger = new LedgerService(payments, requestId);

  const ports: PaymentsPorts = {
    ledger: {
      async postJournal(journal, workspaceId) {
        const outcome = await ledger.post(journal, workspaceId);
        return outcome.ok ? { ok: true } : { ok: false, code: outcome.code ?? "unavailable" };
      },
    },
    orders: {
      async fulfill(input) {
        return toPort(await commerce.fulfillOrder(input));
      },
      async refund(input) {
        const [requested, applied] = await Promise.all([
          payments.requestRefund({
            orderId: input.orderId,
            amountMinor: input.refundMinor,
            commissionReversalMinor: 0,
            reason: input.reason,
            policyKind: input.policyKind,
            actorId: input.actorId,
            requestId: requestId(),
          }),
          commerce.applyRefund({
            orderId: input.orderId,
            refundMinor: input.refundMinor,
            providerReference: input.providerReference,
          }),
        ]);
        if (requested.ok && applied.ok) return { ok: true };
        return { ok: false, code: requested.code ?? applied.reason ?? "refund_not_recorded" };
      },
    },
    providerFor: providerPort,
    payouts: {
      async openAttempts(workspaceId) {
        const attempts = await payments.openPayoutAttempts(workspaceId);
        return attempts.map((attempt) => ({
          id: attempt.id,
          amountMinor: attempt.amountMinor,
          currency: attempt.currency,
          provider: attempt.provider,
          status: attempt.status as TransferState,
          attempt: attempt.attempt,
          feeMinor: attempt.feeMinor,
          feeBearer: attempt.feeBearer,
          providerReference: attempt.providerReference,
          createdAt: attempt.createdAt,
        }));
      },
      async recordRun(input) {
        const result = await payments.recordRun({ ...input, requestId: requestId() });
        if (result.ok && result.data?.duplicate === true) {
          return { ok: false, code: "window_already_claimed" };
        }
        return toPort(result);
      },
      async openAttempt(input) {
        const result = await payments.createPayoutAttempt({ ...input, requestId: requestId() });
        if (!result.ok) {
          return { ok: false, ...(result.code ? { code: result.code } : {}) };
        }
        return { ok: true, ...(result.payoutId ? { payoutId: result.payoutId } : {}) };
      },
      async settleAttempt(input) {
        const result = await payments.settlePayoutAttempt({ ...input, requestId: requestId() });
        return toPort(result);
      },
      async createRestriction(input) {
        const result = await payments.createRestriction({ ...input, requestId: requestId() });
        return toPort(result);
      },
    },
  };

  return Object.freeze({ ports, payments });
}

/**
 * An order as the orchestrator sees it. Read with the service role: a webhook has no user session, and
 * a buyer's own session must never be the authority for a settlement.
 */
async function loadOrder(payments: PaymentsRepository, orderId: string): Promise<OrderSnapshot> {
  const row = await payments.orderById(orderId);
  if (!row) throw new PublicAppError("NOT_FOUND", "That order does not exist.");
  return Object.freeze({
    id: row.id,
    workspaceId: row.workspaceId,
    buyerId: row.buyerId,
    reference: row.reference,
    provider: row.provider,
    currency: row.currency,
    status: row.status,
    amountMinor: row.amountMinor,
    baseMinor: row.baseMinor,
    customerFeeMinor: row.customerFeeMinor,
    commissionMinor: row.commissionMinor,
    providerFeeMinor: row.providerFeeMinor,
    settlementMethod: row.settlementMethod,
    quoteKey: row.quoteKey,
    refundPolicyKind: row.refundPolicyKind,
    paidAt: row.paidAt,
    refundedMinor: row.refundedMinor,
    subaccountCode: row.subaccountCode,
  });
}

// -------------------------------------------------------------------------------------------------
// The service entry points.
// -------------------------------------------------------------------------------------------------

/** Turn a provider-verified payment into a paid order and exactly one journal. */
export async function settleOrderPayment(
  orderId: string,
  verified: VerifiedPayment,
): Promise<SettleOutcome> {
  const service = requireServiceRole("settling a payment");
  const { ports, payments } = createPorts(service);
  const order = await loadOrder(payments, orderId);
  requireProcessor(order.provider);
  return settleVerifiedSale(ports, order, verified);
}

/** Refund a paid order through the processor, then book and record it. */
export async function refundOrderPayment(input: {
  orderId: string;
  amountMinor: number;
  reason: string;
}): Promise<RefundOutcome> {
  const service = requireServiceRole("refunding a payment");
  const { ports, payments } = createPorts(service);
  const order = await loadOrder(payments, input.orderId);
  requireProcessor(order.provider);

  const [openDisputes, refunds] = await Promise.all([
    payments.openDisputeCount({ workspaceId: null, orderId: order.id }),
    payments.refundsForOrder(order.id),
  ]);

  return refundSale(ports, order, {
    amountMinor: input.amountMinor,
    reason: input.reason,
    consumed: false,
    startsAt: null,
    openDisputes,
    refundedMinor: refunds
      .filter((refund) => refund.state === "refunded" || refund.state === "processing")
      .reduce((total, refund) => total + refund.amountMinor, 0),
  });
}

/**
 * One automatic payout tick for one workspace: the scheduler calls this for every creator, and the
 * creator's "pay me now" button calls it with a manual schedule.
 */
export async function payoutCreator(
  workspaceId: string,
  options: Readonly<{ manualRequest?: boolean }> = {},
): Promise<PayoutRunOutcome> {
  const service = requireServiceRole("paying a creator");
  const { ports, payments } = createPorts(service);

  const schedule = await payments.schedule(workspaceId);
  if (!schedule) {
    return Object.freeze({
      outcome: "skipped" as const,
      detail: "No payout schedule is set up for this account yet.",
      amountMinor: 0,
      feeMinor: 0,
      payoutId: null,
      windowKey: "none",
    });
  }

  const [accounts, restrictions, attempts, destinations, openDisputes, requestedBy] =
    await Promise.all([
      payments.ledgerAccounts(workspaceId),
      payments.activeRestrictions(workspaceId),
      payments.openPayoutAttempts(workspaceId),
      payments.destinations(workspaceId),
      payments.openDisputeCount({ workspaceId, orderId: null }),
      payments.workspaceOwnerId(workspaceId),
    ]);

  if (!requestedBy) {
    return Object.freeze({
      outcome: "blocked" as const,
      detail: "This workspace has no owner to record the withdrawal against.",
      amountMinor: 0,
      feeMinor: 0,
      payoutId: null,
      windowKey: "none",
    } satisfies PayoutRunOutcome);
  }

  const destination = destinations.find((entry) => entry.id === schedule.destination?.id) ?? null;
  const now = new Date();
  const windowKeyOf = (cadence: typeof schedule.cadence) => windowIdForCadence(cadence, now);

  const decision = decideScheduleRun({
    schedule: {
      scheduleId: schedule.id,
      workspaceId,
      cadence: schedule.cadence,
      weekday: schedule.weekday,
      dayOfMonth: schedule.dayOfMonth,
      destination: {
        kind: destination?.destinationType ?? "bank",
        verified: destination?.verified ?? false,
      },
      requiresAdminApproval: schedule.requiresAdminApproval,
      platformMinimumMinor: schedule.platformMinimumMinor,
      providerMinimumMinor: schedule.providerMinimumMinor,
      maxAttempts: schedule.maxAttempts,
      active: schedule.active,
      lastRunAt: schedule.lastRunAt,
    },
    now,
    availableMinor: payableMinor(accounts),
    restricted: restrictions.length > 0,
    openDisputes,
    manualRequest: options.manualRequest === true,
    failedAttempts: 0,
    approvedByAdmin: false,
  });

  if (!decision.run) {
    return Object.freeze({
      outcome: "skipped" as const,
      detail: describeScheduleRefusal(decision.reason),
      amountMinor: 0,
      feeMinor: 0,
      payoutId: null,
      windowKey: windowKeyOf(schedule.cadence),
    });
  }

  const input: PayoutRunInput = {
    workspaceId,
    requestedBy,
    provider: destination?.provider ?? "paystack",
    currency: destination?.currency ?? "GHS",
    schedule: {
      id: schedule.id,
      cadence: schedule.cadence,
      weekday: schedule.weekday,
      dayOfMonth: schedule.dayOfMonth,
      platformMinimumMinor: schedule.platformMinimumMinor,
      providerMinimumMinor: schedule.providerMinimumMinor,
      withdrawalFeeBps: schedule.withdrawalFeeBps,
      withdrawalFeeFlatMinor: schedule.withdrawalFeeFlatMinor,
      requiresAdminApproval: schedule.requiresAdminApproval,
      maxAttempts: schedule.maxAttempts,
      active: schedule.active,
      lastRunAt: schedule.lastRunAt,
    },
    destination: destination
      ? {
          id: destination.id,
          type: destination.destinationType,
          name: destination.accountName,
          accountNumber: destination.accountNumber,
          bankCode: destination.bankCode,
          currency: destination.currency,
          verified: destination.verified,
        }
      : null,
    availableMinor: payableMinor(accounts),
    reservedMinor: attempts.reduce((total, attempt) => total + attempt.amountMinor, 0),
    restrictions: restrictions.map((entry) => ({ scope: entry.scope, reason: entry.reason })),
    now,
  };

  requireProcessor(input.provider);
  return runScheduledPayout(ports, input);
}

// -------------------------------------------------------------------------------------------------
// Disputes and payments nothing claims.
// -------------------------------------------------------------------------------------------------

export type DisputeOutcome = Readonly<{
  ok: boolean;
  code:
    | "opened"
    | "already_open"
    | "released"
    | "charged_back"
    | "already_recorded"
    | "order_not_found"
    | "ledger_pending";
  detail: string;
}>;

/**
 * A chargeback the processor just opened.
 *
 * The disputed money stops being withdrawable immediately: the ledger holds it against the creator's
 * payable. This happens before anyone looks at the evidence, because a creator who withdraws money that
 * a bank is about to reclaim leaves the platform to cover it.
 */
export async function recordDispute(input: {
  orderId: string | null;
  provider: PaymentProviderId;
  providerDisputeId: string;
  providerReference: string | null;
  amountMinor: number;
  currency: SupportedCurrency;
  reason: string;
  dueAt: string | null;
  maxResponses: number;
  selfService: boolean;
}): Promise<DisputeOutcome> {
  const service = requireServiceRole("recording a dispute");
  const { ports, payments } = createPorts(service);
  const order = input.orderId ? await loadOrder(payments, input.orderId) : null;

  const existing = await payments.disputesForWorkspace(order?.workspaceId ?? "", 50);
  if (existing.some((dispute) => dispute.providerDisputeId === input.providerDisputeId)) {
    return Object.freeze({
      ok: true,
      code: "already_recorded",
      detail: "This dispute is already on file.",
    });
  }

  const recorded = await payments.recordDispute({
    orderId: order?.id ?? null,
    workspaceId: order?.workspaceId ?? null,
    provider: input.provider,
    providerDisputeId: input.providerDisputeId,
    providerReference: input.providerReference,
    currency: input.currency,
    amountMinor: input.amountMinor,
    reason: input.reason,
    dueAt: input.dueAt,
    maxResponses: input.maxResponses,
    selfService: input.selfService,
    requestId: randomUUID(),
  });
  if (!recorded.ok) {
    return Object.freeze({
      ok: false,
      code: "order_not_found",
      detail: "The dispute was not recorded.",
    });
  }

  const disputeRow = (await payments.disputesForWorkspace(order?.workspaceId ?? "", 50)).find(
    (dispute) => dispute.providerDisputeId === input.providerDisputeId,
  );
  if (!disputeRow || !order) {
    return Object.freeze({
      ok: true,
      code: "opened",
      detail: "The dispute was recorded without an order.",
    });
  }

  const posted = await ports.ledger.postJournal(
    disputeJournal({
      disputeId: disputeRow.id,
      orderId: order.id,
      currency: input.currency,
      provider: input.provider,
      workspaceId: order.workspaceId,
      buyerId: order.buyerId,
      amountMinor: input.amountMinor,
    }),
    order.workspaceId,
  );
  if (!posted.ok) {
    return Object.freeze({
      ok: false,
      code: "ledger_pending",
      detail: "The dispute was recorded but could not be held in the ledger yet.",
    });
  }
  return Object.freeze({
    ok: true,
    code: "opened",
    detail: "The disputed amount is now on hold while it is reviewed.",
  });
}

/**
 * A dispute decided by the processor.
 *
 * `won` means the charge stands: the hold is released and the creator can withdraw again. `lost` means
 * the bank took the money back: the hold becomes a refund and the sale is reversed in the books.
 */
export async function decideDispute(input: {
  disputeId: string;
  outcome: "won" | "lost";
  note: string;
  actorId: string | null;
}): Promise<DisputeOutcome> {
  const service = requireServiceRole("deciding a dispute");
  const { ports, payments } = createPorts(service);

  const dispute = await payments.disputeById(input.disputeId);
  if (!dispute) {
    return Object.freeze({
      ok: false,
      code: "order_not_found",
      detail: "That dispute does not exist.",
    });
  }
  const order = dispute.orderId ? await loadOrder(payments, dispute.orderId) : null;

  const changed = await payments.setDisputeState({
    disputeId: input.disputeId,
    state: input.outcome,
    note: input.note,
    actorId: input.actorId,
    requestId: randomUUID(),
  });
  if (!changed.ok) {
    return Object.freeze({
      ok: false,
      code: "already_recorded",
      detail: "That dispute is already decided.",
    });
  }

  if (!order) {
    return Object.freeze({
      ok: true,
      code: input.outcome === "won" ? "released" : "charged_back",
      detail: "The dispute decision is recorded.",
    });
  }

  const journal =
    input.outcome === "won"
      ? disputeReversalJournal({
          disputeId: dispute.id,
          orderId: dispute.orderId ?? null,
          currency: order.currency,
          provider: dispute.provider,
          workspaceId: order.workspaceId,
          buyerId: order.buyerId,
          amountMinor: dispute.amountMinor,
        })
      : disputeSettlementJournal({
          disputeId: dispute.id,
          orderId: dispute.orderId ?? null,
          currency: order.currency,
          provider: dispute.provider,
          workspaceId: order.workspaceId,
          buyerId: order.buyerId,
          amountMinor: dispute.amountMinor,
        });

  const posted = await ports.ledger.postJournal(journal, order.workspaceId);
  if (!posted.ok) {
    return Object.freeze({
      ok: false,
      code: "ledger_pending",
      detail: "The decision is recorded but could not be booked yet.",
    });
  }
  return Object.freeze({
    ok: true,
    code: input.outcome === "won" ? "released" : "charged_back",
    detail:
      input.outcome === "won"
        ? "The charge stands and the creator's money is released."
        : "The charge was reversed and the buyer has been credited.",
  });
}

/**
 * A verified payment that no order claims.
 *
 * It is never silently kept: the amount is held as a customer balance and appears in the reconciliation
 * report until a person resolves it. This is the difference between a platform that reconciles and one
 * that quietly keeps money nobody can trace.
 */
export async function recordUnmatchedPayment(input: {
  provider: PaymentProviderId;
  reference: string;
  amountMinor: number;
  currency: SupportedCurrency;
  buyerId: string;
  processorFeeMinor: number;
}): Promise<Readonly<{ ok: boolean; code: string; detail: string }>> {
  const service = requireServiceRole("holding an unmatched payment");
  const { ports } = createPorts(service);
  const posted = await ports.ledger.postJournal(
    unmatchedPaymentJournal({
      currency: input.currency,
      provider: input.provider,
      buyerId: input.buyerId,
      reference: input.reference,
      amountMinor: input.amountMinor,
      processorFeeMinor: input.processorFeeMinor,
    }),
    null,
  );
  if (!posted.ok) {
    return Object.freeze({
      ok: false,
      code: posted.code ?? "ledger_pending",
      detail: "The payment could not be held yet.",
    });
  }
  return Object.freeze({
    ok: true,
    code: "held",
    detail: "The payment is held against the buyer and listed for review.",
  });
}

/**
 * Roll back a creator's money in the books when a transfer was never made — or finish it when the
 * processor ended up paying.
 *
 * `payoutSettled` is passed in by the caller who already asked the processor, so this function never
 * guesses. The scheme below is the only one that keeps the double-entry honest:
 *
 *   1. the attempt is marked paid / failed, decided by the state machine (never re-opened);
 *   2. `paid` posts the payout journal (bank debit, withdrawal payable credit);
 *   3. `failed` posts its reversal, which returns the amount to the creator's withdrawable balance.
 *
 * Until step 3 lands, the money sits in `creator_withdrawals_payable`: out of reach of a new
 * withdrawal, which is exactly right while its fate is unknown.
 */
export async function reconcilePayoutAttempt(input: {
  payoutId: string;
  reported: "paid" | "failed" | "processing" | "pending";
  providerReference: string | null;
}): Promise<Readonly<{ ok: boolean; code: string; detail: string }>> {
  const service = requireServiceRole("reconciling a payout");
  const { ports, payments } = createPorts(service);

  const attempt = await payments.payoutAttemptById(input.payoutId);
  if (!attempt) {
    return Object.freeze({ ok: false, code: "unknown_payout", detail: "No payout has that id." });
  }
  if (attempt.status === "paid" || attempt.status === "failed" || attempt.status === "cancelled") {
    return Object.freeze({
      ok: true,
      code: "already_settled",
      detail: "This payout is already final.",
    });
  }

  // The provider's vocabulary is mapped before the state machine sees it, so a status we do not know
  // never moves the money.
  const target = resolveProviderStatus(
    attempt.status as TransferState,
    input.reported === "paid" ? "paid" : input.reported === "failed" ? "failed" : "processing",
  );
  if (!target.allowed) {
    return Object.freeze({ ok: false, code: "refused", detail: target.detail });
  }
  if (target.advanceTo) {
    await payments.settlePayoutAttempt({
      payoutId: attempt.id,
      status: target.advanceTo === "pending" ? "cancelled" : target.advanceTo,
      providerReference: input.providerReference,
      reason: "provider-reconciliation",
      requestId: randomUUID(),
    });
    if (target.advanceTo === "paid") {
      await ports.ledger.postJournal(
        payoutJournal({
          payoutId: attempt.id,
          currency: attempt.currency,
          workspaceId: attempt.workspaceId,
          buyerId: attempt.workspaceId,
          provider: attempt.provider,
          payoutMinor: attempt.amountMinor,
          feeMinor: attempt.feeMinor,
          feeBearer: attempt.feeBearer,
        }),
        attempt.workspaceId,
      );
    }
    if (target.advanceTo === "failed") {
      // The transfer never reached the creator, so the money returns to what they can withdraw.
      await ports.ledger.postJournal(
        rejectionJournal({
          payoutId: attempt.id,
          currency: attempt.currency,
          workspaceId: attempt.workspaceId,
          buyerId: attempt.workspaceId,
          provider: attempt.provider,
          payoutMinor: attempt.amountMinor,
          feeMinor: attempt.feeMinor,
          feeBearer: attempt.feeBearer,
          reason: "The payment processor could not deliver the withdrawal.",
        }),
        attempt.workspaceId,
      );
    }
  }
  return Object.freeze({
    ok: true,
    code:
      target.advanceTo === "paid"
        ? "settled"
        : target.advanceTo === "failed"
          ? "reverted"
          : "still_processing",
    detail: target.detail,
  });
}

/** Pause payouts on a workspace while something is being checked. */
export async function createPayoutRestriction(input: {
  workspaceId: string;
  reason: string;
  detail: string;
  expiresAt: string | null;
}): Promise<Readonly<{ ok: boolean }>> {
  const service = requireServiceRole("pausing payouts");
  const { payments } = createPorts(service);
  const result = await payments.createRestriction({
    workspaceId: input.workspaceId,
    buyerId: null,
    scope: "payouts",
    reason: input.reason,
    detail: input.detail,
    automatic: true,
    expiresAt: input.expiresAt,
    requestId: randomUUID(),
  });
  return Object.freeze({ ok: result.ok });
}

function payableMinor(accounts: readonly { slug: string; balanceMinor: number }[]): number {
  const payable = accounts.find((account) => account.slug === "creator_payable");
  return Math.max(0, payable?.balanceMinor ?? 0);
}

function describeScheduleRefusal(reason: string): string {
  switch (reason) {
    case "not_due":
      return "The next payout date has not arrived yet.";
    case "already_ran":
      return "This period has already been paid out.";
    case "inactive":
      return "Automatic payouts are switched off for this account.";
    case "destination_unverified":
      return "The payout account has not been verified by the payment provider yet.";
    case "blocked_by_restriction":
      return "Payouts are paused on this account while we review it.";
    case "blocked_by_dispute":
      return "A payment on this account is under review, so payouts are paused.";
    case "awaiting_admin_approval":
      return "This payout needs a quick approval from our team first.";
    case "below_minimum":
      return "The available balance is below the minimum payout amount.";
    case "attempts_exhausted":
      return "We paused this payout after several failed attempts.";
    default:
      return "This payout cannot run right now.";
  }
}

function windowIdForCadence(cadence: "daily" | "weekly" | "monthly" | "manual", now: Date): string {
  const day = now.toISOString().slice(0, 10);
  switch (cadence) {
    case "daily":
      return `daily:${day}`;
    case "weekly": {
      const thursday = new Date(now.getTime());
      thursday.setUTCDate(now.getUTCDate() + 4 - (now.getUTCDay() || 7));
      const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
      const week = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
      return `weekly:${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
    }
    case "monthly":
      return `monthly:${day.slice(0, 7)}`;
    case "manual":
      return `manual:${day}`;
  }
}
