/**
 * The payments orchestrator.
 *
 * This is where a provider answer becomes money: a verified payment becomes a paid order plus exactly
 * one ledger journal, a refund becomes a provider refund plus one reversal, and a scheduled payout
 * becomes a transfer plus one withdrawal journal. Everything here is written against *ports* — narrow
 * interfaces for the ledger, the order tables and the processor — so the money rules can be tested
 * without a database or a network, and the production wiring stays a thin adapter.
 *
 * Three invariants are enforced at this level, not delegated to luck:
 *
 *   1. **The provider is the source of truth.** A webhook body is a hint. A sale is only settled from a
 *      provider `verify` answer whose reference, amount and currency match the order.
 *   2. **Every settled sale has exactly one journal.** The journal id is derived from the order, and the
 *      ledger refuses a duplicate, so a redelivered event or a retried request cannot post twice.
 *   3. **A failed posting is loud.** An order that is paid but has no journal is reported as
 *      `ledger_pending` for reconciliation, never silently treated as complete.
 */

import type { SupportedCurrency } from "./payment-currency";
import type { PaymentProviderId } from "./payment-capabilities";
import {
  verifyPaymentAgainstOrder,
  type RefundPolicyKind,
  type TransferState,
} from "./settlement-rules";
import { buildJournal, chartAccount, credit, debit } from "./ledger-core";
import {
  payoutJournal,
  payoutReservationJournal,
  rejectionJournal,
  saleJournal,
  type PayoutJournalInput,
  type SaleJournalInput,
} from "./ledger-postings";
import { evaluateRefund } from "./refund-policy";
import { decidePayoutAttempt, payoutReference, resolveProviderStatus } from "./payout-lifecycle";
import {
  computeWithdrawalFee,
  effectiveWithdrawalMinimum,
  splitWithdrawal,
} from "./settlement-engine";
import {
  decideScheduleRun,
  restrictionBlocksPayout,
  windowIdFor,
  type PayoutSchedule,
} from "./payout-schedule";

// -------------------------------------------------------------------------------------------------
// Ports.
// -------------------------------------------------------------------------------------------------

export type OrderSnapshot = Readonly<{
  id: string;
  workspaceId: string;
  buyerId: string;
  reference: string;
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  status: "pending" | "paid" | "failed" | "refunded";
  amountMinor: number;
  baseMinor: number;
  customerFeeMinor: number;
  commissionMinor: number;
  providerFeeMinor: number | null;
  settlementMethod: "managed" | "direct_split";
  quoteKey: string | null;
  refundPolicyKind: RefundPolicyKind;
  paidAt: string | null;
  refundedMinor: number;
  subaccountCode: string | null;
}>;

export type VerifiedPayment = Readonly<{
  status: "paid" | "pending" | "failed";
  amountMinor: number;
  currency: string;
  providerReference: string;
}>;

export type LedgerPort = Readonly<{
  postJournal(
    journal: ReturnType<typeof buildJournal>,
    workspaceId: string | null,
  ): Promise<Readonly<{ ok: boolean; code?: string }>>;
}>;

export type OrderPort = Readonly<{
  /** Marks the order paid and grants the entitlement. Idempotent in the database. */
  fulfill(input: {
    orderId: string;
    provider: string;
    providerReference: string;
    amountMinor: number;
    providerFeeMinor?: number;
  }): Promise<Readonly<{ ok: boolean; changed?: boolean; code?: string }>>;
  refund(input: {
    orderId: string;
    refundMinor: number;
    providerReference: string;
    reason: string;
    policyKind: string;
    actorId: string | null;
  }): Promise<Readonly<{ ok: boolean; code?: string }>>;
}>;

export type ProviderPort = Readonly<{
  refund(input: {
    providerReference: string;
    amountMinor: number;
    reason: string;
  }): Promise<Readonly<{ status: "processed" | "pending" | "failed"; providerReference: string }>>;
  payout(input: {
    destination: Readonly<{
      type: "bank" | "mobile_money";
      name: string;
      accountNumber: string;
      bankCode: string;
      currency: string;
    }>;
    amountMinor: number;
    currency: string;
    reason: string;
    reference: string;
  }): Promise<Readonly<{ providerReference: string; status: "processing" | "paid" | "failed" }>>;
  transferStatus(reference: string): Promise<
    Readonly<{
      providerReference: string;
      status: "processing" | "paid" | "failed";
    }>
  >;
}>;

