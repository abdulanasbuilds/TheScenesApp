import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../db/database.types";
import type { SupportedCurrency } from "../payments/payment-currency";
import { normalizeCurrency } from "../payments/payment-currency";
import type { PaymentProviderId } from "../payments/payment-capabilities";
import { ledgerAccountCode, type Journal } from "../payments/ledger-core";
import type { RefundPolicyKind } from "../payments/settlement-rules";

/**
 * Database adapter for the payments core.
 *
 * The pricing, ledger, schedule, refund and reconciliation modules are pure: they decide *what* should
 * happen. This class is the only place that writes those decisions down, and it always does so through
 * a function that re-checks the rule in the database:
 *
 *   * a journal goes through `payment_post_journal`, which refuses an unbalanced or duplicate journal;
 *   * a refund state change goes through `payment_set_refund_state`, which owns the transition machine;
 *   * a payout row is only written by the payout service after the provider answered.
 *
 * Nothing here invents an amount. Every number is either read from a stored row or computed by a pure
 * module that the caller already tested.
 */

type Client = SupabaseClient<Database>;

export type SettlementConfigRow = Readonly<{
  id: string;
  workspaceId: string;
  productId: string | null;
  settlementMethod: "managed" | "direct_split";
  commissionBps: number;
  commissionFlatMinor: number;
  planCode: string;
  processingFeeMode: "customer_pays" | "absorbed";
  processingFeeBps: number;
  processingFeeCapMinor: number | null;
  refundPolicyKind: string;
  refundPolicySummary: string;
  holdingDays: number;
  instalments: "none" | "two_equal";
  withdrawalFeeBearer: "creator" | "platform";
}>;

export type ProviderAccountRow = Readonly<{
  id: string;
  workspaceId: string;
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  subaccountCode: string;
  status: "pending" | "verified" | "rejected";
  statusDetail: string;
  resolvedAccountName: string | null;
  verifiedAt: string | null;
}>;

export type OrderSettlementRow = Readonly<{
  id: string;
  workspaceId: string;
  productId: string;
  buyerId: string;
  reference: string;
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  status: "pending" | "paid" | "refunded" | "failed";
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

export type QuoteRow = Readonly<{
  id: string;
  quoteKey: string;
  productId: string;
  buyerId: string;
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  settlementMethod: "managed" | "direct_split";
  baseMinor: number;
  customerFeeMinor: number;
  totalMinor: number;
  commissionMinor: number;
  creatorNetMinor: number;
  processorFeeMinor: number;
  disclosures: readonly string[];
  expiresAt: string;
}>;

export type RefundRow = Readonly<{
  id: string;
  orderId: string;
  workspaceId: string;
  buyerId: string;
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  amountMinor: number;
  commissionReversalMinor: number;
  reason: string;
  state: "requested" | "approved" | "processing" | "refunded" | "refused" | "failed";
  policyKind: string;
  requestedAt: string;
  decidedAt: string | null;
  processedAt: string | null;
}>;

export type DisputeRow = Readonly<{
  id: string;
  orderId: string | null;
  workspaceId: string | null;
  provider: PaymentProviderId;
  providerDisputeId: string;
  currency: SupportedCurrency;
  amountMinor: number;
  state: "open" | "under_review" | "won" | "lost" | "expired";
  dueAt: string | null;
  maxResponses: number;
  responsesUsed: number;
  selfService: boolean;
}>;

export type PayoutDestinationRow = Readonly<{
  id: string;
  workspaceId: string;
  destinationType: "bank" | "mobile_money";
  provider: PaymentProviderId;
  currency: SupportedCurrency;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  verified: boolean;
  verifiedAt: string | null;
  providerRecipientCode: string | null;
}>;

export type PayoutScheduleRow = Readonly<{
  id: string;
  workspaceId: string;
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
  destination: Readonly<{ id: string; verified: boolean }> | null;
}>;

export type LedgerBalanceRow = Readonly<{
  accountCode: string;
  accountType: string;
  slug: string;
  ownerKind: string;
  ownerId: string | null;
  currency: SupportedCurrency;
  /** Signed so a positive value is the normal (statement) balance of that account type. */
  balanceMinor: number;
}>;

export type PayoutAttemptRow = Readonly<{
  id: string;
  workspaceId: string;
  requestedBy: string | null;
  amountMinor: number;
  currency: SupportedCurrency;
  provider: PaymentProviderId;
  status: "pending" | "processing" | "paid" | "failed" | "cancelled";
  attempt: number;
  feeMinor: number;
  feeBearer: "creator" | "platform";
  providerReference: string | null;
  createdAt: string;
}>;

export type CommandResult = Readonly<{
  ok: boolean;
  code?: string;
  data?: Record<string, unknown>;
}>;

function toResult(data: Json | null): CommandResult {
  const value = (data ?? { ok: false, code: "unavailable" }) as unknown as Record<string, unknown>;
  return {
    ok: value.ok === true,
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    data: value,
  };
}

function currencyOf(value: string): SupportedCurrency {
  const currency = normalizeCurrency(value);
  if (!currency) throw new Error(`payments_repository: unsupported currency ${value}`);
  return currency;
}

type Row = Record<string, unknown>;

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) ? value : Number(value ?? 0);
}

