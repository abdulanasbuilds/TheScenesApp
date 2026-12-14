/**
 * Integration status contracts.
 *
 * This is the safe shape the browser receives: integration names, states, human detail and the
 * NAMES of required variables. No credential, partial credential or provider response is ever
 * included, because the report is produced by `inspectIntegrations()` on the server.
 */

export type IntegrationState =
  "ready" | "configured-unverified" | "disabled" | "missing" | "misconfigured" | "unhealthy";

export type IntegrationCard = Readonly<{
  name: string;
  label: string;
  state: IntegrationState;
  detail: string;
  requiredVariables: readonly string[];
  missingVariables: readonly string[];
}>;

export type IntegrationsView = Readonly<{
  dataMode: string;
  generatedAt: string;
  ok: boolean;
  integrations: readonly IntegrationCard[];
}>;

/**
 * External, creator-owned channels that are intentionally not built yet. The product marks them
 * "Coming Soon" instead of pretending a platform-managed account exists, because each one is meant
 * to run on the creator's own WhatsApp Business / email / domain account.
 */
export type ComingSoonChannel = Readonly<{
  id: "whatsapp" | "email" | "custom-domain";
  label: string;
  summary: string;
  ownerNote: string;
}>;

export const COMING_SOON_CHANNELS: readonly ComingSoonChannel[] = Object.freeze([
  Object.freeze({
    id: "whatsapp" as const,
    label: "WhatsApp",
    summary: "Share courses, sessions and products into WhatsApp chats and groups.",
    ownerNote:
      "Runs on the creator's own WhatsApp Business account, so the platform never pays for message volume.",
  }),
  Object.freeze({
    id: "email" as const,
    label: "Email",
    summary: "Connect a creator-owned sending domain for announcements and receipts.",
    ownerNote:
      "Runs on the creator's own email provider and domain, so deliverability and sender identity stay with them.",
  }),
  Object.freeze({
    id: "custom-domain" as const,
    label: "Custom Domains",
    summary: "Serve a community on the creator's own domain instead of a The Scenes subpath.",
    ownerNote:
      "Requires the creator to point their DNS at the platform, which is a separate setup step not shipped in this release.",
  }),
]);
