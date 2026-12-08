import "@tanstack/react-start/server-only";
import {
  FEEDBACK_AREA_LABELS,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_CATEGORY_NOTION,
} from "../../features/feedback/contracts";
import {
  FeedbackProviderError,
  type FeedbackMessage,
  type FeedbackProvider,
  type FeedbackResult,
} from "./feedback-provider.server";

/**
 * Notion feedback adapter (P4-S4, migrated to Notion under ADR-054).
 *
 * A submission becomes one page in the private `Feedback` database of the founder's Notion
 * workspace through the official REST API. Notion is the only feedback command center: there is no
 * feedback database table, no Supabase table and no separate owner dashboard.
 *
 * Integrity rules:
 * - The internal integration token lives only in the server runtime environment. It is never logged,
 *   returned to the browser or embedded in a page property.
 * - A message is reported as delivered only after Notion confirms the new page id.
 * - `submissionId` is written into the `Internal Notes` property as a stable marker. Before every
 *   create attempt the adapter queries for that marker and reuses an existing page, so a retry after
 *   a lost response (including its own bounded retries) does not create a duplicate.
 * - Transient failures (network, 429, 5xx) are retried a small, bounded number of times; permanent
 *   failures (401/403/400/404) are surfaced immediately. Failures are classified for logs only. The
 *   public contract stays a single honest "try again" message.
 * - Nothing is cached across requests except the resolved data-source id, which is safe to reuse.
 */

export const NOTION_API_VERSION = "2026-12-01";
const DEFAULT_API_BASE = "https://api.notion.com";
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 250;
const RETRY_MAX_MS = 2000;

/** Notion property names, kept in sync with the provisioning schema (see docs). */
export const NOTION_PROPERTIES = Object.freeze({
  title: "Feedback",
  category: "Category",
  description: "Description",
  status: "Status",
  priority: "Priority",
  source: "Source",
  submittedBy: "Submitted by",
  email: "Email",
  userId: "User ID",
  pageUrl: "Page URL",
  submittedAt: "Submitted at",
  internalNotes: "Internal Notes",
  acknowledged: "Acknowledged",
});

export const NOTION_SOURCE_VALUE = "In-app form";

/** The marker embedded in every page's `Internal Notes`. Exported so tests and runbooks can rely on it. */
export function feedbackSubmissionMarker(submissionId: string): string {
  return `[TS-SUB:${submissionId}]`;
}

export type NotionFeedbackConfig = Readonly<{
  token: string;
  databaseId: string;
  /** Optional explicit data-source id. When omitted it is resolved from the database once. */
  dataSourceId?: string;
  apiBase?: string;
  apiVersion?: string;
  timeoutMs?: number;
  /** Injection points for tests; production always uses the runtime `fetch` and a real timer. */
  fetchImpl?: typeof fetch;
  sleepImpl?: (milliseconds: number) => Promise<void>;
}>;

/** Collapse a title-safe single line: no control characters, no newlines, bounded length. */
function sanitizeTitlePart(value: string): string {
  let stripped = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    stripped += code < 32 || code === 127 ? " " : char;
  }
  return stripped.replace(/\s+/g, " ").trim();
}

function richText(content: string): Array<{ type: "text"; text: { content: string } }> {
  return [{ type: "text", text: { content } }];
}

/** Build an absolute page URL only when the origin is a valid http(s) origin. */
function absolutePageUrl(origin: string | null, route: string): string | null {
  if (!origin) return null;
  try {
    const base = new URL(origin);
    if (base.protocol !== "https:" && base.protocol !== "http:") return null;
    return new URL(route, `${base.protocol}//${base.host}`).toString();
  } catch {
    return null;
  }
}

function buildInternalNotes(message: FeedbackMessage): string {
  const area = message.area ? FEEDBACK_AREA_LABELS[message.area] : "Not specified";
  const lines = [
    `Route: ${message.route}`,
    `Area: ${area}`,
    `App category: ${FEEDBACK_CATEGORY_LABELS[message.category]}`,
    `Role: ${message.role === "member" ? "Signed-in member" : "Guest"}`,
    `Request: ${message.requestId}`,
    feedbackSubmissionMarker(message.submissionId),
  ];
  return lines.join("\n").slice(0, 2000);
}

function buildProperties(message: FeedbackMessage): Record<string, unknown> {
  const properties: Record<string, unknown> = {
    [NOTION_PROPERTIES.title]: {
      title: richText(sanitizeTitlePart(message.subject).slice(0, 120) || "Feedback"),
    },
    [NOTION_PROPERTIES.description]: { rich_text: richText(message.text) },
    [NOTION_PROPERTIES.category]: {
      select: { name: FEEDBACK_CATEGORY_NOTION[message.category] },
    },
    [NOTION_PROPERTIES.status]: { status: { name: "New" } },
    [NOTION_PROPERTIES.source]: { select: { name: NOTION_SOURCE_VALUE } },
    [NOTION_PROPERTIES.submittedBy]: {
      rich_text: richText(message.role === "member" ? "Signed-in member" : "Guest"),
    },
    [NOTION_PROPERTIES.email]: { email: message.email ?? null },
    [NOTION_PROPERTIES.userId]: message.pseudonymousUserId
      ? { rich_text: richText(message.pseudonymousUserId) }
      : { rich_text: [] },
    [NOTION_PROPERTIES.pageUrl]: {
      url: absolutePageUrl(message.pageOrigin, message.route),
    },
    [NOTION_PROPERTIES.submittedAt]: { date: { start: message.occurredAt } },
    [NOTION_PROPERTIES.acknowledged]: { checkbox: false },
    [NOTION_PROPERTIES.internalNotes]: { rich_text: richText(buildInternalNotes(message)) },
  };
  return properties;
}

