/**
 * Message types the payments surfaces raise, kept separate from any database or provider module so a
 * caller can import them (including from a component's error boundary) without pulling in a server
 * dependency.
 */

export class JournalPostError extends Error {
  constructor(
    readonly journalId: string,
    readonly code: string,
  ) {
    super(`The payment ledger refused journal ${journalId} (${code}).`);
    this.name = "JournalPostError";
  }
}

export class SettlementConfigError extends Error {
  constructor(
    readonly code:
      | "not_configured"
      | "provider_account_missing"
      | "provider_account_pending"
      | "capability_rejected"
      | "invalid_commission",
    message: string,
  ) {
    super(message);
    this.name = "SettlementConfigError";
  }
}

export class RefundError extends Error {
  constructor(
    readonly code:
      | "policy_refused"
      | "exceeds_remaining"
      | "not_paid"
      | "already_refunded"
      | "provider_rejected"
      | "ledger_rejected",
    message: string,
  ) {
    super(message);
    this.name = "RefundError";
  }
}

export class PayoutError extends Error {
  constructor(
    readonly code:
      | "below_minimum"
      | "destination_unverified"
      | "restricted"
      | "insufficient_balance"
      | "provider_unavailable"
      | "provider_rejected"
      | "ambiguous_transfer"
      | "attempts_exhausted"
      | "not_due"
      | "already_ran"
      | "needs_approval",
    message: string,
  ) {
    super(message);
    this.name = "PayoutError";
  }
}
