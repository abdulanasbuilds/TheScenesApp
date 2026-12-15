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
import { readPaymentsMode } from "./payment-mode.server";
import type { PaymentsRepository } from "../repositories/payments.repository.server";
import { PaymentsRepository as Repository } from "../repositories/payments.repository.server";
import { CommerceServiceRepository } from "../repositories/commerce.repository.server";
import { LedgerService } from "./ledger-service.server";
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
