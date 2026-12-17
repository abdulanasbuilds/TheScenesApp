import "@tanstack/react-start/server-only";
import { PublicAppError } from "../../features/shared/safe-handler";
import { readRuntimeEnv, type RuntimeEnvSource } from "../runtime-env.server";
import { majorToMinor, minorToMajor } from "./money-minor";
import {
  isPaymentProviderReady,
  readPaymentConfig,
  readPaymentSecret,
  type PaymentProviderId,
} from "./payment-config.server";

/**
 * Provider-agnostic payment adapter for Paystack and Flutterwave.
 *
 * The rest of the application talks to this interface, never to a vendor SDK. Each method maps our
 * integer-minor-unit money to the provider's expected representation:
 *
 *   * Paystack expects the amount in the currency's subunit (pesewas, kobo, cents).
 *   * Flutterwave expects the amount in major units (cedis, naira, dollars).
 *
 * Everything is server-only: secrets are read from the runtime environment, a missing processor
 * raises a configuration error (never a fake success), and provider responses are reduced to the few
 * fields the ledger needs. Raw provider payloads are never returned to the browser.
 */

export type InitializePaymentInput = Readonly<{
  reference: string;
  amountMinor: number;
  currency: string;
  email: string;
  name: string;
  callbackUrl: string;
  description: string;
}>;

export type InitializePaymentResult = Readonly<{
  authorizationUrl: string;
  providerReference: string;
}>;

export type VerifiedPaymentStatus = "paid" | "failed" | "pending";

export type VerifiedPayment = Readonly<{
  status: VerifiedPaymentStatus;
  amountMinor: number;
  currency: string;
  providerReference: string;
}>;

export type RefundInput = Readonly<{
  providerReference: string;
  amountMinor: number;
  reason: string;
}>;

export type RefundOutcome = Readonly<{
  status: "processed" | "pending" | "failed";
  providerReference: string;
}>;

/** A creator's withdrawal destination, in the shape the provider adapters need. */
export type PayoutDestination = Readonly<{
  type: "bank" | "mobile_money";
  name: string;
  accountNumber: string;
  /** Bank code for a bank account, or the mobile-money network code for a wallet. */
  bankCode: string;
  currency: string;
}>;

export type PayoutStatus = "processing" | "paid" | "failed";

export type PayoutResult = Readonly<{
  providerReference: string;
  status: PayoutStatus;
}>;

/** A single withdrawal for one creator: the destination plus the money and a caller-chosen reference. */
export type PayoutInput = Readonly<{
  destination: PayoutDestination;
  amountMinor: number;
  currency: string;
  reason: string;
  reference: string;
}>;

/** A processor transfer notification, reduced to the payout it settles and the resulting state. */
export type TransferEvent = Readonly<{
  reference: string;
  status: PayoutStatus;
  providerReference: string;
}>;

export type WebhookEvent = Readonly<{
  eventType: string;
  eventId: string;
  reference: string;
  amountMinor: number;
  currency: string;
  providerReference: string;
  status: VerifiedPaymentStatus;
}>;

/**
 * A chargeback the processor announced, or null when the delivery is something else.
 *
 * Paystack raises `charge.dispute.create` and Flutterwave raises `chargeback.*`. Nothing here decides
 * whether the dispute is fair — it only says which payment is being contested, for how much, and how
 * long the processor gives us to answer.
 */
export type DisputeEvent = Readonly<{
  providerDisputeId: string;
  providerReference: string | null;
  amountMinor: number;
  currency: string;
  /** Paystack documents a 16-hour answer window and 3 responses. Flutterwave routes them to support. */
  dueAt: string | null;
  maxResponses: number;
  selfService: boolean;
  reason: string;
}>;