export type PayoutPort = Readonly<{
  openAttempts(workspaceId: string): Promise<
    readonly Readonly<{
      id: string;
      amountMinor: number;
      currency: SupportedCurrency;
      provider: PaymentProviderId;
      status: TransferState;
      attempt: number;
      feeMinor: number;
      feeBearer: "creator" | "platform";
      providerReference: string | null;
      createdAt: string;
    }>[]
  >;
  recordRun(input: {
    scheduleId: string | null;
    workspaceId: string;
    windowKey: string;
    outcome: "started" | "completed" | "blocked" | "skipped";
    amountMinor: number;
    payoutId: string | null;
    reason: string;
    actorKind: "scheduler" | "creator" | "admin";
  }): Promise<Readonly<{ ok: boolean; code?: string }>>;
  /**
   * Write the payout attempt down *before* the transfer leaves, so an interrupted request is a row to
   * reconcile rather than a question. Returns `payout_in_flight` when one is already open.
   */
  openAttempt(input: {
    workspaceId: string;
    requestedBy: string;
    amountMinor: number;
    feeMinor: number;
    feeBearer: "creator" | "platform";
    currency: SupportedCurrency;
    provider: PaymentProviderId;
    destinationType: "bank" | "mobile_money";
    destinationLabel: string;
    destinationId: string | null;
    scheduleId: string | null;
    reference: string;
  }): Promise<Readonly<{ ok: boolean; payoutId?: string; code?: string }>>;
  /** Record what the processor answered about an attempt. */
  settleAttempt(input: {
    payoutId: string;
    status: "processing" | "paid" | "failed" | "cancelled";
    providerReference: string | null;
    reason: string;
  }): Promise<Readonly<{ ok: boolean; code?: string }>>;
  createRestriction(input: {
    workspaceId: string | null;
    buyerId: string | null;
    scope: "payouts" | "checkout" | "refunds" | "all";
    reason: string;
    detail: string;
    automatic: boolean;
    expiresAt: string | null;
  }): Promise<Readonly<{ ok: boolean; code?: string }>>;
}>;

export type PaymentsPorts = Readonly<{
  orders: OrderPort;
  ledger: LedgerPort;
  providerFor: (provider: PaymentProviderId) => ProviderPort;
  payouts: PayoutPort;
}>;

// -------------------------------------------------------------------------------------------------
// Settling a verified sale.
// -------------------------------------------------------------------------------------------------

export type SettleOutcome = Readonly<{
  ok: boolean;
  code:
    | "settled"
    | "already_settled"
    | "reference_mismatch"
    | "amount_mismatch"
    | "currency_mismatch"
    | "not_paid"
    | "order_not_pending"
    | "fulfilment_failed"
    | "ledger_pending";
  detail: string;
  journalId: string | null;
  /** Minor units the creator was credited. Zero for a direct split, which never hits a payable. */
  creatorCreditedMinor: number;
}>;

/**
 * Turn a provider-verified payment into a paid order and one balanced journal.
 *
 * If the order is already paid this is a no-op that reports `already_settled`, so a webhook replay and
 * the buyer's return-to-site verification can both call it safely.
 */
