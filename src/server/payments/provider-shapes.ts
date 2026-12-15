/**
 * Pure request/response shapes of the Paystack and Flutterwave money APIs.
 *
 * Every function in this file is deterministic: it turns platform data into the exact JSON a provider
 * documents, or turns a provider payload into the few fields the ledger needs. Nothing here opens a
 * socket or reads a secret, so the shapes a unit test asserts are the shapes that are actually sent.
 *
 * The `server` file only supplies transport and credentials. Keeping the shapes separate is what makes
 * "we do not fabricate provider capabilities" checkable: a shape exists only because a documented
 * endpoint takes it.
 */

import { majorToMinor, minorToMajor } from "./money-minor";
import type { SupportedCurrency } from "./payment-currency";

export type ProcessorId = "paystack" | "flutterwave";

// -------------------------------------------------------------------------------------------------
// Shared destination shape.
// -------------------------------------------------------------------------------------------------

export type ProviderDestination = Readonly<{
  type: "bank" | "mobile_money";
  /** Account holder or wallet name. */
  name: string;
  accountNumber: string;
  /** Bank code for a bank account, or the mobile-money network code for a wallet. */
  bankCode: string;
  currency: string;
}>;

// -------------------------------------------------------------------------------------------------
// Paystack.
// -------------------------------------------------------------------------------------------------

/**
 * Paystack recipient types for the rails Ghana uses.
 *
 * `ghipss` is the Ghana interbank settlement rail, `mobile_money` is a wallet and `nuban`/`basa` are the
 * Nigerian and South African bank schemes. Bank of Ghana settlement accounts cannot receive transfers,
 * so they are rejected before a recipient is created instead of failing at transfer time.
 */
export function paystackRecipientType(destination: ProviderDestination): string {
  if (destination.type === "mobile_money") return "mobile_money";
  if (destination.currency === "NGN") return "nuban";
  if (destination.currency === "ZAR") return "basa";
  return "ghipss";
}

export function buildPaystackRecipientBody(input: {
  destination: ProviderDestination;
}): Record<string, string> {
  return {
    type: paystackRecipientType(input.destination),
    name: input.destination.name,
    account_number: input.destination.accountNumber,
    bank_code: input.destination.bankCode,
    currency: input.destination.currency,
  };
}

export function buildPaystackTransferBody(input: {
  recipientCode: string;
  amountMinor: number;
  currency: string;
  reason: string;
  reference: string;
}): Record<string, unknown> {
  return {
    source: "balance",
    amount: input.amountMinor,
    recipient: input.recipientCode,
    reason: input.reason,
    reference: input.reference,
    currency: input.currency,
  };
}

/** The recipient code a Paystack recipient creation returns, or null when the payload is not usable. */
export function parsePaystackRecipient(body: Record<string, unknown>): Readonly<{
  recipientCode: string;
  type: string;
}> | null {
  const data = asRecord(body.data);
  const recipientCode = String(data.recipient_code ?? "").trim();
  if (recipientCode === "") return null;
  return Object.freeze({ recipientCode, type: String(data.type ?? "") });
}

/**
 * The split instruction Paystack takes on `transaction/initialize`.
 *
 * `subaccount` routes the creator share; `transaction_charge` is a flat amount the platform keeps. A
 * percentage split is expressed as a flat charge computed from the amount, because a split payment
 * cannot be reversed by a refund, so the exact figure must be fixed before the charge.
 */
export function buildPaystackSplitInstruction(input: {
  subaccountCode: string;
  platformShareMinor: number;
  /** Paystack takes the transaction charge in the currency's subunit, like the amount. */
  currency: string;
}): Record<string, unknown> {
  if (!Number.isInteger(input.platformShareMinor) || input.platformShareMinor < 0) {
    throw new Error("paystack_split_invalid_amount");
  }
  return {
    subaccount: input.subaccountCode,
    transaction_charge: input.platformShareMinor,
    bearer: "subaccount",
    currency: input.currency,
  };
}

/** A transfer as Paystack reports it through `GET /transfer/verify/:reference`. */
export function parsePaystackTransferStatus(body: Record<string, unknown>): Readonly<{
  status: string;
  amountMinor: number;
  currency: string;
  recipientCode: string | null;
}> | null {
  const data = asRecord(body.data);
  const status = String(data.status ?? "").toLowerCase();
  if (status === "") return null;
  const recipient = asRecord(data.recipient);
  const recipientCode = String(recipient.recipient_code ?? "").trim();
  return Object.freeze({
    status,
    amountMinor: Number(data.amount ?? 0),
    currency: String(data.currency ?? "").toUpperCase(),
    recipientCode: recipientCode === "" ? null : recipientCode,
  });
}

// -------------------------------------------------------------------------------------------------
// Flutterwave.
// -------------------------------------------------------------------------------------------------