function nullableStr(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function refundPolicyOf(value: unknown): RefundPolicyKind {
  switch (value) {
    case "full_before_start":
      return "full_before_start";
    case "full_within_7d_no_consumption":
      return "full_within_7d_no_consumption";
    case "non_refundable":
      return "non_refundable";
    default:
      return "full_within_24h";
  }
}

function providerOf(value: unknown): PaymentProviderId {
  return value === "flutterwave" ? "flutterwave" : "paystack";
}

export class PaymentsRepository {
  constructor(private readonly client: Client) {}

  // ---------------------------------------------------------------------------------------------
  // Settlement configuration and provider accounts.
  // ---------------------------------------------------------------------------------------------

  async settlementConfig(workspaceId: string): Promise<SettlementConfigRow[]> {
    const { data, error } = await this.client
      .from("payment_settlement_configs")
      .select("*")
      .eq("workspace_id", workspaceId);
    if (error) throw error;
    return ((data ?? []) as Row[]).map((row) => ({
      id: str(row.id),
      workspaceId: str(row.workspace_id),
      productId: nullableStr(row.product_id),
      settlementMethod: row.settlement_method === "direct_split" ? "direct_split" : "managed",
      commissionBps: num(row.commission_bps),
      commissionFlatMinor: num(row.commission_flat_minor),
      planCode: str(row.plan_code, "free"),
      processingFeeMode: row.processing_fee_mode === "customer_pays" ? "customer_pays" : "absorbed",
      processingFeeBps: num(row.processing_fee_bps),
      processingFeeCapMinor:
        typeof row.processing_fee_cap_minor === "number" ? row.processing_fee_cap_minor : null,
      refundPolicyKind: str(row.refund_policy_kind, "full_within_24h"),
      refundPolicySummary: str(row.refund_policy_summary),
      holdingDays: num(row.holding_days),
      instalments: row.instalments === "two_equal" ? "two_equal" : "none",
      withdrawalFeeBearer: row.withdrawal_fee_bearer === "platform" ? "platform" : "creator",
    }));
  }

  /** The configuration a product is sold with: its own, else the workspace default. */
  async effectiveSettlementConfig(productId: string): Promise<SettlementConfigRow | null> {
    const { data: product, error: productError } = await this.client
      .from("commerce_products")
      .select("workspace_id")
      .eq("id", productId)
      .maybeSingle();
    if (productError) throw productError;
    if (!product) return null;
    const configs = await this.settlementConfig(product.workspace_id);
    return (
      configs.find((config) => config.productId === productId) ??
      configs.find((config) => config.productId === null) ??
      null
    );
  }

  async saveSettlementConfig(input: {
    workspaceId: string;
    productId: string | null;
    settlementMethod: "managed" | "direct_split";
    commissionBps: number;
    commissionFlatMinor: number;
    planCode: string;
    processingFeeMode: "customer_pays" | "absorbed";
    processingFeeBps: number;
    processingFeeCapMinor: number | null;
    refundPolicyKind: string;
    refundPolicySummary: string;
    holdingDays: number;
    instalments: "none" | "two_equal";
    withdrawalFeeBearer: "creator" | "platform";
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_save_settlement_config", {
      p_workspace_id: input.workspaceId,
      p_product_id: input.productId,
      p_settlement_method: input.settlementMethod,
      p_commission_bps: input.commissionBps,
      p_commission_flat_minor: input.commissionFlatMinor,
      p_plan_code: input.planCode,
      p_processing_fee_mode: input.processingFeeMode,
      p_processing_fee_bps: input.processingFeeBps,
      p_processing_fee_cap_minor: input.processingFeeCapMinor,
      p_refund_policy_kind: input.refundPolicyKind,
      p_refund_policy_summary: input.refundPolicySummary,
      p_holding_days: input.holdingDays,
      p_instalments: input.instalments,
      p_withdrawal_fee_bearer: input.withdrawalFeeBearer,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async providerAccounts(workspaceId: string): Promise<ProviderAccountRow[]> {
    const { data, error } = await this.client
      .from("payment_provider_accounts")
      .select("*")
      .eq("workspace_id", workspaceId);
    if (error) throw error;
    return ((data ?? []) as Row[]).map((row) => ({
      id: str(row.id),
      workspaceId: str(row.workspace_id),
      provider: providerOf(row.provider),
      currency: currencyOf(str(row.currency, "GHS")),
      subaccountCode: str(row.subaccount_code),
      status:
        row.status === "verified" ? "verified" : row.status === "rejected" ? "rejected" : "pending",
      statusDetail: str(row.status_detail),
      resolvedAccountName: nullableStr(row.resolved_account_name),
      verifiedAt: nullableStr(row.verified_at),
    }));
  }

  async saveProviderAccount(input: {
    workspaceId: string;
    provider: PaymentProviderId;
    currency: SupportedCurrency;
    subaccountCode: string;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_save_provider_account", {
      p_workspace_id: input.workspaceId,
      p_provider: input.provider,
      p_currency: input.currency,
      p_subaccount_code: input.subaccountCode,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  /** Provider-led KYC: only the processor can move a provider account out of `pending`. */
  async setProviderAccountStatus(input: {
    providerAccountId: string;
    status: "verified" | "rejected" | "pending";
    detail: string;
    resolvedAccountName: string | null;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_set_provider_account_status", {
      p_provider_account_id: input.providerAccountId,
      p_status: input.status,
      p_detail: input.detail,
      p_resolved_account_name: input.resolvedAccountName,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  // ---------------------------------------------------------------------------------------------
  // Quotes.
  // ---------------------------------------------------------------------------------------------

  async saveQuote(input: {
    quoteKey: string;
    productId: string;
    workspaceId: string;
    buyerId: string;
    provider: PaymentProviderId;
    currency: SupportedCurrency;
    settlementMethod: "managed" | "direct_split";
    baseMinor: number;
    customerFeeMinor: number;
    totalMinor: number;
    commissionMinor: number;
    creatorNetMinor: number;
    processorFeeMinor: number;
    processingResidualMinor: number;
    commissionBps: number;
    commissionFlatMinor: number;
    processingFeeMode: string;
    processingFeeBps: number;
    refundPolicyKind: string;
    refundPolicySummary: string;
    holdingDays: number;
    disclosures: readonly string[];
    expiresAt: string;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_save_quote", {
      p_quote_key: input.quoteKey,
      p_product_id: input.productId,
      p_workspace_id: input.workspaceId,
      p_buyer_id: input.buyerId,
      p_provider: input.provider,
      p_currency: input.currency,
      p_settlement_method: input.settlementMethod,
      p_base_minor: input.baseMinor,
      p_customer_fee_minor: input.customerFeeMinor,
      p_total_minor: input.totalMinor,
      p_commission_minor: input.commissionMinor,
      p_creator_net_minor: input.creatorNetMinor,
      p_processor_fee_minor: input.processorFeeMinor,
      p_processing_residual_minor: input.processingResidualMinor,
      p_commission_bps: input.commissionBps,
      p_commission_flat_minor: input.commissionFlatMinor,
      p_processing_fee_mode: input.processingFeeMode,
      p_processing_fee_bps: input.processingFeeBps,
      p_refund_policy_kind: input.refundPolicyKind,
      p_refund_policy_summary: input.refundPolicySummary,
      p_holding_days: input.holdingDays,
      p_disclosures: [...input.disclosures],
      p_expires_at: input.expiresAt,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async quoteByKey(quoteKey: string): Promise<QuoteRow | null> {
    const { data, error } = await this.client
      .from("payment_checkout_quotes")
      .select("*")
      .eq("quote_key", quoteKey)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const row = data as Row;
    return {
      id: str(row.id),
      quoteKey: str(row.quote_key),
      productId: str(row.product_id),
      buyerId: str(row.buyer_id),
      provider: providerOf(row.provider),
      currency: currencyOf(str(row.currency, "GHS")),
      settlementMethod: row.settlement_method === "direct_split" ? "direct_split" : "managed",
      baseMinor: num(row.base_minor),
      customerFeeMinor: num(row.customer_fee_minor),
      totalMinor: num(row.total_minor),
      commissionMinor: num(row.commission_minor),
      creatorNetMinor: num(row.creator_net_minor),
      processorFeeMinor: num(row.processor_fee_minor),
      disclosures: Array.isArray(row.disclosures) ? (row.disclosures as string[]) : [],
      expiresAt: str(row.expires_at),
    };
  }

  // ---------------------------------------------------------------------------------------------
  // Ledger.
  // ---------------------------------------------------------------------------------------------

  /**
   * Post one balanced journal. The database refuses an unbalanced journal, a duplicate `journal_key`
   * and any line whose amount is not a positive integer, so a bug in a posting function cannot corrupt
   * the books quietly.
   */
  async postJournal(
    journal: Journal,
    input: { workspaceId: string | null; requestId: string },
  ): Promise<CommandResult> {
    const lines = journal.entries.map((entry) => ({
      accountCode: ledgerAccountCode(entry.account),
      accountType: entry.account.type,
      slug: entry.account.slug,
      ownerKind: entry.account.ownerKind,
      ownerId: entry.account.ownerId,
      currency: entry.account.currency,
      side: entry.side,
      amountMinor: entry.amountMinor,
      memo: entry.memo ?? "",
    }));
    const { data, error } = await this.client.rpc("payment_post_journal", {
      p_journal_key: journal.journalId,
      p_source_kind: journal.sourceKind,
      p_source_id: journal.sourceId,
      p_currency: journal.currency,
      p_workspace_id: input.workspaceId,
      p_lines: lines,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async ledgerAccounts(workspaceId: string): Promise<LedgerBalanceRow[]> {
    const { data, error } = await this.client.rpc("list_workspace_ledger_accounts", {
      p_workspace_id: workspaceId,
    });
    if (error) throw error;
    const value = (data ?? {}) as unknown as { ok?: boolean; accounts?: Row[] };
    if (value.ok !== true) return [];
    return (value.accounts ?? []).map((row) => ({
      accountCode: str(row.accountCode ?? row.account_code),
      accountType: str(row.accountType ?? row.account_type),
      slug: str(row.slug),
      ownerKind: str(row.ownerKind ?? row.owner_kind),
      ownerId: nullableStr(row.ownerId ?? row.owner_id),
      currency: currencyOf(str(row.currency, "GHS")),
      balanceMinor: num(row.balanceMinor ?? row.balance_minor),
    }));
  }

  async ledgerJournals(
    workspaceId: string,
    limit = 50,
  ): Promise<
    Readonly<{
      journalId: string;
      currency: string;
      entries: readonly { accountCode: string; side: string; amountMinor: number }[];
    }>[]
  > {
    const { data, error } = await this.client.rpc("list_workspace_ledger_journals", {
      p_workspace_id: workspaceId,
      p_limit: limit,
    });
    if (error) throw error;
    const value = (data ?? {}) as unknown as { ok?: boolean; journals?: Row[] };
    if (value.ok !== true) return [];
    return (value.journals ?? []).map((row) => ({
      journalId: str(row.journalId ?? row.journal_key),
      currency: str(row.currency, "GHS"),
      entries: Array.isArray(row.entries)
        ? (row.entries as Row[]).map((entry) => ({
            accountCode: str(entry.accountCode ?? entry.account_code),
            side: str(entry.side),
            amountMinor: num(entry.amountMinor ?? entry.amount_minor),
          }))
        : [],
    }));
  }

  // ---------------------------------------------------------------------------------------------
  // Refunds.
  // ---------------------------------------------------------------------------------------------

  // ---------------------------------------------------------------------------------------------
  // Orders, as the settlement layer needs them.
  // ---------------------------------------------------------------------------------------------

  /**
   * Read everything a settlement needs about an order. Service-role only: this crosses workspaces, so
   * it must never be reachable from a buyer's own session.
   */
  async orderById(orderId: string): Promise<OrderSettlementRow | null> {
    const { data, error } = await this.client
      .from("commerce_orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const row = data as Row;

    // A direct split sends the creator's share through the processor, so the subaccount it used is
    // read from the provider account recorded for that workspace at settlement time.
    let subaccountCode: string | null = null;
    if (row.settlement_method === "direct_split") {
      const { data: account, error: accountError } = await this.client
        .from("payment_provider_accounts")
        .select("subaccount_code")
        .eq("workspace_id", str(row.workspace_id))
        .eq("provider", str(row.provider))
        .eq("status", "verified")
        .maybeSingle();
      if (accountError) throw accountError;
      subaccountCode = nullableStr(account?.subaccount_code);
    }

    return {
      id: str(row.id),
      workspaceId: str(row.workspace_id),
      productId: str(row.product_id),
      buyerId: str(row.buyer_id),
      reference: str(row.reference),
      provider: providerOf(row.provider),
      currency: currencyOf(str(row.currency, "GHS")),
      status:
        row.status === "paid" || row.status === "refunded" || row.status === "failed"
          ? row.status
          : "pending",
      amountMinor: num(row.amount_minor),
      baseMinor: typeof row.base_minor === "number" ? row.base_minor : num(row.amount_minor),
      customerFeeMinor: num(row.customer_fee_minor),
      commissionMinor: num(row.commission_minor),
      providerFeeMinor: typeof row.provider_fee_minor === "number" ? row.provider_fee_minor : null,
      settlementMethod: row.settlement_method === "direct_split" ? "direct_split" : "managed",
      quoteKey: nullableStr(row.quote_key),
      refundPolicyKind: refundPolicyOf(row.refund_policy_kind),
      paidAt: nullableStr(row.paid_at),
      refundedMinor: num(row.refunded_minor),
      subaccountCode,
    };
  }

  async refundsForOrder(orderId: string): Promise<RefundRow[]> {
    const { data, error } = await this.client
      .from("payment_refunds")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return ((data ?? []) as Row[]).map(mapRefund);
  }

  async refundsForWorkspace(workspaceId: string, limit = 50): Promise<RefundRow[]> {
    const { data, error } = await this.client
      .from("payment_refunds")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return ((data ?? []) as Row[]).map(mapRefund);
  }

  async refundById(refundId: string): Promise<RefundRow | null> {
    const { data, error } = await this.client
      .from("payment_refunds")
      .select("*")
      .eq("id", refundId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapRefund(data as Row) : null;
  }

  async requestRefund(input: {
    orderId: string;
    amountMinor: number;
    commissionReversalMinor: number;
    reason: string;
    policyKind: string;
    actorId: string | null;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_request_refund", {
      p_order_id: input.orderId,
      p_amount_minor: input.amountMinor,
      p_commission_reversal_minor: input.commissionReversalMinor,
      p_reason: input.reason,
      p_policy_kind: input.policyKind,
      p_actor: input.actorId,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async setRefundState(input: {
    refundId: string;
    state: "approved" | "refused" | "processing" | "refunded" | "failed";
    providerReference: string | null;
    note: string;
    actorId: string | null;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_set_refund_state", {
      p_refund_id: input.refundId,
      p_state: input.state,
      p_provider_reference: input.providerReference,
      p_note: input.note,
      p_actor: input.actorId,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  // ---------------------------------------------------------------------------------------------
  // Disputes.
  // ---------------------------------------------------------------------------------------------

  /**
   * Disputes the processor has opened, on one workspace or on one order. A contested payment pauses
   * payouts, because paying a creator out of money a bank may claw back loses it twice.
   */
  async openDisputes(input: {
    workspaceId: string | null;
    orderId: string | null;
  }): Promise<DisputeRow[]> {
    const query = this.client
      .from("payment_disputes")
      .select("*")
      .in("state", ["open", "under_review"]);
    const scoped = input.orderId
      ? query.eq("order_id", input.orderId)
      : query.eq("workspace_id", input.workspaceId ?? "");
    const { data, error } = await scoped;
    if (error) throw error;
    return ((data ?? []) as Row[]).map(mapDispute);
  }

  async openDisputeCount(input: {
    workspaceId: string | null;
    orderId: string | null;
  }): Promise<number> {
    return (await this.openDisputes(input)).length;
  }

  async disputeById(disputeId: string): Promise<DisputeRow | null> {
    const { data, error } = await this.client
      .from("payment_disputes")
      .select("*")
      .eq("id", disputeId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapDispute(data as Row) : null;
  }

  async disputesForWorkspace(workspaceId: string, limit = 50): Promise<DisputeRow[]> {
    const { data, error } = await this.client
      .from("payment_disputes")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("opened_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return ((data ?? []) as Row[]).map(mapDispute);
  }

  async recordDispute(input: {
    orderId: string | null;
    workspaceId: string | null;
    provider: PaymentProviderId;
    providerDisputeId: string;
    providerReference: string | null;
    currency: SupportedCurrency;
    amountMinor: number;
    reason: string;
    dueAt: string | null;
    maxResponses: number;
    selfService: boolean;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_record_dispute", {
      p_order_id: input.orderId,
      p_workspace_id: input.workspaceId,
      p_provider: input.provider,
      p_provider_dispute_id: input.providerDisputeId,
      p_provider_reference: input.providerReference,
      p_currency: input.currency,
      p_amount_minor: input.amountMinor,
      p_reason: input.reason,
      p_due_at: input.dueAt,
      p_max_responses: input.maxResponses,
      p_self_service: input.selfService,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async setDisputeState(input: {
    disputeId: string;
    state: "under_review" | "won" | "lost" | "expired";
    note: string;
    actorId: string | null;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_set_dispute_state", {
      p_dispute_id: input.disputeId,
      p_state: input.state,
      p_note: input.note,
      p_actor: input.actorId,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  // ---------------------------------------------------------------------------------------------
  // Restrictions.
  // ---------------------------------------------------------------------------------------------

  async activeRestrictions(
    workspaceId: string,
  ): Promise<Readonly<{ id: string; scope: string; reason: string; detail: string }>[]> {
    const { data, error } = await this.client
      .from("payment_ledger_restrictions")
      .select("id, scope, reason, detail, expires_at")
      .eq("workspace_id", workspaceId)
      .is("cleared_at", null);
    if (error) throw error;
    const now = Date.now();
    return ((data ?? []) as Row[])
      .filter((row) => row.expires_at === null || Date.parse(str(row.expires_at)) > now)
      .map((row) => ({
        id: str(row.id),
        scope: str(row.scope),
        reason: str(row.reason),
        detail: str(row.detail),
      }));
  }

  async createRestriction(input: {
    workspaceId: string | null;
    buyerId: string | null;
    scope: "payouts" | "checkout" | "refunds" | "all";
    reason: string;
    detail: string;
    automatic: boolean;
    expiresAt: string | null;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_create_restriction", {
      p_workspace_id: input.workspaceId,
      p_buyer_id: input.buyerId,
      p_scope: input.scope,
      p_reason: input.reason,
      p_detail: input.detail,
      p_automatic: input.automatic,
      p_expires_at: input.expiresAt,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async clearRestriction(input: {
    restrictionId: string;
    note: string;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_clear_restriction", {
      p_restriction_id: input.restrictionId,
      p_note: input.note,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  // ---------------------------------------------------------------------------------------------
  // Payout destinations, schedules, runs and attempts.
  // ---------------------------------------------------------------------------------------------

  async destinations(workspaceId: string): Promise<PayoutDestinationRow[]> {
    const { data, error } = await this.client
      .from("payment_payout_destinations")
      .select("*")
      .eq("workspace_id", workspaceId);
    if (error) throw error;
    return ((data ?? []) as Row[]).map((row) => ({
      id: str(row.id),
      workspaceId: str(row.workspace_id),
      destinationType: row.destination_type === "mobile_money" ? "mobile_money" : "bank",
      provider: providerOf(row.provider),
      currency: currencyOf(str(row.currency, "GHS")),
      bankCode: str(row.bank_code),
      accountNumber: str(row.account_number),
      accountName: str(row.account_name),
      verified: row.verified === true,
      verifiedAt: nullableStr(row.verified_at),
      providerRecipientCode: nullableStr(row.provider_recipient_code),
    }));
  }

  async saveDestination(input: {
    workspaceId: string;
    destinationType: "bank" | "mobile_money";
    provider: PaymentProviderId;
    currency: SupportedCurrency;
    bankCode: string;
    accountNumber: string;
    accountName: string;
    verified: boolean;
    providerRecipientCode: string | null;
    requestId: string;
  }): Promise<CommandResult & { destinationId?: string }> {
    const { data, error } = await this.client.rpc("payment_save_payout_destination", {
      p_workspace_id: input.workspaceId,
      p_destination_type: input.destinationType,
      p_provider: input.provider,
      p_currency: input.currency,
      p_bank_code: input.bankCode,
      p_account_number: input.accountNumber,
      p_account_name: input.accountName,
      p_verified: input.verified,
      p_provider_recipient_code: input.providerRecipientCode,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    const result = toResult(data);
    const destinationId =
      typeof result.data?.destinationId === "string" ? result.data.destinationId : undefined;
    return { ...result, ...(destinationId ? { destinationId } : {}) };
  }

  async schedule(workspaceId: string): Promise<PayoutScheduleRow | null> {
    const { data, error } = await this.client
      .from("payment_payout_schedules")
      .select("*")
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const row = data as Row;
    let destination: { id: string; verified: boolean } | null = null;
    if (typeof row.destination_id === "string") {
      const { data: destinationRow, error: destinationError } = await this.client
        .from("payment_payout_destinations")
        .select("id, verified")
        .eq("id", row.destination_id)
        .maybeSingle();
      if (destinationError) throw destinationError;
      if (destinationRow)
        destination = { id: destinationRow.id, verified: destinationRow.verified === true };
    }
    return {
      id: str(row.id),
      workspaceId: str(row.workspace_id),
      cadence:
        row.cadence === "weekly" || row.cadence === "monthly" || row.cadence === "manual"
          ? row.cadence
          : "daily",
      weekday: typeof row.weekday === "number" ? row.weekday : null,
      dayOfMonth: typeof row.day_of_month === "number" ? row.day_of_month : null,
      platformMinimumMinor: num(row.platform_minimum_minor),
      providerMinimumMinor: num(row.provider_minimum_minor),
      withdrawalFeeBps: num(row.withdrawal_fee_bps),
      withdrawalFeeFlatMinor: num(row.withdrawal_fee_flat_minor),
      requiresAdminApproval: row.requires_admin_approval === true,
      maxAttempts: num(row.max_attempts),
      active: row.active === true,
      lastRunAt: nullableStr(row.last_run_at),
      destination,
    };
  }

  async saveSchedule(input: {
    workspaceId: string;
    destinationId: string | null;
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
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_save_payout_schedule", {
      p_workspace_id: input.workspaceId,
      p_destination_id: input.destinationId,
      p_cadence: input.cadence,
      p_weekday: input.weekday,
      p_day_of_month: input.dayOfMonth,
      p_platform_minimum_minor: input.platformMinimumMinor,
      p_provider_minimum_minor: input.providerMinimumMinor,
      p_withdrawal_fee_bps: input.withdrawalFeeBps,
      p_withdrawal_fee_flat_minor: input.withdrawalFeeFlatMinor,
      p_requires_admin_approval: input.requiresAdminApproval,
      p_max_attempts: input.maxAttempts,
      p_active: input.active,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async payoutRuns(
    workspaceId: string,
    limit = 25,
  ): Promise<
    Readonly<{
      id: string;
      windowKey: string;
      outcome: string;
      amountMinor: number;
      reason: string;
      createdAt: string;
    }>[]
  > {
    const { data, error } = await this.client
      .from("payment_payout_runs")
      .select("id, window_key, outcome, amount_minor, reason, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return ((data ?? []) as Row[]).map((row) => ({
      id: str(row.id),
      windowKey: str(row.window_key),
      outcome: str(row.outcome),
      amountMinor: num(row.amount_minor),
      reason: str(row.reason),
      createdAt: str(row.created_at),
    }));
  }

  /**
   * Record a run outcome. The unique `(schedule_id, window_key)` pair makes a repeated scheduler tick a
   * no-op instead of a second payout.
   */
  async recordRun(input: {
    scheduleId: string | null;
    workspaceId: string;
    windowKey: string;
    outcome: "started" | "completed" | "blocked" | "skipped";
    amountMinor: number;
    payoutId: string | null;
    reason: string;
    actorKind: "scheduler" | "creator" | "admin";
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_record_payout_run", {
      p_schedule_id: input.scheduleId,
      p_workspace_id: input.workspaceId,
      p_window_key: input.windowKey,
      p_outcome: input.outcome,
      p_amount_minor: input.amountMinor,
      p_payout_id: input.payoutId,
      p_reason: input.reason,
      p_actor_kind: input.actorKind,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  /**
   * Open a payout attempt *before* the transfer is sent.
   *
   * Without this row an interrupted request is invisible: the platform would not know whether money
   * left, and the only safe options would be to guess or to pay twice. Recording the attempt first
   * turns "we do not know" into a row that can be reconciled against the processor.
   */
  async createPayoutAttempt(input: {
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
    requestId: string;
  }): Promise<CommandResult & { payoutId?: string; duplicate?: boolean }> {
    const { data, error } = await this.client.rpc("payment_create_payout_attempt", {
      p_workspace_id: input.workspaceId,
      p_requested_by: input.requestedBy,
      p_amount_minor: input.amountMinor,
      p_fee_minor: input.feeMinor,
      p_fee_bearer: input.feeBearer,
      p_currency: input.currency,
      p_provider: input.provider,
      p_destination_type: input.destinationType,
      p_destination_label: input.destinationLabel,
      p_destination_id: input.destinationId,
      p_schedule_id: input.scheduleId,
      p_reference: input.reference,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    const result = toResult(data);
    const payoutId = typeof result.data?.payoutId === "string" ? result.data.payoutId : undefined;
    return {
      ...result,
      ...(payoutId ? { payoutId } : {}),
      ...(result.data?.duplicate === true ? { duplicate: true } : {}),
    };
  }

  async settlePayoutAttempt(input: {
    payoutId: string;
    status: "processing" | "paid" | "failed" | "cancelled";
    providerReference: string | null;
    reason: string;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_set_payout_state", {
      p_payout_id: input.payoutId,
      p_status: input.status,
      p_provider_reference: input.providerReference,
      p_reason: input.reason,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  /**
   * The person who owns a workspace. A payout row records who asked for it, and an automatic payout
   * records the owner, so a withdrawal always traces back to a real account.
   */
  async workspaceOwnerId(workspaceId: string): Promise<string | null> {
    const { data, error } = await this.client
      .from("workspace_memberships")
      .select("user_id, role, created_at")
      .eq("workspace_id", workspaceId)
      .eq("role", "owner")
      .order("created_at")
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return nullableStr((data as Row | null)?.user_id);
  }

  async openPayoutAttempts(workspaceId: string): Promise<PayoutAttemptRow[]> {
    const { data, error } = await this.client
      .from("commerce_payouts")
      .select(
        "id, workspace_id, requested_by, amount_minor, currency, provider, status, attempt, fee_minor, fee_bearer, provider_reference, created_at",
      )
      .eq("workspace_id", workspaceId)
      .in("status", ["pending", "processing"]);
    if (error) throw error;
    return ((data ?? []) as Row[]).map(mapPayoutAttempt);
  }

  /** One payout attempt, by id: the reference the processor echoed back to us. */
  async payoutAttemptById(payoutId: string): Promise<PayoutAttemptRow | null> {
    const { data, error } = await this.client
      .from("commerce_payouts")
      .select(
        "id, workspace_id, requested_by, amount_minor, currency, provider, status, attempt, fee_minor, fee_bearer, provider_reference, created_at",
      )
      .eq("id", payoutId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapPayoutAttempt(data as Row) : null;
  }

  // ---------------------------------------------------------------------------------------------
  // Reconciliation.
  // ---------------------------------------------------------------------------------------------

  async paymentEvents(input: {
    provider: PaymentProviderId;
    from: string;
    to: string;
  }): Promise<Readonly<{ reference: string | null; amountMinor: number | null; payload: Json }>[]> {
    const { data, error } = await this.client
      .from("commerce_payment_events")
      .select("reference, amount_minor, payload, created_at")
      .eq("provider", input.provider)
      .gte("created_at", input.from)
      .lte("created_at", input.to);
    if (error) throw error;
    return ((data ?? []) as Row[]).map((row) => ({
      reference: nullableStr(row.reference),
      amountMinor: typeof row.amount_minor === "number" ? row.amount_minor : null,
      payload: (row.payload ?? {}) as Json,
    }));
  }

  async saveReconciliation(input: {
    provider: PaymentProviderId;
    currency: SupportedCurrency;
    windowFrom: string;
    windowTo: string;
    processorRecords: number;
    ledgerRecords: number;
    matched: number;
    processorMinor: number;
    ledgerMinor: number;
    balanced: boolean;
    variances: unknown;
    requestId: string;
  }): Promise<CommandResult> {
    const { data, error } = await this.client.rpc("payment_save_reconciliation", {
      p_provider: input.provider,
      p_currency: input.currency,
      p_window_from: input.windowFrom,
      p_window_to: input.windowTo,
      p_processor_records: input.processorRecords,
      p_ledger_records: input.ledgerRecords,
      p_matched: input.matched,
      p_processor_minor: input.processorMinor,
      p_ledger_minor: input.ledgerMinor,
      p_balanced: input.balanced,
      p_variances: input.variances as Json,
      p_request_id: input.requestId,
    });
    if (error) throw error;
    return toResult(data);
  }

  async latestReconciliations(limit = 20): Promise<
    Readonly<{
      id: string;
      provider: string;
      currency: string;
      balanced: boolean;
      createdAt: string;
      variances: number;
    }>[]
  > {
    const { data, error } = await this.client
      .from("payment_reconciliations")
      .select("id, provider, currency, balanced, variances, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return ((data ?? []) as Row[]).map((row) => ({
      id: str(row.id),
      provider: str(row.provider),
      currency: str(row.currency),
      balanced: row.balanced === true,
      createdAt: str(row.created_at),
      variances: Array.isArray(row.variances) ? row.variances.length : 0,
    }));
  }
}

function mapPayoutAttempt(row: Row): PayoutAttemptRow {
  return {
    id: str(row.id),
    workspaceId: str(row.workspace_id),
    requestedBy: nullableStr(row.requested_by),
    amountMinor: num(row.amount_minor),
    currency: currencyOf(str(row.currency, "GHS")),
    provider: providerOf(row.provider),
    status:
      row.status === "processing"
        ? "processing"
        : row.status === "paid"
          ? "paid"
          : row.status === "failed"
            ? "failed"
            : row.status === "cancelled"
              ? "cancelled"
              : "pending",
    attempt: num(row.attempt),
    feeMinor: num(row.fee_minor),
    feeBearer: row.fee_bearer === "platform" ? "platform" : "creator",
    providerReference: nullableStr(row.provider_reference),
    createdAt: str(row.created_at),
  };
}

function mapRefund(row: Row): RefundRow {
  const state = row.state;
  return {
    id: str(row.id),
    orderId: str(row.order_id),
    workspaceId: str(row.workspace_id),
    buyerId: str(row.buyer_id),
    provider: providerOf(row.provider),
    currency: currencyOf(str(row.currency, "GHS")),
    amountMinor: num(row.amount_minor),
    commissionReversalMinor: num(row.commission_reversal_minor),
    reason: str(row.reason),
    state:
      state === "approved" ||
      state === "processing" ||
      state === "refunded" ||
      state === "refused" ||
      state === "failed"
        ? state
        : "requested",
    policyKind: str(row.policy_kind),
    requestedAt: str(row.requested_at),
    decidedAt: nullableStr(row.decided_at),
    processedAt: nullableStr(row.processed_at),
  };
}

function mapDispute(row: Row): DisputeRow {
  const state = row.state;
  return {
    id: str(row.id),
    orderId: nullableStr(row.order_id),
    workspaceId: nullableStr(row.workspace_id),
    provider: providerOf(row.provider),
    providerDisputeId: str(row.provider_dispute_id),
    currency: currencyOf(str(row.currency, "GHS")),
    amountMinor: num(row.amount_minor),
    state:
      state === "won" || state === "lost" || state === "expired" || state === "under_review"
        ? state
        : "open",
    dueAt: nullableStr(row.due_at),
    maxResponses: num(row.max_responses),
    responsesUsed: num(row.responses_used),
    selfService: row.self_service === true,
  };
}