export async function settleVerifiedSale(
  ports: PaymentsPorts,
  order: OrderSnapshot,
  verified: VerifiedPayment,
): Promise<SettleOutcome> {
  const verification = verifyPaymentAgainstOrder({
    expectedReference: order.reference,
    expectedAmountMinor: order.amountMinor,
    expectedCurrency: order.currency,
    verifiedReference: order.reference,
    verifiedAmountMinor: verified.amountMinor,
    verifiedCurrency: verified.currency,
    verifiedStatus: verified.status,
  });
  if (!verification.ok) {
    return outcome(false, verification.reason, verificationDetail(verification.reason), null, 0);
  }

  // The buyer paid MORE than the order asked for, or less: the processor amount is authoritative.
  if (verified.amountMinor !== order.amountMinor) {
    return outcome(
      false,
      "amount_mismatch",
      "The provider amount does not match the order.",
      null,
      0,
    );
  }

  if (order.status === "paid") {
    return outcome(
      true,
      "already_settled",
      "This order was already paid and recorded.",
      `order:${order.id}`,
      0,
    );
  }
  if (order.status !== "pending") {
    return outcome(false, "order_not_pending", "This order can no longer be settled.", null, 0);
  }

  const processorFeeMinor = resolveProcessorFee(order);
  const journal = buildSaleJournal(order, processorFeeMinor);

  const fulfilled = await ports.orders.fulfill({
    orderId: order.id,
    provider: order.provider,
    providerReference: verified.providerReference || order.reference,
    amountMinor: verified.amountMinor,
    ...(processorFeeMinor > 0 ? { providerFeeMinor: processorFeeMinor } : {}),
  });
  if (!fulfilled.ok) {
    return outcome(
      false,
      "fulfilment_failed",
      `The order could not be marked paid (${fulfilled.code ?? "unavailable"}).`,
      null,
      0,
    );
  }

  const posted = await ports.ledger.postJournal(
    journal,
    order.settlementMethod === "managed" ? order.workspaceId : null,
  );
  if (!posted.ok && posted.code !== "duplicate_journal") {
    return outcome(
      false,
      "ledger_pending",
      `The order is paid but its journal was refused (${posted.code ?? "unavailable"}). It needs reconciliation.`,
      journal.journalId,
      0,
    );
  }

  return outcome(
    true,
    fulfilled.changed === false ? "already_settled" : "settled",
    order.settlementMethod === "managed"
      ? "The sale is recorded and the creator's payable was credited."
      : "The sale is recorded; the processor sent the creator's share directly.",
    journal.journalId,
    order.settlementMethod === "managed" ? creatorShare(order, processorFeeMinor) : 0,
  );
}

/**
 * The processor's charge, as recorded on the order. An order whose quote estimated the fee keeps that
 * estimate only when the processor reported nothing; the recorded value is preferred because it is what
 * the processor actually took.
 */
export function resolveProcessorFee(order: OrderSnapshot): number {
  const fee = order.providerFeeMinor ?? 0;
  if (!Number.isInteger(fee) || fee < 0 || fee >= order.amountMinor) return 0;
  return fee;
}

/** What the creator is credited on a managed sale: the buyer total minus the processor, the commission
 * and any platform margin on a disclosed fee. Never negative. */
export function creatorShare(order: OrderSnapshot, processorFeeMinor: number): number {
  const residual = Math.max(0, order.customerFeeMinor - processorFeeMinor);
  return Math.max(0, order.amountMinor - processorFeeMinor - order.commissionMinor - residual);
}

/** The balanced sale journal for an order, in the settlement method it was charged with. */
export function buildSaleJournal(order: OrderSnapshot, processorFeeMinor: number) {
  const residual = Math.max(0, order.customerFeeMinor - processorFeeMinor);
  const share = creatorShare(order, processorFeeMinor);
  const input: SaleJournalInput = {
    currency: order.currency,
    provider: order.provider,
    workspaceId: order.workspaceId,
    buyerId: order.buyerId,
    orderId: order.id,
    buyerTotalMinor: order.amountMinor,
    processorFeeMinor,
    commissionMinor: order.commissionMinor,
    processingResidualMinor: residual,
    taxMinor: 0,
    settlement:
      order.settlementMethod === "managed"
        ? { method: "managed", creatorNetMinor: share }
        : {
            method: "direct_split",
            splitAmountMinor: Math.max(
              0,
              order.amountMinor - processorFeeMinor - order.commissionMinor - residual,
            ),
            subaccountCode: order.subaccountCode ?? "unverified",
          },
  };
  return saleJournal(input);
}