type ResolvedConfig = Readonly<{
  apiBase: string;
  apiVersion: string;
  timeoutMs: number;
  fetchImpl: typeof fetch;
  sleepImpl: (milliseconds: number) => Promise<void>;
}>;

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** Redact the integration token, any `Bearer` value and collapse whitespace before anything is logged. */
function redactDiagnostic(value: string, secret: string): string {
  let out = value;
  if (secret) out = out.split(secret).join("[redacted]");
  out = out.replace(/Bearer\s+[^\s"']+/gi, "Bearer [redacted]");
  return out.replace(/\s+/g, " ").trim().slice(0, 200);
}

/**
 * A bounded, non-secret label for a thrown `fetch` failure, for the server log only. It reports the
 * error's name, the transport code its `cause` carries (for example `ENOTFOUND` for DNS or
 * `ECONNRESET` for a refused connection) and, when the runtime supplies no code, a redacted slice of
 * the message so an operator can tell a rejected header from a blocked host. The token, any `Bearer`
 * value and every other header value are removed before the string is returned; it is never sent to
 * the browser.
 */
function describeFetchFailure(error: unknown, secret: string): string {
  if (!(error instanceof Error)) return `non-error:${typeof error}`;
  const cause = (error as { cause?: unknown }).cause;
  const code =
    cause && typeof cause === "object" && typeof (cause as { code?: unknown }).code === "string"
      ? (cause as { code: string }).code
      : "";
  const causeMessage =
    cause &&
    typeof cause === "object" &&
    typeof (cause as { message?: unknown }).message === "string"
      ? redactDiagnostic((cause as { message: string }).message, secret)
      : "";
  if (code) return causeMessage ? `${error.name}:${code}:${causeMessage}` : `${error.name}:${code}`;
  const message = redactDiagnostic(
    [typeof error.message === "string" ? error.message : "", causeMessage]
      .filter(Boolean)
      .join(" | "),
    secret,
  );
  return message ? `${error.name}:${message}` : error.name;
}

async function readErrorCode(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { code?: unknown };
    return typeof payload.code === "string" ? payload.code : "";
  } catch {
    return "";
  }
}

/** Map a non-2xx Notion response to a classified, non-leaking provider error. */
async function classify(response: Response): Promise<FeedbackProviderError> {
  const status = response.status;
  const code = await readErrorCode(response);

  if (status === 401) {
    return new FeedbackProviderError("rejected", "Notion rejected the integration token.");
  }
  if (status === 403) {
    return new FeedbackProviderError(
      "rejected",
      "Notion refused the request: the integration lacks access or capabilities.",
    );
  }
  if (status === 404) {
    return new FeedbackProviderError(
      "configuration",
      "The feedback database is missing or not shared with the integration.",
    );
  }
  if (status === 400 || code === "validation_error") {
    return new FeedbackProviderError(
      "configuration",
      "Notion rejected the page schema; the database does not match the expected properties.",
    );
  }
  if (status === 409) {
    return new FeedbackProviderError("rejected", "Notion reported a conflict for this page.");
  }
  if (status === 429) {
    return new FeedbackProviderError("rate-limited", "The Notion API rate limit was reached.");
  }
  if (status >= 500) {
    return new FeedbackProviderError("unavailable", "The Notion API is temporarily unavailable.");
  }
  return new FeedbackProviderError("rejected", "Notion refused the feedback request.");
}

function retryAfterMs(response: Response): number | null {
  const header = response.headers.get("retry-after");
  if (!header) return null;
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return Math.min(seconds * 1000, RETRY_MAX_MS);
}

const RETRYABLE: ReadonlySet<FeedbackProviderError["cause"]> = new Set([
  "network",
  "rate-limited",
  "unavailable",
]);

export class NotionFeedbackProvider implements FeedbackProvider {
  readonly kind = "notion" as const;
  private readonly resolved: ResolvedConfig;
  private readonly token: string;
  private readonly databaseId: string;
  private dataSourceId: string | null;
  private dataSourcePromise: Promise<string> | null = null;

  constructor(config: NotionFeedbackConfig) {
    this.token = config.token;
    this.databaseId = config.databaseId;
    this.dataSourceId = config.dataSourceId ?? null;
    this.resolved = {
      apiBase: (config.apiBase ?? DEFAULT_API_BASE).replace(/\/+$/, ""),
      apiVersion: config.apiVersion ?? NOTION_API_VERSION,
      timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      fetchImpl: config.fetchImpl ?? fetch,
      sleepImpl: config.sleepImpl ?? defaultSleep,
    };
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.resolved.timeoutMs);
    const send = this.resolved.fetchImpl;
    try {
      // Cloudflare Workers' global `fetch` throws "Illegal invocation" when it is invoked with the
      // wrong `this` — for example `this.resolved.fetchImpl(...)` makes `this` the config object.
      // Call it with the global scope as `this` so the real runtime fetch (and an injected test
      // double) is always invoked correctly.
      return await send.call(globalThis, `${this.resolved.apiBase}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "Notion-Version": this.resolved.apiVersion,
          Authorization: `Bearer ${this.token}`,
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...(init.headers ?? {}),
        },
      });
    } catch (error) {
      // Network failure, DNS failure or the timeout abort. Never surface the underlying error.
      throw new FeedbackProviderError(
        "network",
        "The Notion API could not be reached.",
        describeFetchFailure(error, this.token),
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /** Resolve and cache the data-source id of the (single) feedback database. */
  private async resolveDataSourceId(): Promise<string> {
    if (this.dataSourceId) return this.dataSourceId;
    if (this.dataSourcePromise) return this.dataSourcePromise;

    this.dataSourcePromise = (async () => {
      const response = await this.request(`/v1/databases/${this.databaseId}`, { method: "GET" });
      if (!response.ok) throw await classify(response);
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new FeedbackProviderError("unavailable", "Notion returned an unreadable database.");
      }
      const sources = (payload as { data_sources?: unknown }).data_sources;
      if (!Array.isArray(sources) || sources.length === 0) {
        throw new FeedbackProviderError(
          "configuration",
          "The feedback database has no data source to write to.",
        );
      }
      const first = sources[0] as { id?: unknown };
      if (typeof first?.id !== "string") {
        throw new FeedbackProviderError(
          "configuration",
          "The feedback database data source id is missing.",
        );
      }
      this.dataSourceId = first.id;
      return first.id;
    })();

    try {
      return await this.dataSourcePromise;
    } catch (error) {
      this.dataSourcePromise = null;
      throw error;
    }
  }

  /** Best-effort duplicate check. A lookup failure is not fatal: refusing to write loses the note. */
  private async findExisting(dataSourceId: string, marker: string): Promise<string | null> {
    try {
      const response = await this.request(`/v1/data_sources/${dataSourceId}/query`, {
        method: "POST",
        body: JSON.stringify({
          filter: {
            property: NOTION_PROPERTIES.internalNotes,
            rich_text: { contains: marker },
          },
          page_size: 1,
        }),
      });
      if (!response.ok) return null;
      const payload = (await response.json()) as { results?: unknown };
      const results = payload.results;
      if (!Array.isArray(results) || results.length === 0) return null;
      const first = results[0] as { id?: unknown };
      return typeof first?.id === "string" ? first.id : null;
    } catch {
      return null;
    }
  }

  private async createPage(dataSourceId: string, message: FeedbackMessage): Promise<string> {
    const response = await this.request("/v1/pages", {
      method: "POST",
      body: JSON.stringify({
        parent: { type: "data_source_id", data_source_id: dataSourceId },
        properties: buildProperties(message),
      }),
    });
    if (!response.ok) {
      const error = await classify(response);
      // Preserve retry-after guidance for the retry loop without exposing the header to callers.
      if (error.cause === "rate-limited") {
        (error as FeedbackProviderError & { retryAfter?: number }).retryAfter =
          retryAfterMs(response) ?? undefined;
      }
      throw error;
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new FeedbackProviderError("unavailable", "Notion returned an unreadable page.");
    }
    const id = (payload as { id?: unknown }).id;
    if (typeof id !== "string" || id.length === 0) {
      throw new FeedbackProviderError("unavailable", "Notion did not confirm a page id.");
    }
    return id;
  }

  async submit(message: FeedbackMessage): Promise<FeedbackResult> {
    const marker = feedbackSubmissionMarker(message.submissionId);
    const dataSourceId = await this.resolveDataSourceId();

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      // Re-check before every attempt so a retry never duplicates a page whose response was lost.
      const existing = await this.findExisting(dataSourceId, marker);
      if (existing) {
        return { delivery: "provider", reference: `notion:${existing}` };
      }

      try {
        const pageId = await this.createPage(dataSourceId, message);
        return { delivery: "provider", reference: `notion:${pageId}` };
      } catch (error) {
        const providerError =
          error instanceof FeedbackProviderError
            ? error
            : new FeedbackProviderError("unavailable", "The Notion request failed.");
        if (!RETRYABLE.has(providerError.cause) || attempt === MAX_ATTEMPTS) {
          throw providerError;
        }
        const hinted = (providerError as FeedbackProviderError & { retryAfter?: number })
          .retryAfter;
        const backoff = Math.min(RETRY_BASE_MS * 2 ** (attempt - 1), RETRY_MAX_MS);
        await this.resolved.sleepImpl(hinted ?? backoff);
      }
    }

    throw new FeedbackProviderError("unavailable", "The Notion request failed.");
  }
}
