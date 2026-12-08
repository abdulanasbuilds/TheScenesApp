import "@tanstack/react-start/server-only";
import type {
  FeedbackProviderKind,
  FeedbackProviderState,
} from "../../features/feedback/contracts";
import { readRuntimeEnv, type RuntimeEnvSource } from "../runtime-env.server";

/**
 * Server-only feedback configuration (P4-S4 / ADR-049, migrated to Notion under ADR-054).
 *
 * `FEEDBACK_PROVIDER` selects the implementation:
 * - `memory` (default) keeps a deterministic, bounded in-process inbox for fixture/local mode and
 *   tests. It never claims a human received the note.
 * - `notion` creates a page in the private Notion feedback database through the official REST API.
 *   It requires `NOTION_API_KEY` (an internal integration token) and `NOTION_DATABASE_ID` (the
 *   master feedback database id). The database must be shared with the integration.
 *
 * A selected-but-incomplete Notion configuration is never silently downgraded to memory. It is
 * reported as `misconfigured`, and submissions fail with the safe `UNAVAILABLE` contract. Problems
 * list variable names only; the token value is read here but never returned to any caller or log.
 */

const TOKEN_MIN_LENGTH = 20;
const NOTION_ID_PATTERN = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
const API_VERSION_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Normalise a Notion id to the canonical dashed lowercase UUID form, or null when malformed. */
export function canonicalNotionId(value: string | undefined): string | null {
  const trimmed = (value ?? "").trim().replace(/^.*[?&]v=.*$/i, "");
  if (!NOTION_ID_PATTERN.test(trimmed)) return null;
  const hex = trimmed.replace(/-/g, "").toLowerCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function parseApiBase(value: string | undefined): string {
  const candidate = (value ?? "").trim();
  if (!candidate) return "https://api.notion.com";
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:") return "https://api.notion.com";
    return candidate.replace(/\/+$/, "");
  } catch {
    return "https://api.notion.com";
  }
}

function parseApiVersion(value: string | undefined): string {
  const candidate = (value ?? "").trim();
  return API_VERSION_PATTERN.test(candidate) ? candidate : "2026-12-01";
}

export type FeedbackConfig =
  | Readonly<{ provider: "memory" }>
  | Readonly<{
      provider: "notion";
      token: string;
      databaseId: string;
      dataSourceId: string | null;
      apiBase: string;
      apiVersion: string;
    }>
  | Readonly<{ provider: "misconfigured"; problems: readonly string[] }>;

export function readFeedbackConfig(source: RuntimeEnvSource = readRuntimeEnv()): FeedbackConfig {
  const provider = (source.FEEDBACK_PROVIDER ?? "memory").trim().toLowerCase();

  if (provider === "memory") return Object.freeze({ provider: "memory" as const });

  if (provider !== "notion") {
    // Includes the retired `github`, `whatsapp` and `telegram` values: fail closed instead of
    // switching channels.
    return Object.freeze({ provider: "misconfigured" as const, problems: ["FEEDBACK_PROVIDER"] });
  }

  const problems: string[] = [];
  const token = (source.NOTION_API_KEY ?? "").trim();
  const databaseId = canonicalNotionId(source.NOTION_DATABASE_ID);
  const explicitDataSource = (source.NOTION_DATA_SOURCE_ID ?? "").trim();

  if (token.length < TOKEN_MIN_LENGTH) problems.push("NOTION_API_KEY");
  if (!databaseId) problems.push("NOTION_DATABASE_ID");
  if (explicitDataSource && !canonicalNotionId(explicitDataSource)) {
    problems.push("NOTION_DATA_SOURCE_ID");
  }

  if (problems.length > 0) {
    return Object.freeze({ provider: "misconfigured" as const, problems });
  }

  return Object.freeze({
    provider: "notion" as const,
    token,
    databaseId: databaseId as string,
    dataSourceId: explicitDataSource ? canonicalNotionId(explicitDataSource) : null,
    apiBase: parseApiBase(source.NOTION_API_BASE),
    apiVersion: parseApiVersion(source.NOTION_API_VERSION),
  });
}

/**
 * Report the feedback provider by name and state only. No value is ever returned.
 *
 * The in-memory provider is a local preview: in a connected deployment it is reported as `disabled`
 * so an operator sees that no delivery destination exists instead of assuming feedback is delivered.
 */
export function describeFeedbackProvider(
  config: FeedbackConfig,
  dataMode: "fixtures" | "supabase-local" | "supabase-staging" | string = "fixtures",
): FeedbackProviderState {
  if (config.provider === "notion") {
    return Object.freeze({ state: "ready" as const, provider: "notion" as FeedbackProviderKind });
  }
  if (config.provider === "memory") {
    if (dataMode === "supabase-staging" || dataMode === "supabase-production") {
      return Object.freeze({ state: "disabled" as const, provider: "none" as const });
    }
    return Object.freeze({ state: "ready" as const, provider: "memory" as FeedbackProviderKind });
  }
  return Object.freeze({
    state: "misconfigured" as const,
    provider: "notion" as const,
    problems: config.problems,
  });
}