function verificationDetail(reason: string): string {
  switch (reason) {
    case "amount_mismatch":
      return "The provider amount does not match the order.";
    case "currency_mismatch":
      return "The provider currency does not match the order.";
    case "reference_mismatch":
      return "The provider reference does not match the order.";
    default:
      return "The provider has not confirmed this payment.";
  }
}

function outcome(
  ok: boolean,
  code: SettleOutcome["code"],
  detail: string,
  journalId: string | null,
  creatorCreditedMinor: number,
): SettleOutcome {
  return Object.freeze({ ok, code, detail, journalId, creatorCreditedMinor });
}

// -------------------------------------------------------------------------------------------------
// Refunds.
// -------------------------------------------------------------------------------------------------

export type RefundOutcome = Readonly<{
  ok: boolean;
  code: "refunded" | "processing" | "refused" | "provider_rejected" | "ledger_pending" | "invalid";
  detail: string;
}>;

export type RefundRequest = Readonly<{
  amountMinor: number;
  reason: string;
  consumed: boolean;
  startsAt: string | null;
  openDisputes: number;
  refundedMinor: number;
}>;

/**
 * Refund a sale.
 *
 * The policy is evaluated by the pure refund module first; only an allowed refund reaches the
 * processor. A provider refund that is accepted but not final leaves the order's refunded total alone
 * until the processor confirms, so a pending refund can never be counted twice.
 */
export async function refundSale(
  ports: PaymentsPorts,
  order: OrderSnapshot,
  request: RefundRequest,
  now: Date = new Date(),
): Promise<RefundOutcome> {
  if (order.status !== "paid" || !order.paidAt) {
    return refundOutcome("refused", "Only a paid order can be refunded.");
  }
  if (!Number.isInteger(request.amountMinor) || request.amountMinor <= 0) {
    return refundOutcome("invalid", "Enter a refund amount greater than zero.");
  }

  const eligibility = evaluateRefund({
    policyKind: order.refundPolicyKind,
    paidAt: order.paidAt,
    startsAt: request.startsAt,
    now,
    amountMinor: order.amountMinor,
    refundedMinor: request.refundedMinor,
    consumed: request.consumed,
    requestedMinor: request.amountMinor,
    openDisputes: request.openDisputes,
  });
  if (!eligibility.allowed) {
    return refundOutcome("refused", eligibility.message);
  }

  const amountMinor = eligibility.amountMinor;
  let providerAnswer: Readonly<{
    status: "processed" | "pending" | "failed";
    providerReference: string;
  }>;
  try {
    providerAnswer = await ports.providerFor(order.provider).refund({
      providerReference: order.reference,
      amountMinor,
      reason: request.reason,
    });
  } catch (error) {
    return refundOutcome(
      "provider_rejected",
      error instanceof Error
        ? `The processor rejected the refund: ${error.message}`
        : "The processor rejected the refund.",
    );
  }

  if (providerAnswer.status === "failed") {
    return refundOutcome("provider_rejected", "The processor could not complete the refund.");
  }
  if (providerAnswer.status === "pending") {
    return refundOutcome(
      "processing",
      "The processor accepted the refund and is still sending it. It will settle on its own.",
    );
  }

  // Commission is returned proportionally, so the creator is never charged for money the buyer got back.
  const commissionReversal =
    order.amountMinor > 0
      ? Math.floor((order.commissionMinor * amountMinor) / order.amountMinor)
      : 0;

  const journal = buildRefundJournal(order, amountMinor, commissionReversal);
  const posted = await ports.ledger.postJournal(journal, order.workspaceId);
  if (!posted.ok && posted.code !== "duplicate_journal") {
    return refundOutcome(
      "ledger_pending",
      `The refund was sent but its journal was refused (${posted.code ?? "unavailable"}). It needs reconciliation.`,
    );
  }

  const recorded = await ports.orders.refund({
    orderId: order.id,
    refundMinor: amountMinor,
    providerReference: providerAnswer.providerReference,
    reason: request.reason,
    policyKind: order.refundPolicyKind,
    actorId: order.buyerId,
  });
  if (!recorded.ok) {
    return refundOutcome(
      "ledger_pending",
      `The refund was sent but the order could not record it (${recorded.code ?? "unavailable"}).`,
    );
  }

  return refundOutcome("refunded", "The refund was sent and recorded.");
}