export function parseDisputeEvent(
  provider: "paystack" | "flutterwave",
  rawBody: string,
): DisputeEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const payload = asRecord(parsed);
  const eventName = String(payload.event ?? "").toLowerCase();
  if (!eventName.includes("dispute") && !eventName.includes("chargeback")) return null;

  const data = asRecord(payload.data);
  const providerDisputeId = String(
    data.id ?? data.dispute_id ?? data.chargeback_id ?? data.reference ?? "",
  ).trim();
  if (providerDisputeId === "") return null;

  const amount =
    provider === "paystack" ? Number(data.amount ?? data.disputed_amount) : Number(data.amount);
  const currency = String(data.currency ?? data.currency_code ?? "").toUpperCase();

  // The answer window is counted from the processor's own opening time, not from when we heard.
  const openedAt = Date.parse(String(data.created_at ?? data.createdAt ?? "")) || Date.now();
  const windowHours = provider === "paystack" ? 16 : 0;
  const dueAt = windowHours > 0 ? new Date(openedAt + windowHours * 3_600_000).toISOString() : null;

  return Object.freeze({
    providerDisputeId: `${provider}:${providerDisputeId}`,
    providerReference: data.transaction_reference
      ? String(data.transaction_reference)
      : data.reference
        ? String(data.reference)
        : null,
    amountMinor: provider === "paystack" ? Math.round(amount) : majorToMinor(amount),
    currency,
    dueAt,
    maxResponses: provider === "paystack" ? 3 : 0,
    selfService: provider === "paystack",
    reason: String(data.category ?? data.reason ?? eventName),
  });
}

const REQUEST_TIMEOUT_MS = 15_000;
const PAYSTACK_BASE = "https://api.paystack.co";
const FLUTTERWAVE_BASE = "https://api.flutterwave.com";

export class PaymentProviderError extends Error {
  constructor(
    readonly provider: PaymentProviderId,
    readonly operation: string,
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "PaymentProviderError";
  }
}

// -------------------------------------------------------------------------------------------------
// Pure money and status helpers (exported for unit tests).
// -------------------------------------------------------------------------------------------------

/** Flutterwave charges in major units; convert the platform's integer minor units to a 2-dp value. */
export { minorToMajor };

/** Flutterwave reports major units; convert back to integer minor units exactly. */
export { majorToMinor };

export function normalizePaystackStatus(value: unknown): VerifiedPaymentStatus {
  const status = String(value ?? "").toLowerCase();
  if (status === "success") return "paid";
  if (status === "failed" || status === "reversed") return "failed";
  return "pending";
}

export function normalizeFlutterwaveStatus(value: unknown): VerifiedPaymentStatus {
  const status = String(value ?? "").toLowerCase();
  if (status === "successful" || status === "completed") return "paid";
  if (status === "failed") return "failed";
  return "pending";
}

/**
 * Payout (money-out) normalisation and request bodies.
 *
 * A payout is the only place the platform moves money outward, so the request shapes are pure
 * functions a unit test can assert directly. Paystack needs a recipient created first and then a
 * transfer from that recipient; Flutterwave is one documented `POST /v3/transfers` with the account
 * number and bank/network code. Building the wrong body would send a creator's money to the wrong
 * account, so each shape is constructed explicitly rather than inline in the transport call.
 */
export function normalizePaystackTransferStatus(value: unknown): PayoutStatus {
  // Paystack documents `pending`, `success`, `failed`, `reversed`, `abandoned` and `otp` for a transfer.
  // `otp` means Paystack is waiting for a one-time code, so the money has not moved: still processing.
  const status = String(value ?? "").toLowerCase();
  if (status === "success") return "paid";
  if (status === "failed" || status === "reversed" || status === "abandoned") return "failed";
  return "processing";
}

export function normalizeFlutterwaveTransferStatus(value: unknown): PayoutStatus {
  const status = String(value ?? "").toLowerCase();
  if (status === "successful" || status === "completed") return "paid";
  if (status === "failed") return "failed";
  return "processing";
}

/** The Paystack recipient type for a destination: a mobile wallet, or a country bank scheme. */
export function paystackRecipientType(destination: PayoutDestination): string {
  if (destination.type === "mobile_money") return "mobile_money";
  if (destination.currency === "NGN") return "nuban";
  if (destination.currency === "ZAR") return "basa";
  return "ghipss";
}

