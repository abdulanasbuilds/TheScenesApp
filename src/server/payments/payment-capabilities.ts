/**
 * Provider capabilities and the registry that gates every payment configuration.
 *
 * The rule from the payments brief: never fabricate a provider capability. Each entry below records
 * only behaviour that the processor's own documentation describes, with the documented constraint and
 * a confidence marker. A configuration the provider cannot honour is rejected *before* a customer or a
 * creator is affected — the checkout quote, the settlement plan and the payout scheduler all consult
 * this registry and fail closed at approval time.
 *
 * `mode` decides the confidence marker used across the product:
 *
 *   * `fixture`    — nothing is enabled; checkout refuses to run.
 *   * `test_keys`  — sandbox credentials only. Every capability is verified against the provider's test
 *                    environment. It is never presented as live.
 *   * `live`       — requires an explicit founder approval record (`payments_provider_approvals`) and
 *                    real keys. Money then moves for real.
 */

import { normalizeCurrency, type SupportedCurrency } from "./payment-currency";

export type PaymentProviderId = "paystack" | "flutterwave";

export const PAYMENT_PROVIDER_IDS: readonly PaymentProviderId[] = ["paystack", "flutterwave"];

export type PaymentsMode = "fixture" | "test_keys" | "live";

export type PaymentChannel = "card" | "mobile_money" | "bank" | "ussd" | "bank_transfer";

/** Product surface the payment is for. Each surface has its own settlement and refund defaults. */
export type PaymentProductSurface =
  "course" | "community_membership" | "digital_product" | "event_ticket" | "platform_membership";

export type ProviderCapability = Readonly<{
  provider: PaymentProviderId;
  country: "GH" | "NG" | "KE" | "ZA" | "US";
  currency: SupportedCurrency;
  channels: readonly PaymentChannel[];
  collects: boolean;
  /** Direct split to a creator's own processor account / subaccount. */
  directSplit: boolean;
  /** Platform-managed settlement: collect on the platform, keep a payable for the creator. */
  managedSettlement: boolean;
  payouts: Readonly<{ bank: boolean; mobileMoney: boolean }>;
  /**
   * The transfer floor the platform enforces for this provider, in minor units. It mirrors the
   * settlement schema's `provider_minimum_minor` default (100) rather than asserting a separately
   * verified provider minimum, so a schedule cannot be saved below the ledger's own floor.
   */
  payoutMinimumMinor: number;
  /** Provider-hosted KYC surface used to onboard a creator payout destination. */
  kyc: "provider_hosted" | "account_resolve" | "name_match_only" | "none";
  refunds: Readonly<{ partial: boolean; api: boolean }>;
  disputes: boolean;
  subscriptions: Readonly<{ supported: boolean; plans: boolean; recurring: boolean }>;
  transferStatusApi: boolean;
  /** Documented behaviour, copied from the provider docs rather than inferred. */
  constraints: readonly string[];
  /** ISO date the entry was last checked against the provider documentation. */
  verifiedAt: string;
  /** Documentation URLs backing every claim above. */
  sources: readonly string[];
}>;

/**
 * Capability table.
 *
 * Ghana first: Paystack GHS collection, transfers and direct splits are documented; Flutterwave GHS
 * collection and Mobile Money payouts are documented with the network codes GH MoMo operators use.
 * Every other country/currency pair is deliberately absent rather than assumed.
 */