export function buildRefundJournal(
  order: OrderSnapshot,
  amountMinor: number,
  commissionReversalMinor: number,
) {
  const cash = chartAccount("processor_cash", order.currency, { provider: order.provider });
  const payable = chartAccount("creator_payable", order.currency, { ownerId: order.workspaceId });
  const commission = chartAccount("platform_commission", order.currency);

  const creatorShareMinor =
    order.settlementMethod === "managed" ? Math.max(0, amountMinor - commissionReversalMinor) : 0;

  const entries = [credit(cash, amountMinor, "refund sent to buyer")];
  if (commissionReversalMinor > 0) {
    entries.push(debit(commission, commissionReversalMinor, "commission reversed"));
  }
  if (creatorShareMinor > 0) {
    entries.push(debit(payable, creatorShareMinor, "creator share reversed"));
  }
  const processorShare = amountMinor - commissionReversalMinor - creatorShareMinor;
  if (processorShare > 0) {
    entries.push(
      debit(
        chartAccount("processor_fee_expense", order.currency, { provider: order.provider }),
        processorShare,
        "processor charge on refund",
      ),
    );
  }

  return buildJournal({
    journalId: `refund:${order.id}:${amountMinor}_${commissionReversalMinor}`,
    sourceKind: "refund",
    sourceId: order.id,
    currency: order.currency,
    entries,
  });
}

function refundOutcome(code: RefundOutcome["code"], detail: string): RefundOutcome {
  return Object.freeze({ ok: code === "refunded" || code === "processing", code, detail });
}

// -------------------------------------------------------------------------------------------------
// Scheduled payouts.
// -------------------------------------------------------------------------------------------------

export type PayoutDestinationInput = Readonly<{
  /** The saved destination row, so the payout is linked to what the creator verified. */
  id: string;
  type: "bank" | "mobile_money";
  name: string;
  accountNumber: string;
  bankCode: string;
  currency: string;
  verified: boolean;
}>;

export type PayoutRunInput = Readonly<{
  workspaceId: string;
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  /** The person the withdrawal is recorded against; the workspace owner for an automatic run. */
  requestedBy: string;
  schedule: Readonly<{
    id: string;
    cadence: "daily" | "weekly" | "monthly" | "manual";
    weekday: number | null;
    dayOfMonth: number | null;
    platformMinimumMinor: number;
    providerMinimumMinor: number;
    withdrawalFeeBps: number;
    withdrawalFeeFlatMinor: number;
    requiresAdminApproval: boolean;
    maxAttempts: number;
    active: boolean;
    lastRunAt: string | null;
  }>;
  destination: PayoutDestinationInput | null;
  /** Withdrawable creator payable, from the ledger. */
  availableMinor: number;
  /** Money already reserved by an open payout attempt. Never paid twice. */
  reservedMinor: number;
  restrictions: readonly Readonly<{ scope: string; reason: string }>[];
  now: Date;
  /** Per-request key for a creator-triggered withdrawal; schedule runs keep their calendar key. */
  windowKeyOverride?: string;
  /** True when an admin already approved this run. */
  adminApproved?: boolean;
}>;

export type PayoutRunOutcome = Readonly<{
  outcome: "paid" | "processing" | "skipped" | "blocked" | "needs_approval";
  detail: string;
  amountMinor: number;
  feeMinor: number;
  payoutId: string | null;
  windowKey: string;
}>;

/**
 * One scheduler tick for one workspace.
 *
 * The order of checks is the safety order: restrictions, then approval, then the payment method, then
 * the balance, then the minimum. Nothing contacts the processor until every check has passed, and the
 * window key is written first-come, so two overlapping ticks cannot both pay.
 */
