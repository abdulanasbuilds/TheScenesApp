import "@tanstack/react-start/server-only";
import { readRuntimeEnv, type RuntimeEnvSource } from "../runtime-env.server";

/**
 * Payment processor configuration.
 *
 * Two processors are supported as first-class adapters: Paystack and Flutterwave. Each is reported by
 * name and state only — never by value. A processor is usable only when every required variable is
 * present and plausibly shaped; a partial configuration fails closed and is never silently treated as
 * ready.
 *
 * Secrets live only in the runtime environment (the ignored local env file or the platform secret
 * store). They are never stored in the database, returned to the client, or logged.
 */

export type PaymentProviderId = "paystack" | "flutterwave";

export type PaymentProviderState = "ready" | "missing" | "misconfigured";

export type PaymentProviderConfig = Readonly<{
  id: PaymentProviderId;
  label: string;
  state: PaymentProviderState;
  requiredVariables: readonly string[];
  missingVariables: readonly string[];
  detail: string;
}>;

export type PaymentConfig = Readonly<{
  paystack: PaymentProviderConfig;
  flutterwave: PaymentProviderConfig;
  providers: readonly PaymentProviderConfig[];
  /** True when at least one processor can accept a payment. */
  anyReady: boolean;
}>;

export const PAYMENT_PROVIDER_LABELS: Readonly<Record<PaymentProviderId, string>> = Object.freeze({
  paystack: "Paystack (cards, Mobile Money, bank)",
  flutterwave: "Flutterwave (cards, Mobile Money, bank)",
});

export const PAYSTACK_VARIABLES = ["PAYSTACK_SECRET_KEY", "PAYSTACK_PUBLIC_KEY"] as const;
export const FLUTTERWAVE_VARIABLES = [
  "FLUTTERWAVE_SECRET_KEY",
  "FLUTTERWAVE_WEBHOOK_HASH",
] as const;

/** Read a trimmed runtime value without ever surfacing it to a caller that would log it. */
export function readPaymentSecret(source: RuntimeEnvSource, name: string): string {
  return (source[name] ?? "").trim();
}

function paystackConfig(source: RuntimeEnvSource): PaymentProviderConfig {
  const secret = readPaymentSecret(source, "PAYSTACK_SECRET_KEY");
  const publicKey = readPaymentSecret(source, "PAYSTACK_PUBLIC_KEY");
  const base = {
    id: "paystack" as const,
    label: PAYMENT_PROVIDER_LABELS.paystack,
    requiredVariables: PAYSTACK_VARIABLES,
  };

  if (secret === "" && publicKey === "") {
    return Object.freeze({
      ...base,
      state: "missing" as const,
      missingVariables: [...PAYSTACK_VARIABLES],
      detail: "Paste the Paystack secret key (and public key for inline checkout) to enable it.",
    });
  }

  const problems: string[] = [];
  if (secret === "") problems.push("PAYSTACK_SECRET_KEY");
  if (publicKey === "") problems.push("PAYSTACK_PUBLIC_KEY");
  if (secret !== "" && !/^sk_(test|live)_/.test(secret)) problems.push("PAYSTACK_SECRET_KEY");

  if (problems.length > 0) {
    return Object.freeze({
      ...base,
      state: "misconfigured" as const,
      missingVariables: problems,
      detail:
        "Paystack is partially configured. Use the sk_test_… or sk_live_… secret key and its matching pk_… public key.",
    });
  }

  return Object.freeze({
    ...base,
    state: "ready" as const,
    missingVariables: [],
    detail:
      "Paystack keys are present. A live test charge is still required to confirm the account.",
  });
}

function flutterwaveConfig(source: RuntimeEnvSource): PaymentProviderConfig {
  const secret = readPaymentSecret(source, "FLUTTERWAVE_SECRET_KEY");
  const hash = readPaymentSecret(source, "FLUTTERWAVE_WEBHOOK_HASH");
  const base = {
    id: "flutterwave" as const,
    label: PAYMENT_PROVIDER_LABELS.flutterwave,
    requiredVariables: FLUTTERWAVE_VARIABLES,
  };

  if (secret === "" && hash === "") {
    return Object.freeze({
      ...base,
      state: "missing" as const,
      missingVariables: [...FLUTTERWAVE_VARIABLES],
      detail: "Paste the Flutterwave secret key and dashboard webhook hash to enable it.",
    });
  }

  const problems: string[] = [];
  if (secret === "") problems.push("FLUTTERWAVE_SECRET_KEY");
  if (hash === "") problems.push("FLUTTERWAVE_WEBHOOK_HASH");
  if (secret !== "" && !/^FLWSECK(-TEST)?-/.test(secret)) problems.push("FLUTTERWAVE_SECRET_KEY");

  if (problems.length > 0) {
    return Object.freeze({
      ...base,
      state: "misconfigured" as const,
      missingVariables: problems,
      detail:
        "Flutterwave is partially configured. Use the FLWSECK-… / FLWSECK_TEST-… secret key and the webhook hash set in the dashboard.",
    });
  }

  return Object.freeze({
    ...base,
    state: "ready" as const,
    missingVariables: [],
    detail:
      "Flutterwave keys are present. A live test charge is still required to confirm the account.",
  });
}

export function readPaymentConfig(source?: RuntimeEnvSource): PaymentConfig {
  const env = source ?? readRuntimeEnv();
  const paystack = paystackConfig(env);
  const flutterwave = flutterwaveConfig(env);
  return Object.freeze({
    paystack,
    flutterwave,
    providers: Object.freeze([paystack, flutterwave]),
    anyReady: paystack.state === "ready" || flutterwave.state === "ready",
  });
}

export function isPaymentProviderReady(
  provider: PaymentProviderId,
  source?: RuntimeEnvSource,
): boolean {
  return readPaymentConfig(source)[provider].state === "ready";
}