export const PROVIDER_CAPABILITIES: readonly ProviderCapability[] = Object.freeze([
  Object.freeze({
    provider: "paystack",
    country: "GH",
    currency: "GHS",
    channels: Object.freeze<PaymentChannel[]>([
      "card",
      "mobile_money",
      "bank",
      "ussd",
      "bank_transfer",
    ]),
    collects: true,
    directSplit: true,
    managedSettlement: true,
    payouts: Object.freeze({ bank: true, mobileMoney: true }),
    payoutMinimumMinor: 100,
    kyc: "name_match_only",
    refunds: Object.freeze({ partial: true, api: true }),
    disputes: true,
    subscriptions: Object.freeze({ supported: true, plans: false, recurring: false }),
    transferStatusApi: true,
    constraints: Object.freeze([
      "Amounts are integer subunits of the currency (pesewas for GHS).",
      "Split payments require a subaccount; the subaccount share is a percentage or a flat amount.",
      "A split transaction cannot be reversed by a refund; splits must be reversed first.",
      "transactions collected with split cannot also take a separate platform fee.",
      "Mobile Money transfers use recipient type mobile_money with the GH network code as bank_code.",
      "Bank of Ghana accounts cannot receive transfers; only commercial banks settle.",
      "Subscriptions are documented for card and Nigeria direct debit; GHS recurring coverage is not documented, so recurring GHS billing is not enabled.",
      "Dispute response window before automatic acceptance is documented as 16 hours; a merchant has 3 responses per dispute.",
    ]),
    verifiedAt: "2027-01-04",
    sources: Object.freeze([
      "https://paystack.com/docs/payments/split-payments/",
      "https://paystack.com/docs/payments/multi-split-payments/",
      "https://paystack.com/docs/payments/refunds/",
      "https://paystack.com/docs/payments/subscriptions/",
      "https://paystack.com/docs/payments/manage-disputes/",
      "https://paystack.com/docs/transfers/creating-transfer-recipients/",
      "https://paystack.com/docs/identity-verification/verify-account-number/",
    ]),
  }),
  Object.freeze({
    provider: "flutterwave",
    country: "GH",
    currency: "GHS",
    channels: Object.freeze<PaymentChannel[]>(["card", "mobile_money", "bank_transfer"]),
    collects: true,
    directSplit: true,
    managedSettlement: true,
    payouts: Object.freeze({ bank: true, mobileMoney: true }),
    payoutMinimumMinor: 100,
    kyc: "account_resolve",
    refunds: Object.freeze({ partial: true, api: true }),
    disputes: true,
    subscriptions: Object.freeze({ supported: true, plans: true, recurring: false }),
    transferStatusApi: true,
    constraints: Object.freeze([
      "Amounts are major units (1.50 GHS), not subunits.",
      "Ghana Mobile Money networks are AIRTELTIGO, MTN and Telecel; IBAN/crypto/opay are separate account_bank values.",
      "Bank account resolution is documented for Nigerian bank accounts and Flutterwave merchant ids; GHS bank resolution is not documented.",
      "Chargebacks are controlled by the provider support team; the API exposes the lifecycle but the webhook is available on request.",
      "Transfer via API must be enabled and the calling IP whitelisted in the dashboard before a payout can run.",
      "Transfers are created with an idempotent reference; a 503 requires a status check by reference before any retry.",
      "Mobile-money and bank transfers are supported for Ghana; Standard payment plans are documented as card-only, so GHS recurring billing is not enabled until the provider confirms otherwise.",
    ]),
    verifiedAt: "2027-01-04",
    sources: Object.freeze([
      "https://developer.flutterwave.com/docs/payout-outflow/introduction",
      "https://developer.flutterwave.com/docs/payout-outflow/mobile-money-transfer",
      "https://developer.flutterwave.com/docs/payments/split-payments",
      "https://developer.flutterwave.com/docs/chargebacks",
      "https://developer.flutterwave.com/docs/payments/payment-plans",
    ]),
  }),
]);

export type CapabilityQuery = Readonly<{
  provider: PaymentProviderId;
  country: string;
  currency: string;
  channels?: readonly PaymentChannel[];
  settlement?: "direct_split" | "managed";
  payout?: "bank" | "mobile_money";
}>;

export type CapabilityDecision =
  | Readonly<{ allowed: true; capability: ProviderCapability }>
  | Readonly<{ allowed: false; reason: CapabilityRejection; detail: string }>;

export type CapabilityRejection =
  | "unknown_provider"
  | "unsupported_currency"
  | "country_mismatch"
  | "no_capability"
  | "collects_unsupported"
  | "channel_unsupported"
  | "direct_split_unsupported"
  | "managed_settlement_unsupported"
  | "payout_rail_unsupported"
  | "recurring_unsupported";

/**
 * Evaluate one configuration against the registry. Returns the exact rejection so the UI and the
 * approval matrix can explain *why* a configuration is unavailable instead of showing a generic error.
 */
