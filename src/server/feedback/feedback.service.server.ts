import "@tanstack/react-start/server-only";
import { getRequestIP } from "@tanstack/react-start/server";
import type { FeedbackReceipt } from "../../features/feedback/contracts";
import type { FeedbackSubmissionInput } from "../../features/feedback/schemas";
import { PublicAppError } from "../../features/shared/safe-handler";
import { logServerEvent } from "../http/logger.server";
import { emitPostHogLog } from "../posthog-logs.server";
import { readRuntimeEnv } from "../runtime-env.server";
import {
  assertRateLimit,
  consumeRateLimit,
  type RateLimitDecision,
  type RateLimitPolicyName,
} from "../security/rate-limit.server";
import { getVerifiedPrincipal, type VerifiedPrincipal } from "../supabase/auth.server";
import { readFeedbackConfig, type FeedbackConfig } from "./feedback-config.server";
import {
  FeedbackProviderError,
  MemoryFeedbackProvider,
  type FeedbackMessage,
  type FeedbackProvider,
} from "./feedback-provider.server";
import { NotionFeedbackProvider } from "./notion.server";
import { sanitizeFeedbackRoute } from "./sanitize-route.server";

/**
 * P4-S4 feedback service (ADR-049, migrated to Notion under ADR-054).
 *
 * The caller-bound submission is rate-limited, validated, and reduced to the minimum operator
 * context: subject, message, category, area, route, optional contact address (only when the person
 * chooses to include one), pseudonymous user ID (signed-in only), timestamp, request ID and the
 * client's stable submission ID. No cookie, token, account email, browser storage, protected content
 * or raw header is ever included in the Notion page the server creates.
 */

let memoryProvider = new MemoryFeedbackProvider();

function providerFor(config: FeedbackConfig): FeedbackProvider {
  if (config.provider === "notion") {
    return new NotionFeedbackProvider({
      token: config.token,
      databaseId: config.databaseId,
      dataSourceId: config.dataSourceId ?? undefined,
      apiBase: config.apiBase,
      apiVersion: config.apiVersion,
    });
  }
  return memoryProvider;
}

/** Test-only reset for the deterministic in-memory inbox. */
export function resetFeedbackProviderForTests(): void {
  memoryProvider = new MemoryFeedbackProvider();
}

async function signedInPrincipal(): Promise<VerifiedPrincipal | null> {
  const { getServerEnv } = await import("../env.server");
  let dataMode: string;
  try {
    dataMode = getServerEnv().dataMode;
  } catch {
    // No runtime mode is configured. Rendering treats that as the fixture path, and anonymous
    // feedback is the safe equivalent: there is no Supabase client to verify a principal with.
    dataMode = "fixtures";
  }
  if (dataMode === "fixtures") return null;
  return getVerifiedPrincipal();
}

function clientKey(): string | null {
  try {
    return getRequestIP({ xForwardedFor: false }) ?? null;
  } catch {
    return null;
  }
}

/** The approved public origin, used only to turn the internal route into a clickable page URL. */
function requestOrigin(): string | null {
  try {
    const raw = (readRuntimeEnv().APP_ORIGIN ?? "").trim();
    if (!raw) return null;
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export type FeedbackServiceOptions = Readonly<{
  config?: FeedbackConfig;
  provider?: FeedbackProvider;
  principal?: VerifiedPrincipal | null;
  clientKey?: string | null;
  consumeLimit?: (policy: RateLimitPolicyName, subject: string) => Promise<RateLimitDecision>;
  now?: () => number;
  logger?: (
    level: "info" | "warn" | "error",
    event: string,
    detail: Record<string, unknown>,
  ) => void;
}>;

export async function submitFeedback(
  input: FeedbackSubmissionInput,
  options: FeedbackServiceOptions = {},
): Promise<FeedbackReceipt> {
  const config = options.config ?? readFeedbackConfig();
  const now = options.now ?? (() => Date.now());
  const log = options.logger ?? logServerEvent;

  if (config.provider === "misconfigured") {
    log("warn", "feedback_provider_misconfigured", { problems: config.problems });
    emitPostHogLog("warn", "feedback_provider_misconfigured", {
      problem_count: config.problems.length,
    });
    throw new PublicAppError(
      "UNAVAILABLE",
      "Feedback is temporarily unavailable. Please try again shortly.",
    );
  }

  const principal = options.principal !== undefined ? options.principal : await signedInPrincipal();
  const ip = options.clientKey !== undefined ? options.clientKey : clientKey();
  const subject = principal ? principal.userId : `anonymous:${ip ?? "unknown"}`;

  const consumeLimit = options.consumeLimit ?? consumeRateLimit;
  const decision = await consumeLimit("feedback", subject);
  assertRateLimit(
    decision,
    "You have sent several notes recently. Please wait before sending another.",
  );

  const message: FeedbackMessage = {
    category: input.category,
    subject: input.subject,
    text: input.message,
    area: input.area ?? null,
    route: sanitizeFeedbackRoute(input.route),
    pageOrigin: requestOrigin(),
    email: input.email?.trim() ? input.email.trim() : null,
    pseudonymousUserId: principal?.userId ?? null,
    role: principal ? "member" : "guest",
    occurredAt: new Date(now()).toISOString(),
    requestId: crypto.randomUUID(),
    submissionId: input.submissionId,
  };

  const provider = options.provider ?? providerFor(config);

  try {
    const result = await provider.submit(message);
    log("info", "feedback_accepted", {
      provider: provider.kind,
      delivery: result.delivery,
      route: input.route,
      signedIn: principal !== null,
      hasReplyAddress: message.email !== null,
    });
    emitPostHogLog("info", "feedback_accepted", {
      provider: provider.kind,
      delivery: result.delivery,
      signed_in: principal !== null,
    });
    return Object.freeze({
      accepted: true as const,
      delivery: result.delivery,
      reference: result.reference,
    });
  } catch (error) {
    const providerError = error instanceof FeedbackProviderError ? error : null;
    const cause = providerError?.cause ?? "unknown";
    log("warn", "feedback_provider_failed", {
      provider: provider.kind,
      cause,
      // Bounded and non-secret: an error name and transport code, only when one was captured.
      ...(providerError?.detail ? { detail: providerError.detail } : {}),
    });
    emitPostHogLog("warn", "feedback_provider_failed", {
      provider: provider.kind,
      cause,
    });
    throw new PublicAppError(
      "UNAVAILABLE",
      "Feedback could not be delivered. Please keep your note and try again shortly.",
    );
  }
}