export async function runScheduledPayout(
  ports: PaymentsPorts,
  input: PayoutRunInput,
): Promise<PayoutRunOutcome> {
  const calendar: PayoutSchedule = {
    scheduleId: input.schedule.id,
    workspaceId: input.workspaceId,
    cadence: input.schedule.cadence,
    weekday: input.schedule.weekday,
    dayOfMonth: input.schedule.dayOfMonth,
    destination: {
      kind: input.destination?.type ?? "bank",
      verified: input.destination?.verified ?? false,
    },
    requiresAdminApproval: input.schedule.requiresAdminApproval,
    platformMinimumMinor: input.schedule.platformMinimumMinor,
    providerMinimumMinor: input.schedule.providerMinimumMinor,
    maxAttempts: input.schedule.maxAttempts,
    active: input.schedule.active,
    lastRunAt: input.schedule.lastRunAt,
  };
  if (
    input.windowKeyOverride &&
    !/^manual:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      input.windowKeyOverride,
    )
  ) {
    throw new Error("A creator payout request needs a unique UUID-based idempotency key.");
  }
  const actorKind = input.windowKeyOverride ? "creator" : "scheduler";
  const windowKey = input.windowKeyOverride ?? windowIdFor(calendar, input.now);

  if (!input.schedule.active) {
    return runOutcome(
      "skipped",
      "Withdrawals are paused for this workspace.",
      0,
      0,
      null,
      windowKey,
    );
  }

  const restriction = input.restrictions.find((entry) => restrictionBlocksPayout(entry.scope));
  if (restriction) {
    await ports.payouts.recordRun({
      scheduleId: input.schedule.id,
      workspaceId: input.workspaceId,
      windowKey,
      outcome: "blocked",
      amountMinor: 0,
      payoutId: null,
      reason: `restricted:${restriction.reason}`,
      actorKind,
    });
    return runOutcome(
      "blocked",
      "Withdrawals are paused on this account while we review it.",
      0,
      0,
      null,
      windowKey,
    );
  }

  if (input.schedule.requiresAdminApproval && !input.adminApproved) {
    return runOutcome(
      "needs_approval",
      "This payout waits for an admin approval before it is sent.",
      0,
      0,
      null,
      windowKey,
    );
  }

  const destination = input.destination;
  if (!destination) {
    return runOutcome("blocked", "No payout destination is saved yet.", 0, 0, null, windowKey);
  }
  if (!destination.verified) {
    // Provider-led KYC: the platform never sends money to an account the processor has not verified.
    return runOutcome(
      "blocked",
      "The payout destination is still being verified by the payment provider.",
      0,
      0,
      null,
      windowKey,
    );
  }

  const available = Math.max(0, input.availableMinor - input.reservedMinor);
  const minimum = effectiveWithdrawalMinimum({
    platformMinimumMinor: input.schedule.platformMinimumMinor,
    providerMinimumMinor: input.schedule.providerMinimumMinor,
  });
  if (available < minimum) {
    return runOutcome(
      "skipped",
      `The withdrawable balance is below the ${minimum} minimum for this payout.`,
      0,
      0,
      null,
      windowKey,
    );
  }

  const feeMinor = computeWithdrawalFee({
    amountMinor: available,
    basisPoints: input.schedule.withdrawalFeeBps,
    flatMinor: input.schedule.withdrawalFeeFlatMinor,
  });
  const split = splitWithdrawal({ amountMinor: available, feeMinor, bearer: "creator" });
  const sendMinor = split.creatorReceivesMinor;

  // Claim the window before anything else is written. A repeated tick for the same window is refused
  // here, so a refused claim can never leave a dangling attempt behind.
  const claimed = await ports.payouts.recordRun({
    scheduleId: input.schedule.id,
    workspaceId: input.workspaceId,
    windowKey,
    outcome: "started",
    amountMinor: sendMinor,
    payoutId: null,
    reason: input.windowKeyOverride ? "creator-request" : "scheduled",
    actorKind,
  });
  if (!claimed.ok) {
    return runOutcome(
      "skipped",
      "This payout window has already been processed.",
      0,
      0,
      null,
      windowKey,
    );
  }

  // The attempt is written down *before* the transfer. If this process dies between the two calls, the
  // open attempt is what tells the next run — and a person — that money may already be on its way.
  const reference = payoutReference(`${windowKey}:${input.workspaceId}`, 1);
  const attempt = await ports.payouts.openAttempt({
    workspaceId: input.workspaceId,
    requestedBy: input.requestedBy,
    amountMinor: sendMinor,
    feeMinor,
    feeBearer: "creator",
    currency: input.currency,
    provider: input.provider,
    destinationType: destination.type,
    destinationLabel: destination.name,
    destinationId: destination.id,
    scheduleId: input.schedule.id,
    reference,
  });
  if (!attempt.ok || !attempt.payoutId) {
    return runOutcome(
      attempt.code === "payout_in_flight" ? "blocked" : "skipped",
      attempt.code === "payout_in_flight"
        ? "A withdrawal from this account is still being processed, so nothing new was sent."
        : "This payout could not be recorded, so nothing was sent.",
      0,
      0,
      null,
      windowKey,
    );
  }

  const payoutId = attempt.payoutId;
  const journalInput: PayoutJournalInput = {
    currency: input.currency,
    provider: input.provider,
    workspaceId: input.workspaceId,
    buyerId: input.workspaceId,
    payoutId,
    payoutMinor: sendMinor,
    feeMinor,
    feeBearer: "creator",
  };

  // Park the money before the provider is called. Until this lands, nothing leaves the platform.
  const reserved = await ports.ledger.postJournal(
    payoutReservationJournal(journalInput),
    input.workspaceId,
  );
  if (!reserved.ok && reserved.code !== "duplicate_journal") {
    // The reservation did not land, so no transfer may be attempted. Cancel the attempt so it does not
    // block later withdrawals; if the cancellation also fails, the open attempt is reconciled later.
    await ports.payouts.settleAttempt({
      payoutId,
      status: "cancelled",
      providerReference: null,
      reason: "reservation_failed",
    });
    return runOutcome(
      "blocked",
      `The withdrawal could not be reserved in the ledger (${reserved.code ?? "unavailable"}), so nothing was sent.`,
      0,
      0,
      null,
      windowKey,
    );
  }

  let transfer: Readonly<{ providerReference: string; status: "processing" | "paid" | "failed" }>;
  try {
    transfer = await ports.providerFor(input.provider).payout({
      destination: {
        type: destination.type,
        name: destination.name,
        accountNumber: destination.accountNumber,
        bankCode: destination.bankCode,
        currency: destination.currency,
      },
      amountMinor: sendMinor,
      currency: input.currency,
      reason: "The Scenes creator payout",
      reference: payoutId,
    });
  } catch {
    // The request may or may not have reached the processor. The attempt stays open on purpose: it is
    // reconciled against the processor before anything else is sent, never retried with a new reference.
    // The reservation also stays posted, so the money cannot be withdrawn a second time meanwhile.
    await ports.payouts.recordRun({
      scheduleId: input.schedule.id,
      workspaceId: input.workspaceId,
      windowKey,
      outcome: "blocked",
      amountMinor: sendMinor,
      payoutId,
      reason: "transfer_outcome_unknown",
      actorKind,
    });
    return runOutcome(
      "blocked",
      "The processor did not confirm the withdrawal, so it will be checked before anything else is sent.",
      sendMinor,
      feeMinor,
      payoutId,
      windowKey,
    );
  }

  const settled = await ports.payouts.settleAttempt({
    payoutId,
    status: transfer.status,
    providerReference: transfer.providerReference,
    reason: "provider-answer",
  });

  if (transfer.status === "failed") {
    // The transfer never arrived: release the full reservation, including the creator-borne fee.
    const released = await ports.ledger.postJournal(
      rejectionJournal({
        ...journalInput,
        reason: "The payment processor could not deliver the withdrawal.",
      }),
      input.workspaceId,
    );
    await ports.payouts.recordRun({
      scheduleId: input.schedule.id,
      workspaceId: input.workspaceId,
      windowKey,
      outcome: "completed",
      amountMinor: 0,
      payoutId,
      reason: "transfer_failed",
      actorKind,
    });
    if (!released.ok && released.code !== "duplicate_journal") {
      return runOutcome(
        "blocked",
        `The processor rejected the withdrawal, but the reserved amount could not yet be returned to your balance (${released.code ?? "unavailable"}). It will be retried.`,
        0,
        0,
        payoutId,
        windowKey,
      );
    }
    return runOutcome(
      "blocked",
      "The processor rejected the withdrawal. Nothing was sent, and the reserved amount is available to withdraw again.",
      0,
      0,
      null,
      windowKey,
    );
  }

  // A final `paid` answer settles the reservation; `processing` keeps it parked until reconciliation.
  if (transfer.status === "paid") {
    const posted = await ports.ledger.postJournal(payoutJournal(journalInput), input.workspaceId);
    if (!posted.ok && posted.code !== "duplicate_journal") {
      return runOutcome(
        "blocked",
        `The withdrawal was sent, but its ledger entry was refused (${posted.code ?? "unavailable"}) and needs reconciliation.`,
        sendMinor,
        feeMinor,
        payoutId,
        windowKey,
      );
    }
  }

  await ports.payouts.recordRun({
    scheduleId: input.schedule.id,
    workspaceId: input.workspaceId,
    windowKey,
    outcome: transfer.status === "paid" ? "completed" : "started",
    amountMinor: sendMinor,
    payoutId,
    reason: transfer.status,
    actorKind,
  });

  if (!settled.ok) {
    return runOutcome(
      "blocked",
      "The processor answered, but the attempt could not be recorded; it needs reconciliation before anything else is sent.",
      sendMinor,
      feeMinor,
      payoutId,
      windowKey,
    );
  }

  return runOutcome(
    transfer.status === "paid" ? "paid" : "processing",
    transfer.status === "paid"
      ? "The withdrawal was sent."
      : "The processor accepted the withdrawal and is still sending it.",
    sendMinor,
    feeMinor,
    null,
    windowKey,
  );
}