export function buildPaystackRecipientBody(input: {
  destination: PayoutDestination;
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

/**
 * Flutterwave takes the destination directly in the transfer call: `account_bank` is the bank code for
 * a bank account or the mobile-money network code for a wallet, and `account_number` is the account or
 * wallet number. There is no separate recipient step.
 */
export function buildFlutterwaveTransferBody(input: {
  destination: PayoutDestination;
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

/** Constant-time comparison for signatures and webhook hashes. */
export function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

/** Paystack signs the raw webhook body with HMAC-SHA512 using the secret key. */
export async function hmacSha512Hex(secret: string, body: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyPaystackSignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): Promise<boolean> {
  if (!signature) return false;
  const expected = await hmacSha512Hex(secret, rawBody);
  return timingSafeEqual(expected, signature.trim().toLowerCase());
}

export function verifyFlutterwaveHash(headerHash: string | null, configuredHash: string): boolean {
  if (!headerHash || !configuredHash) return false;
  return timingSafeEqual(headerHash.trim(), configuredHash.trim());
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function parsePaystackWebhook(rawBody: string): WebhookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const payload = asRecord(parsed);
  const data = asRecord(payload.data);
  const reference = String(data.reference ?? "").trim();
  const amount = Number(data.amount);
  if (reference === "" || !Number.isFinite(amount)) return null;

  const eventType = String(payload.event ?? "unknown");
  return Object.freeze({
    eventType,
    eventId: `${eventType}:${String(data.id ?? reference)}`,
    reference,
    amountMinor: Math.round(amount),
    currency: String(data.currency ?? "").toUpperCase(),
    providerReference: String(data.reference ?? data.id ?? ""),
    status: normalizePaystackStatus(data.status),
  });
}

export function parseFlutterwaveWebhook(rawBody: string): WebhookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const payload = asRecord(parsed);
  const data = asRecord(payload.data);
  const reference = String(data.tx_ref ?? "").trim();
  const amount = Number(data.amount);
  if (reference === "" || !Number.isFinite(amount)) return null;

  const eventType = String(payload["event.type"] ?? payload.event ?? "unknown");
  return Object.freeze({
    eventType,
    eventId: `${eventType}:${String(data.id ?? reference)}`,
    reference,
    amountMinor: majorToMinor(amount),
    currency: String(data.currency ?? "").toUpperCase(),
    providerReference: String(data.id ?? reference),
    status: normalizeFlutterwaveStatus(data.status),
  });
}

/**
 * A Paystack transfer notification, or null when the delivery is a charge event.
 *
 * Paystack reuses `data.reference` for both charges and transfers, so the event name — which is
 * `transfer.success` / `transfer.failed` / `transfer.reversed` — is the discriminator. The reference
 * we sent when initiating the payout is echoed back, which is how the payout is found again.
 */
export function parsePaystackTransferEvent(rawBody: string): TransferEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const payload = asRecord(parsed);
  const eventType = String(payload.event ?? "");
  if (!eventType.startsWith("transfer.")) return null;
  const data = asRecord(payload.data);
  const reference = String(data.reference ?? "").trim();
  if (reference === "") return null;
  return Object.freeze({
    reference,
    status: normalizePaystackTransferStatus(data.status),
    providerReference: String(data.transfer_code ?? data.id ?? reference),
  });
}

/** A Flutterwave transfer notification, or null when the delivery is a charge event. */
export function parseFlutterwaveTransferEvent(rawBody: string): TransferEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const payload = asRecord(parsed);
  const eventName = String(payload.event ?? "");
  const category = String(payload["event.type"] ?? "");
  if (category !== "Transfer" && !eventName.startsWith("transfer.")) return null;
  const data = asRecord(payload.data);
  const reference = String(data.reference ?? "").trim();
  if (reference === "") return null;
  return Object.freeze({
    reference,
    status: normalizeFlutterwaveTransferStatus(data.status),
    providerReference: String(data.id ?? reference),
  });
}

// -------------------------------------------------------------------------------------------------
// HTTP transport.
// -------------------------------------------------------------------------------------------------

async function requestJson(
  provider: PaymentProviderId,
  operation: string,
  url: string,
  init: RequestInit,
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    throw new PaymentProviderError(provider, operation, `${provider} could not be reached.`, true);
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    throw new PaymentProviderError(
      provider,
      operation,
      `${provider} rejected the request (HTTP ${response.status}).`,
      response.status >= 500 || response.status === 429,
    );
  }

  return asRecord(parsed);
}