export function buildFlutterwaveTransferBody(input: {
  destination: ProviderDestination;
  amountMinor: number;
  currency: string;
  reason: string;
  reference: string;
}): Record<string, unknown> {
  return {
    account_bank: input.destination.bankCode,
    account_number: input.destination.accountNumber,
    amount: minorToMajor(input.amountMinor),
    currency: input.currency,
    narration: input.reason,
    reference: input.reference,
    beneficiary_name: input.destination.name,
  };
}

/**
 * The subaccount fields Flutterwave documents for routing a share at charge time.
 *
 * A Flutterwave subaccount (id `RS_…`) is configured with a `split_type` (`percentage` or `flat`) and an
 * optional `split_value`. The payment call carries the subaccount ids, so the split itself lives on the
 * subaccount, not on each charge.
 */
export function buildFlutterwaveSubaccountBody(input: {
  accountName: string;
  email: string;
  destination: ProviderDestination;
  splitType: "percentage" | "flat";
  splitValue: number;
  country: string;
}): Record<string, unknown> {
  if (
    (input.splitType === "percentage" && (input.splitValue < 0 || input.splitValue > 100)) ||
    input.splitValue < 0
  ) {
    throw new Error("flutterwave_split_invalid_value");
  }
  return {
    account_bank: input.destination.bankCode,
    account_number: input.destination.accountNumber,
    business_name: input.accountName,
    business_email: input.email,
    country: input.country,
    split_type: input.splitType,
    split_value: input.splitValue,
  };
}

export function buildFlutterwaveChargeBody(input: {
  reference: string;
  amountMinor: number;
  currency: string;
  email: string;
  name: string;
  callbackUrl: string;
  description: string;
  subaccounts?: readonly Readonly<{ id: string; transactionSplitRatio?: number }>[];
}): Record<string, unknown> {
  const body: Record<string, unknown> = {
    tx_ref: input.reference,
    amount: minorToMajor(input.amountMinor),
    currency: input.currency,
    redirect_url: input.callbackUrl,
    payment_options: "card,mobilemoney,banktransfer",
    customer: { email: input.email, name: input.name },
    customizations: { title: "The Scenes", description: input.description },
  };
  if (input.subaccounts && input.subaccounts.length > 0) {
    body.subaccounts = input.subaccounts.map((subaccount) =>
      subaccount.transactionSplitRatio === undefined
        ? { id: subaccount.id }
        : { id: subaccount.id, transaction_split_ratio: subaccount.transactionSplitRatio },
    );
  }
  return body;
}

export function parseFlutterwaveTransferStatus(body: Record<string, unknown>): Readonly<{
  status: string;
  amountMinor: number;
  currency: string;
  providerReference: string;
}> | null {
  const data = asRecord(body.data);
  const status = String(data.status ?? "").toUpperCase();
  if (status === "") return null;
  return Object.freeze({
    status,
    amountMinor: majorToMinor(Number(data.amount ?? 0)),
    currency: String(data.currency ?? "").toUpperCase(),
    providerReference: String(data.id ?? data.reference ?? ""),
  });
}

// -------------------------------------------------------------------------------------------------
// Bank lists.
// -------------------------------------------------------------------------------------------------

export type BankOption = Readonly<{
  /** Code to send back as `bankCode` / `account_bank`. */
  code: string;
  name: string;
  currency: SupportedCurrency;
  kind: "bank" | "mobile_money" | "ussd";
}>;

/**
 * Reduce a provider bank list to the entries a creator may choose.
 *
 * The list is filtered to the currencies the platform settles in and to the rails the capability
 * registry admits for that provider. Nothing is invented: if the provider lists no Ghana mobile-money
 * networks, the UI has no mobile-money option.
 */
export function normalizeBankList(
  entries: readonly Record<string, unknown>[],
  input: Readonly<{
    country: string;
    currencies: readonly SupportedCurrency[];
    includeMobileMoney: boolean;
  }>,
): readonly BankOption[] {
  const seen = new Set<string>();
  const options: BankOption[] = [];
  for (const entry of entries) {
    const country = String(entry.country ?? "").toUpperCase();
    if (country !== "" && country !== input.country.toUpperCase()) continue;
    const currency = String(entry.currency ?? "").toUpperCase() as SupportedCurrency;
    if (!input.currencies.includes(currency)) continue;
    const code = String(entry.code ?? "").trim();
    const name = String(entry.name ?? "").trim();
    if (code === "" || name === "") continue;
    const type = String(entry.type ?? "bank").toLowerCase();
    const kind: BankOption["kind"] =
      type === "mobile_money" ? "mobile_money" : type === "ussd" ? "ussd" : "bank";
    if (kind === "mobile_money" && !input.includeMobileMoney) continue;
    const key = `${kind}:${code}:${currency}`;
    if (seen.has(key)) continue;
    seen.add(key);
    options.push(Object.freeze({ code, name, currency, kind }));
  }
  return Object.freeze(options);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}