export function evaluateCapability(query: CapabilityQuery): CapabilityDecision {
  if (!PAYMENT_PROVIDER_IDS.includes(query.provider)) {
    return reject("unknown_provider", `Unknown payment provider "${query.provider}".`);
  }
  const currency = normalizeCurrency(query.currency);
  if (!currency) {
    return reject("unsupported_currency", `Currency "${query.currency}" is not supported.`);
  }

  const capability = PROVIDER_CAPABILITIES.find(
    (entry) => entry.provider === query.provider && entry.currency === currency,
  );
  if (!capability) {
    return reject(
      "no_capability",
      `${query.provider} has no documented collection capability for ${currency}.`,
    );
  }
  if (capability.country !== query.country.toUpperCase()) {
    return reject(
      "country_mismatch",
      `${currency} settles in ${capability.country}; the configuration asks for ${query.country.toUpperCase()}.`,
    );
  }
  if (!capability.collects) {
    return reject("collects_unsupported", `${query.provider} does not collect in ${currency}.`);
  }
  for (const channel of query.channels ?? []) {
    if (!capability.channels.includes(channel)) {
      return reject(
        "channel_unsupported",
        `${query.provider} does not document the ${channel} channel for ${currency}.`,
      );
    }
  }
  if (query.settlement === "direct_split" && !capability.directSplit) {
    return reject(
      "direct_split_unsupported",
      `${query.provider} does not document direct splits for ${currency}.`,
    );
  }
  if (query.settlement === "managed" && !capability.managedSettlement) {
    return reject(
      "managed_settlement_unsupported",
      `${query.provider} does not document platform-managed settlement for ${currency}.`,
    );
  }
  if (query.payout === "bank" && !capability.payouts.bank) {
    return reject(
      "payout_rail_unsupported",
      `${query.provider} cannot pay out to a bank in ${currency}.`,
    );
  }
  if (query.payout === "mobile_money" && !capability.payouts.mobileMoney) {
    return reject(
      "payout_rail_unsupported",
      `${query.provider} cannot pay out to Mobile Money in ${currency}.`,
    );
  }

  return Object.freeze({ allowed: true, capability });
}

/** Monthly recurring billing is only offered where the provider documents recurring collection. */
export function evaluateRecurring(
  provider: PaymentProviderId,
  currency: string,
): CapabilityDecision {
  const decision = evaluateCapability({ provider, country: "GH", currency, settlement: "managed" });
  if (!decision.allowed) return decision;
  if (!decision.capability.subscriptions.recurring) {
    return reject(
      "recurring_unsupported",
      `${provider} does not document recurring collection for ${currency}.`,
    );
  }
  return decision;
}

function reject(reason: CapabilityRejection, detail: string): CapabilityDecision {
  return Object.freeze({ allowed: false, reason, detail });
}

/** True when at least one provider can collect in this currency. Used by the marketplace filters. */
export function hasCollectionCapability(currency: string): boolean {
  return PAYMENT_PROVIDER_IDS.some(
    (provider) => evaluateCapability({ provider, country: "GH", currency }).allowed,
  );
}

export function capabilityFor(
  provider: PaymentProviderId,
  currency: string,
): ProviderCapability | null {
  const normalized = normalizeCurrency(currency);
  if (!normalized) return null;
  return (
    PROVIDER_CAPABILITIES.find(
      (entry) => entry.provider === provider && entry.currency === normalized,
    ) ?? null
  );
}

/**
 * The Mobile Money network codes the provider accepts for a country. Only documented codes appear;
 * the payout destination form uses this list instead of free text so a transfer cannot be sent to a
 * network the provider does not route.
 */
export const MOMO_NETWORKS: Readonly<
  Record<PaymentProviderId, Readonly<Record<string, Readonly<Record<string, string>>>>>
> = Object.freeze({
  paystack: Object.freeze({
    GH: Object.freeze({ MTN: "MTN", VOD: "VOD", ATL: "ATL" }),
  }),
  flutterwave: Object.freeze({
    GH: Object.freeze({ MTN: "MTN", AIRTELTIGO: "AIRTELTIGO", TELECEL: "TELECEL" }),
  }),
});

/** Human labels for the transfer recipient types each provider accepts for a bank payout. */
export const PAYOUT_RAIL_LABELS: Readonly<Record<string, string>> = Object.freeze({
  ghipss: "Ghana bank (GhIPSS)",
  nuban: "Nigeria bank (NUBAN)",
  basa: "South Africa bank (BASA)",
});

/** Human labels for the network codes above. */
export const MOMO_NETWORK_LABELS: Readonly<Record<string, string>> = Object.freeze({
  MTN: "MTN Mobile Money",
  VOD: "Telecel (Vodafone) Cash",
  ATL: "AirtelTigo Money",
  AIRTELTIGO: "AirtelTigo Money",
  TELECEL: "Telecel (Vodafone) Cash",
});

export function isMomoNetwork(provider: PaymentProviderId, country: string, code: string): boolean {
  return Boolean(MOMO_NETWORKS[provider]?.[country.toUpperCase()]?.[code]);
}