function providerUnavailable(provider: PaymentProviderId): never {
  const config = readPaymentConfig()[provider];
  throw new PublicAppError(
    "UNAVAILABLE",
    `${config.label} is not configured yet. Add its API keys to enable payments.`,
  );
}

// -------------------------------------------------------------------------------------------------
// Provider implementations.
// -------------------------------------------------------------------------------------------------

class PaystackProvider {
  readonly id = "paystack" as const;

  constructor(private readonly secretKey: string) {}

  private headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.secretKey}`,
      "Content-Type": "application/json",
    };
  }

  async initialize(input: InitializePaymentInput): Promise<InitializePaymentResult> {
    const body = await requestJson(
      this.id,
      "initialize",
      `${PAYSTACK_BASE}/transaction/initialize`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          email: input.email,
          amount: input.amountMinor,
          currency: input.currency,
          reference: input.reference,
          callback_url: input.callbackUrl,
          channels: ["card", "mobile_money", "bank", "ussd", "bank_transfer"],
          metadata: { description: input.description, customerName: input.name },
        }),
      },
    );
    if (body.status !== true) {
      throw new PaymentProviderError(this.id, "initialize", "Paystack rejected the payment.");
    }
    const data = asRecord(body.data);
    const authorizationUrl = String(data.authorization_url ?? "");
    if (authorizationUrl === "") {
      throw new PaymentProviderError(this.id, "initialize", "Paystack returned no checkout URL.");
    }
    return Object.freeze({
      authorizationUrl,
      providerReference: String(data.reference ?? input.reference),
    });
  }

  async verify(reference: string): Promise<VerifiedPayment> {
    const body = await requestJson(
      this.id,
      "verify",
      `${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`,
      { method: "GET", headers: this.headers() },
    );
    if (body.status !== true) {
      throw new PaymentProviderError(this.id, "verify", "Paystack could not verify the payment.");
    }
    const data = asRecord(body.data);
    return Object.freeze({
      status: normalizePaystackStatus(data.status),
      amountMinor: Math.round(Number(data.amount ?? 0)),
      currency: String(data.currency ?? "").toUpperCase(),
      providerReference: String(data.reference ?? reference),
    });
  }

  async refund(input: RefundInput): Promise<RefundOutcome> {
    const body = await requestJson(this.id, "refund", `${PAYSTACK_BASE}/refund`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ transaction: input.providerReference, amount: input.amountMinor }),
    });
    if (body.status !== true) {
      throw new PaymentProviderError(this.id, "refund", "Paystack rejected the refund.");
    }
    const data = asRecord(body.data);
    const status = String(data.status ?? "pending").toLowerCase();
    return Object.freeze({
      status: status === "processed" ? "processed" : status === "failed" ? "failed" : "pending",
      providerReference: String(data.id ?? input.providerReference),
    });
  }

  /**
   * Ask Paystack for the state of a transfer already sent. Paystack identifies a transfer either by its
   * own transfer code or by the reference the platform supplied, so both are tried before reporting the
   * payout as unresolved.
   */
  async transferStatus(reference: string): Promise<PayoutResult> {
    for (const path of [
      `${PAYSTACK_BASE}/transfer/${encodeURIComponent(reference)}`,
      `${PAYSTACK_BASE}/transfer/verify/${encodeURIComponent(reference)}`,
    ]) {
      let body: Record<string, unknown>;
      try {
        body = await requestJson(this.id, "transfer-status", path, {
          method: "GET",
          headers: this.headers(),
        });
      } catch (error) {
        if (error instanceof PaymentProviderError && error.message.includes("HTTP 404")) continue;
        throw error;
      }
      if (body.status !== true) continue;
      const data = asRecord(body.data);
      return Object.freeze({
        providerReference: String(data.transfer_code ?? data.reference ?? reference),
        status: normalizePaystackTransferStatus(data.status),
      });
    }
    throw new PaymentProviderError(
      this.id,
      "transfer-status",
      "Paystack could not report the withdrawal.",
    );
  }

  async payout(input: PayoutInput): Promise<PayoutResult> {
    const recipientBody = await requestJson(
      this.id,
      "transfer-recipient",
      `${PAYSTACK_BASE}/transferrecipient`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(buildPaystackRecipientBody({ destination: input.destination })),
      },
    );
    if (recipientBody.status !== true) {
      throw new PaymentProviderError(
        this.id,
        "transfer-recipient",
        "Paystack rejected the withdrawal destination.",
      );
    }
    const recipient = asRecord(recipientBody.data);
    const recipientCode = String(recipient.recipient_code ?? "");
    if (recipientCode === "") {
      throw new PaymentProviderError(
        this.id,
        "transfer-recipient",
        "Paystack returned no recipient code.",
      );
    }

    const body = await requestJson(this.id, "transfer", `${PAYSTACK_BASE}/transfer`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(
        buildPaystackTransferBody({
          recipientCode,
          amountMinor: input.amountMinor,
          currency: input.currency,
          reason: input.reason,
          reference: input.reference,
        }),
      ),
    });
    if (body.status !== true) {
      throw new PaymentProviderError(this.id, "transfer", "Paystack rejected the withdrawal.");
    }
    const data = asRecord(body.data);
    return Object.freeze({
      providerReference: String(data.transfer_code ?? data.reference ?? input.reference),
      status: normalizePaystackTransferStatus(data.status),
    });
  }
}

class FlutterwaveProvider {
  readonly id = "flutterwave" as const;

  constructor(private readonly secretKey: string) {}

  private headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.secretKey}`,
      "Content-Type": "application/json",
    };
  }

  async initialize(input: InitializePaymentInput): Promise<InitializePaymentResult> {
    const body = await requestJson(this.id, "initialize", `${FLUTTERWAVE_BASE}/v3/payments`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        tx_ref: input.reference,
        amount: minorToMajor(input.amountMinor),
        currency: input.currency,
        redirect_url: input.callbackUrl,
        payment_options: "card,mobilemoney,ussd,banktransfer",
        customer: { email: input.email, name: input.name },
        customizations: { title: "The Scenes", description: input.description },
      }),
    });
    if (String(body.status ?? "").toLowerCase() !== "success") {
      throw new PaymentProviderError(this.id, "initialize", "Flutterwave rejected the payment.");
    }
    const data = asRecord(body.data);
    const authorizationUrl = String(data.link ?? "");
    if (authorizationUrl === "") {
      throw new PaymentProviderError(
        this.id,
        "initialize",
        "Flutterwave returned no checkout URL.",
      );
    }
    return Object.freeze({
      authorizationUrl,
      providerReference: input.reference,
    });
  }

  async verify(reference: string): Promise<VerifiedPayment> {
    const body = await requestJson(
      this.id,
      "verify",
      `${FLUTTERWAVE_BASE}/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
      { method: "GET", headers: this.headers() },
    );
    if (String(body.status ?? "").toLowerCase() !== "success") {
      throw new PaymentProviderError(
        this.id,
        "verify",
        "Flutterwave could not verify the payment.",
      );
    }
    const data = asRecord(body.data);
    return Object.freeze({
      status: normalizeFlutterwaveStatus(data.status),
      amountMinor: majorToMinor(Number(data.amount ?? 0)),
      currency: String(data.currency ?? "").toUpperCase(),
      providerReference: String(data.id ?? reference),
    });
  }

  async refund(input: RefundInput): Promise<RefundOutcome> {
    const body = await requestJson(
      this.id,
      "refund",
      `${FLUTTERWAVE_BASE}/v3/transactions/${encodeURIComponent(input.providerReference)}/refund`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ amount: minorToMajor(input.amountMinor) }),
      },
    );
    if (String(body.status ?? "").toLowerCase() !== "success") {
      throw new PaymentProviderError(this.id, "refund", "Flutterwave rejected the refund.");
    }
    const data = asRecord(body.data);
    const status = String(data.status ?? "pending").toLowerCase();
    return Object.freeze({
      status: status === "completed" ? "processed" : status === "failed" ? "failed" : "pending",
      providerReference: String(data.id ?? input.providerReference),
    });
  }

  /**
   * Ask the provider for the current state of a transfer that was already sent. This is the only safe
   * way to resolve an ambiguous payout (a timeout or a 5xx after the request left the building): the
   * platform never re-sends a transfer it cannot account for.
   */
  async transferStatus(reference: string): Promise<PayoutResult> {
    const body = await requestJson(
      this.id,
      "transfer-status",
      `${FLUTTERWAVE_BASE}/v3/transfers/${encodeURIComponent(reference)}`,
      { method: "GET", headers: this.headers() },
    );
    if (String(body.status ?? "").toLowerCase() !== "success") {
      throw new PaymentProviderError(
        this.id,
        "transfer-status",
        "Flutterwave could not report the withdrawal.",
      );
    }
    const data = asRecord(body.data);
    return Object.freeze({
      providerReference: String(data.id ?? reference),
      status: normalizeFlutterwaveTransferStatus(data.status),
    });
  }

  async payout(input: PayoutInput): Promise<PayoutResult> {
    const body = await requestJson(this.id, "transfer", `${FLUTTERWAVE_BASE}/v3/transfers`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(
        buildFlutterwaveTransferBody({
          destination: input.destination,
          amountMinor: input.amountMinor,
          currency: input.currency,
          reason: input.reason,
          reference: input.reference,
        }),
      ),
    });
    if (String(body.status ?? "").toLowerCase() !== "success") {
      throw new PaymentProviderError(this.id, "transfer", "Flutterwave rejected the withdrawal.");
    }
    const data = asRecord(body.data);
    return Object.freeze({
      providerReference: String(data.id ?? input.reference),
      status: normalizeFlutterwaveTransferStatus(data.status),
    });
  }
}

export type PaymentProvider = PaystackProvider | FlutterwaveProvider;

/** Build a provider adapter, or raise a configuration error when its keys are absent. */
export function getPaymentProvider(
  provider: PaymentProviderId,
  source?: RuntimeEnvSource,
): PaymentProvider {
  if (!isPaymentProviderReady(provider, source)) providerUnavailable(provider);
  const env = source ?? readRuntimeEnv();
  if (provider === "paystack") {
    return new PaystackProvider(readPaymentSecret(env, "PAYSTACK_SECRET_KEY"));
  }
  return new FlutterwaveProvider(readPaymentSecret(env, "FLUTTERWAVE_SECRET_KEY"));
}

/** Secret used to verify a Paystack webhook, or a configuration error when absent. */
export function paystackWebhookSecret(source?: RuntimeEnvSource): string {
  if (!isPaymentProviderReady("paystack", source)) providerUnavailable("paystack");
  return readPaymentSecret(source ?? readRuntimeEnv(), "PAYSTACK_SECRET_KEY");
}

/** Hash configured in the Flutterwave dashboard for webhook verification. */
export function flutterwaveWebhookHash(source?: RuntimeEnvSource): string {
  if (!isPaymentProviderReady("flutterwave", source)) providerUnavailable("flutterwave");
  return readPaymentSecret(source ?? readRuntimeEnv(), "FLUTTERWAVE_WEBHOOK_HASH");
}