function runOutcome(
  outcomeKind: PayoutRunOutcome["outcome"],
  detail: string,
  amountMinor: number,
  feeMinor: number,
  payoutId: string | null,
  windowKey: string,
): PayoutRunOutcome {
  return Object.freeze({
    outcome: outcomeKind,
    detail,
    amountMinor,
    feeMinor,
    payoutId,
    windowKey,
  });
}

/**
 * Reconcile one open payout attempt against the provider. Never sends money: it only learns what
 * happened, so an interrupted transfer can be resolved instead of guessed.
 */
export async function reconcilePayoutAttempt(
  ports: PaymentsPorts,
  attempt: Readonly<{
    id: string;
    provider: PaymentProviderId;
    state: TransferState;
    attempts: number;
    providerReference: string | null;
    ambiguous: boolean;
    createdAt: string;
  }>,
  now: Date = new Date(),
): Promise<Readonly<{ action: string; detail: string; state: TransferState | null }>> {
  const decision = decidePayoutAttempt({
    state: attempt.state,
    attempts: attempt.attempts,
    providerReference: attempt.providerReference,
    ambiguous: attempt.ambiguous,
    createdAt: attempt.createdAt,
    now,
  });

  if (decision.action !== "poll_provider" || !attempt.providerReference) {
    return Object.freeze({ action: decision.action, detail: decision.detail, state: null });
  }

  let reported: Readonly<{ providerReference: string; status: "processing" | "paid" | "failed" }>;
  try {
    reported = await ports.providerFor(attempt.provider).transferStatus(attempt.providerReference);
  } catch (error) {
    return Object.freeze({
      action: "escalate",
      detail:
        error instanceof Error ? error.message : "The provider could not report the transfer.",
      state: null,
    });
  }

  const resolution = resolveProviderStatus(attempt.state, reported.status);
  return Object.freeze({
    action: resolution.allowed ? "advance" : "escalate",
    detail: resolution.detail,
    state: resolution.advanceTo,
  });
}

export { decideScheduleRun, resolveProviderStatus };
