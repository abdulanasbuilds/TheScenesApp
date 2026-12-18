import type { PaymentProviderId } from "./payment-capabilities";
import type { CreatorStatement } from "./ledger-statement";
import type { PaymentAvailability } from "./payment-availability";

/**
 * The shapes the creator's earnings page renders.
 *
 * They live here, apart from the service that fills them, so the browser contract is stable and can be
 * reviewed on its own: every money field is an integer in minor units, and every field a creator sees
 * about their bank account is already masked.
 */

export type PayoutDestinationView = Readonly<{
  id: string;
  provider: PaymentProviderId;
  type: "bank" | "mobile_money";
  label: string;
  /** Masked: the last four digits only. The full account never leaves the server. */
  maskedAccount: string;
  status: "pending_verification" | "verified";
  verifiedAt: string | null;
}>;

export type PayoutNetworkOption = Readonly<{
  provider: PaymentProviderId;
  code: string;
  label: string;
}>;

export type CreatorPayoutOutcome = Readonly<{
  outcome: "paid" | "processing";
  detail: string;
  amountMinor: number;
  feeMinor: number;
}>;

export type PayoutScheduleView = Readonly<{
  id: string;
  cadence: "daily" | "weekly" | "monthly" | "manual";
  weekday: number | null;
  dayOfMonth: number | null;
  destinationId: string | null;
  providerMinimumMinor: number;
  platformMinimumMinor: number;
  /** `max(platform, provider)`: the smallest withdrawal this account may make. */
  effectiveMinimumMinor: number;
  nextRunAt: string | null;
  /** True when no payout can be sent for this schedule until the reason clears. */
  paused: boolean;
  /** Plain-English reason payouts are paused, or null when a withdrawal can be requested. */
  refusal: string | null;
}>;

export type PayoutHistoryItem = Readonly<{
  id: string;
  reference: string;
  amountMinor: number;
  currency: string;
  status: "pending" | "processing" | "paid" | "failed" | "cancelled";
  provider: PaymentProviderId;
  createdAt: string;
}>;

export type CreatorFinance = Readonly<{
  workspaceId: string | null;
  /** True when real balances may be shown. False means the page explains why instead. */
  connected: boolean;
  /** One sentence a creator can understand, whatever the state. */
  message: string;
  statement: (CreatorStatement & Readonly<{ summary: string }>) | null;
  destinations: readonly PayoutDestinationView[];
  payoutNetworks: readonly PayoutNetworkOption[];
  schedule: PayoutScheduleView | null;
  payouts: readonly PayoutHistoryItem[];
  availability: PaymentAvailability;
}>;
