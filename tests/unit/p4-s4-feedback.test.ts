import { describe, expect, test } from "bun:test";
import {
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_CATEGORY_NOTION,
  FEEDBACK_NOTION_CATEGORIES,
  type FeedbackCategory,
} from "../../src/features/feedback/contracts";
import { feedbackSubmissionSchema } from "../../src/features/feedback/schemas";
import type { FeedbackSubmissionInput } from "../../src/features/feedback/schemas";
import {
  canonicalNotionId,
  describeFeedbackProvider,
  readFeedbackConfig,
} from "../../src/server/feedback/feedback-config.server";
import {
  FeedbackProviderError,
  MemoryFeedbackProvider,
  type FeedbackMessage,
  type FeedbackProvider,
} from "../../src/server/feedback/feedback-provider.server";
import {
  feedbackSubmissionMarker,
  NotionFeedbackProvider,
  NOTION_PROPERTIES,
} from "../../src/server/feedback/notion.server";
import { submitFeedback } from "../../src/server/feedback/feedback.service.server";
import { inspectIntegrations } from "../../src/server/integrations/health.server";
import { PublicAppError } from "../../src/features/shared/safe-handler";

const SUBMISSION_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = `ntn_${"a".repeat(32)}`;
const DATABASE_ID = "12345678-1234-4123-8123-123456789012";
const DATA_SOURCE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const silent = { logger: () => {} } as const;

const allowLimit = async () => ({
  allowed: true as const,
  remaining: 4,
  limit: 5,
  policy: "feedback" as const,
});

function validInput(overrides: Partial<FeedbackSubmissionInput> = {}): FeedbackSubmissionInput {
  return {
    category: "bug",
    subject: "Course enrollment problem",
    message: "The lesson player stops after the second module.",
    area: "learning",
    route: "/help",
    submissionId: SUBMISSION_ID,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/** Records calls and returns canned responses. */
function mockFetch(handler: (url: string, init: RequestInit) => Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const resolved = init ?? {};
    calls.push({ url, init: resolved });
    return handler(url, resolved);
  }) as typeof fetch;
  return { impl, calls };
}

function notionProvider(handler: (url: string, init: RequestInit) => Response) {
  const mock = mockFetch(handler);
  const provider = new NotionFeedbackProvider({
    token: TOKEN,
    databaseId: DATABASE_ID,
    dataSourceId: DATA_SOURCE_ID,
    fetchImpl: mock.impl,
    sleepImpl: async () => {},
  });
  return { provider, ...mock };
}

function notionMessage(overrides: Partial<FeedbackMessage> = {}): FeedbackMessage {
  return {
    category: "bug",
    subject: "Course enrollment problem",
    text: "The lesson player stops after the second module.",
    area: "learning",
    route: "/help",
    pageOrigin: "https://app.thescenes.test",
    email: null,
    pseudonymousUserId: null,
    role: "guest",
    occurredAt: "2026-11-26T12:00:00.000Z",
    requestId: "r1",
    submissionId: SUBMISSION_ID,
    ...overrides,
  };
}

type PostedProperty = {
  title: Array<{ text: { content: string } }>;
  rich_text: Array<{ text: { content: string } }>;
  select: { name: string };
  status: { name: string };
  email: string | null;
  url: string | null;
  date: { start: string };
  checkbox: boolean;
};
type PostedProperties = Record<string, PostedProperty>;

function createPageCall(calls: Array<{ url: string; init: RequestInit }>) {
  return calls.find((call) => call.init.method === "POST" && call.url.endsWith("/v1/pages"));
}

function postedProperties(post: { init: RequestInit } | undefined): PostedProperties {
  return JSON.parse(String(post?.init.body)).properties as PostedProperties;
}

describe("P4-S4 feedback schema", () => {
  test("accepts a valid submission with a category, subject, area and submission id", () => {
    expect(feedbackSubmissionSchema.safeParse(validInput()).success).toBe(true);
    expect(
      feedbackSubmissionSchema.safeParse(
        validInput({ area: undefined, category: "general" as FeedbackCategory }),
      ).success,
    ).toBe(true);
  });

  test("treats a blank reply address as absent and accepts a valid one", () => {
    expect(feedbackSubmissionSchema.safeParse(validInput({ email: "" })).success).toBe(true);
    expect(feedbackSubmissionSchema.safeParse(validInput({ email: "  " })).success).toBe(true);
    expect(feedbackSubmissionSchema.safeParse(validInput({ email: "a@b.test" })).success).toBe(
      true,
    );
    expect(feedbackSubmissionSchema.safeParse(validInput({ email: "not-an-email" })).success).toBe(
      false,
    );
  });

  test("rejects a short subject or message, a bad route and an unknown category", () => {
    expect(feedbackSubmissionSchema.safeParse(validInput({ subject: "hi" })).success).toBe(false);
    expect(feedbackSubmissionSchema.safeParse(validInput({ message: "too short" })).success).toBe(
      false,
    );
    for (const route of ["https://evil.test/path", "//evil.test/path", "help"]) {
      expect(feedbackSubmissionSchema.safeParse(validInput({ route })).success).toBe(false);
    }
    expect(
      feedbackSubmissionSchema.safeParse(validInput({ category: "billing" as FeedbackCategory }))
        .success,
    ).toBe(false);
  });

  test("rejects a missing submission id and a filled honeypot", () => {
    expect(feedbackSubmissionSchema.safeParse(validInput({ submissionId: "nope" })).success).toBe(
      false,
    );
    expect(feedbackSubmissionSchema.safeParse(validInput({ company: "bot" })).success).toBe(false);
    expect(feedbackSubmissionSchema.safeParse(validInput({ company: "" })).success).toBe(true);
  });

  test("rejects subject and message over the maximum length", () => {
    expect(
      feedbackSubmissionSchema.safeParse(validInput({ subject: "a".repeat(121) })).success,
    ).toBe(false);
    expect(
      feedbackSubmissionSchema.safeParse(validInput({ message: "a".repeat(2001) })).success,
    ).toBe(false);
  });
});

describe("P4-S4 feedback configuration", () => {
  test("defaults to the local preview provider", () => {
    expect(readFeedbackConfig({})).toEqual({ provider: "memory" });
  });

  test("parses a complete Notion configuration without exposing the token", () => {
    const config = readFeedbackConfig({
      FEEDBACK_PROVIDER: "notion",
      NOTION_API_KEY: TOKEN,
      NOTION_DATABASE_ID: DATABASE_ID,
    });
    expect(config).toEqual({
      provider: "notion",
      token: TOKEN,
      databaseId: DATABASE_ID,
      dataSourceId: null,
      apiBase: "https://api.notion.com",
      apiVersion: "2026-12-01",
    });
    expect(describeFeedbackProvider(config, "supabase-staging")).toEqual({
      state: "ready",
      provider: "notion",
    });
    expect(JSON.stringify(describeFeedbackProvider(config, "supabase-staging"))).not.toContain(
      TOKEN,
    );
  });

  test("normalises a dashed or undashed Notion id", () => {
    expect(canonicalNotionId("12345678123441238123123456789012")).toBe(DATABASE_ID);
    expect(canonicalNotionId(DATABASE_ID.toUpperCase())).toBe(DATABASE_ID);
    expect(canonicalNotionId("not-an-id")).toBeNull();
  });

  test("reports an incomplete Notion configuration by variable name only", () => {
    expect(readFeedbackConfig({ FEEDBACK_PROVIDER: "notion" })).toEqual({
      provider: "misconfigured",
      problems: ["NOTION_API_KEY", "NOTION_DATABASE_ID"],
    });
    expect(
      readFeedbackConfig({
        FEEDBACK_PROVIDER: "notion",
        NOTION_API_KEY: "short",
        NOTION_DATABASE_ID: "bad",
      }),
    ).toEqual({
      provider: "misconfigured",
      problems: ["NOTION_API_KEY", "NOTION_DATABASE_ID"],
    });
    expect(
      readFeedbackConfig({
        FEEDBACK_PROVIDER: "notion",
        NOTION_API_KEY: TOKEN,
        NOTION_DATABASE_ID: DATABASE_ID,
        NOTION_DATA_SOURCE_ID: "bad",
      }),
    ).toEqual({
      provider: "misconfigured",
      problems: ["NOTION_DATA_SOURCE_ID"],
    });
    expect(
      JSON.stringify(
        describeFeedbackProvider(
          { provider: "misconfigured", problems: ["NOTION_API_KEY"] },
          "supabase-staging",
        ),
      ),
    ).not.toContain(TOKEN);
  });

  test("fails closed on the retired GitHub/WhatsApp/Telegram values", () => {
    for (const provider of ["github", "whatsapp", "telegram", "github-issues"]) {
      expect(readFeedbackConfig({ FEEDBACK_PROVIDER: provider })).toEqual({
        provider: "misconfigured",
        problems: ["FEEDBACK_PROVIDER"],
      });
    }
  });

  test("treats the in-memory provider as disabled for a hosted deployment", () => {
    expect(describeFeedbackProvider({ provider: "memory" }, "supabase-staging")).toEqual({
      state: "disabled",
      provider: "none",
    });
  });
});

describe("P4-S4 Notion adapter", () => {
  test("creates a page with the expected properties and no leaked token", async () => {
    const { provider, calls } = notionProvider((_url, init) =>
      init.method === "POST" ? jsonResponse({ id: "page-42" }, 200) : jsonResponse({ results: [] }),
    );

    const result = await provider.submit(notionMessage({ email: "member@example.com" }));

    expect(result).toEqual({ delivery: "provider", reference: "notion:page-42" });
    const post = createPageCall(calls);
    expect(post).toBeDefined();
    const payload = JSON.parse(String(post?.init.body)) as {
      parent: { data_source_id: string };
      properties: PostedProperties;
    };
    expect(payload.parent.data_source_id).toBe(DATA_SOURCE_ID);
    const props = payload.properties;
    expect(props[NOTION_PROPERTIES.title].title[0].text.content).toBe("Course enrollment problem");
    expect(props[NOTION_PROPERTIES.description].rich_text[0].text.content).toContain(
      "The lesson player stops after the second module.",
    );
    expect(props[NOTION_PROPERTIES.category].select.name).toBe("Bug");
    expect(props[NOTION_PROPERTIES.status].status.name).toBe("New");
    expect(props[NOTION_PROPERTIES.source].select.name).toBe("In-app form");
    expect(props[NOTION_PROPERTIES.submittedBy].rich_text[0].text.content).toBe("Guest");
    expect(props[NOTION_PROPERTIES.email].email).toBe("member@example.com");
    expect(props[NOTION_PROPERTIES.pageUrl].url).toBe("https://app.thescenes.test/help");
    expect(props[NOTION_PROPERTIES.submittedAt].date.start).toBe("2026-11-26T12:00:00.000Z");
    expect(props[NOTION_PROPERTIES.acknowledged].checkbox).toBe(false);
    const notes = props[NOTION_PROPERTIES.internalNotes].rich_text[0].text.content as string;
    expect(notes).toContain("Route: /help");
    expect(notes).toContain("Area: Courses and learning");
    expect(notes).toContain("App category: Bug report");
    expect(notes).toContain(feedbackSubmissionMarker(SUBMISSION_ID));

    // The token is sent only as an Authorization header, never in the URL or body.
    expect(JSON.stringify(payload)).not.toContain(TOKEN);
    const headers = post?.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(headers["Notion-Version"]).toBe("2026-12-01");
    expect(calls.every((call) => !call.url.includes(TOKEN))).toBe(true);
  });

  test("omits the page URL when no trusted origin is available and keeps email null", async () => {
    const { provider, calls } = notionProvider(() => jsonResponse({ id: "page-1" }, 200));
    await provider.submit(notionMessage({ pageOrigin: null, email: null }));
    const props = postedProperties(createPageCall(calls));
    expect(props[NOTION_PROPERTIES.pageUrl].url).toBeNull();
    expect(props[NOTION_PROPERTIES.email].email).toBeNull();
  });

  test("resolves the data source from the database once when not configured", async () => {
    const { provider, calls } = notionProvider((url, init) => {
      if (init.method === "GET" && url.includes("/v1/databases/")) {
        return jsonResponse({ data_sources: [{ id: DATA_SOURCE_ID }] });
      }
      return jsonResponse({ id: "page-9" }, 200);
    });
    provider["dataSourceId"] = null;

    await provider.submit(notionMessage());
    await provider.submit(notionMessage({ submissionId: "22222222-2222-4222-8222-222222222222" }));

    const databaseCalls = calls.filter((call) => call.url.includes("/v1/databases/"));
    expect(databaseCalls).toHaveLength(1);
  });

  test("reuses an existing page for the same submission id instead of creating a duplicate", async () => {
    let created = false;
    const { provider } = notionProvider((url, init) => {
      if (init.method === "POST" && url.endsWith("/v1/pages")) {
        created = true;
        return jsonResponse({ id: "page-new" }, 200);
      }
      return jsonResponse({ results: [{ id: "page-existing" }] });
    });

    const result = await provider.submit(notionMessage());

    expect(result).toEqual({ delivery: "provider", reference: "notion:page-existing" });
    expect(created).toBe(false);
  });

  test("retries a transient failure then succeeds without duplicating", async () => {
    let attempts = 0;
    const { provider } = notionProvider((url) => {
      if (url.endsWith("/v1/pages")) {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ code: "service_unavailable" }, 503)
          : jsonResponse({ id: "page-after-retry" }, 200);
      }
      return jsonResponse({ results: [] });
    });

    const result = await provider.submit(notionMessage());

    expect(result).toEqual({ delivery: "provider", reference: "notion:page-after-retry" });
    expect(attempts).toBe(2);
  });

  test("classifies Notion failures without leaking a status code or detail", async () => {
    const cases: Array<{ status: number; body: unknown; cause: string }> = [
      { status: 401, body: { code: "unauthorized" }, cause: "rejected" },
      { status: 403, body: { code: "restricted_resource" }, cause: "rejected" },
      { status: 404, body: { code: "object_not_found" }, cause: "configuration" },
      { status: 400, body: { code: "validation_error" }, cause: "configuration" },
      { status: 409, body: { code: "conflict_error" }, cause: "rejected" },
      { status: 500, body: { code: "internal_server_error" }, cause: "unavailable" },
    ];

    for (const scenario of cases) {
      const { provider } = notionProvider((_url, init) =>
        init.method === "POST"
          ? jsonResponse(scenario.body, scenario.status)
          : jsonResponse({ results: [] }),
      );
      await expect(provider.submit(notionMessage())).rejects.toMatchObject({
        name: "FeedbackProviderError",
        cause: scenario.cause,
      });
    }
  });

  test("gives up after bounded retries on a persistent rate limit", async () => {
    let attempts = 0;
    const { provider } = notionProvider((url) => {
      if (url.endsWith("/v1/pages")) {
        attempts += 1;
        return jsonResponse({ code: "rate_limited" }, 429, { "retry-after": "0" });
      }
      return jsonResponse({ results: [] });
    });

    await expect(provider.submit(notionMessage())).rejects.toMatchObject({ cause: "rate-limited" });
    expect(attempts).toBe(3);
  });

  test("treats a network failure as retryable and an unconfirmed page as unavailable", async () => {
    const failing = mockFetch(() => {
      throw new Error("socket hang up");
    });
    const provider = new NotionFeedbackProvider({
      token: TOKEN,
      databaseId: DATABASE_ID,
      dataSourceId: DATA_SOURCE_ID,
      fetchImpl: failing.impl,
      sleepImpl: async () => {},
    });
    await expect(provider.submit(notionMessage())).rejects.toMatchObject({ cause: "network" });

    const { provider: noId } = notionProvider(() => jsonResponse({}, 200));
    await expect(noId.submit(notionMessage())).rejects.toMatchObject({ cause: "unavailable" });
  });

  test("reports a bounded transport code for a network failure without leaking the message", async () => {
    const failing = mockFetch(() => {
      throw Object.assign(new Error("socket hang up: token=secret"), {
        cause: { code: "ENOTFOUND" },
      });
    });
    const provider = new NotionFeedbackProvider({
      token: TOKEN,
      databaseId: DATABASE_ID,
      dataSourceId: DATA_SOURCE_ID,
      fetchImpl: failing.impl,
      sleepImpl: async () => {},
    });

    const error = await provider.submit(notionMessage()).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(FeedbackProviderError);
    expect((error as FeedbackProviderError).cause).toBe("network");
    // Only the error name and transport code are captured; the message (which could carry a secret)
    // is never part of the diagnostic.
    expect((error as FeedbackProviderError).detail).toBe("Error:ENOTFOUND");
  });

  test("redacts the token when the runtime supplies no transport code", async () => {
    const failing = mockFetch(() => {
      throw new TypeError(`Invalid header value: Authorization Bearer ${TOKEN} is malformed`);
    });
    const provider = new NotionFeedbackProvider({
      token: TOKEN,
      databaseId: DATABASE_ID,
      dataSourceId: DATA_SOURCE_ID,
      fetchImpl: failing.impl,
      sleepImpl: async () => {},
    });

    const error = await provider.submit(notionMessage()).catch((caught: unknown) => caught);
    const detail = (error as FeedbackProviderError).detail ?? "";
    expect(detail.startsWith("TypeError:")).toBe(true);
    expect(detail).not.toContain(TOKEN);
    expect(detail).toContain("[redacted]");
  });

  test("invokes fetch with the global scope as this so Workers does not raise Illegal invocation", async () => {
    let receivedThis: unknown = "unset";
    const impl = function (this: unknown) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      receivedThis = this;
      return Promise.resolve(jsonResponse({ results: [], id: "page-1" }));
    } as unknown as typeof fetch;
    const provider = new NotionFeedbackProvider({
      token: TOKEN,
      databaseId: DATABASE_ID,
      dataSourceId: DATA_SOURCE_ID,
      fetchImpl: impl,
      sleepImpl: async () => {},
    });

    await provider.submit(notionMessage());

    // The runtime global `fetch` must never receive a data object as `this`; it resolves to the
    // global scope. A property call (`config.fetchImpl(...)`) would set `this` to the config object
    // and Cloudflare Workers would reject it as an illegal invocation.
    expect(receivedThis).toBe(globalThis);
  });
});

describe("P4-S4 feedback service", () => {
  test("stores only the minimized field set and reports a local preview", async () => {
    let captured: FeedbackMessage | null = null;
    const provider: FeedbackProvider = {
      kind: "memory",
      async submit(message) {
        captured = message;
        return { delivery: "local-preview", reference: "test:1" };
      },
    };

    const receipt = await submitFeedback(
      {
        category: "bug",
        subject: "Keyboard focus is lost",
        message: "The keyboard focus is lost after saving my profile.",
        area: "account",
        route: "/settings",
        submissionId: SUBMISSION_ID,
      },
      {
        ...silent,
        config: { provider: "memory" },
        provider,
        principal: { userId: "11111111-1111-4111-8111-111111111111", email: "a@b.test" },
        consumeLimit: allowLimit,
        now: () => Date.parse("2026-11-11T12:00:00.000Z"),
      },
    );

    expect(receipt).toEqual({ accepted: true, delivery: "local-preview", reference: "test:1" });
    expect(captured).toMatchObject({
      route: "/settings",
      category: "bug",
      subject: "Keyboard focus is lost",
      area: "account",
      submissionId: SUBMISSION_ID,
      role: "member",
      email: null,
      pseudonymousUserId: "11111111-1111-4111-8111-111111111111",
      occurredAt: "2026-11-11T12:00:00.000Z",
    });
    // The account email is never added automatically.
    expect(JSON.stringify(captured)).not.toContain("a@b.test");
  });

  test("carries an explicitly provided reply address", async () => {
    let captured: FeedbackMessage | null = null;
    const provider: FeedbackProvider = {
      kind: "memory",
      async submit(message) {
        captured = message;
        return { delivery: "local-preview", reference: null };
      },
    };

    await submitFeedback(validInput({ email: "member@example.com" }), {
      ...silent,
      config: { provider: "memory" },
      provider,
      principal: null,
      clientKey: "203.0.113.9",
      consumeLimit: allowLimit,
    });

    expect(captured).toMatchObject({ email: "member@example.com", role: "guest" });
  });

  test("sends only the page pathname, never query text or a fragment", async () => {
    let captured: FeedbackMessage | null = null;
    const provider: FeedbackProvider = {
      kind: "memory",
      async submit(message) {
        captured = message;
        return { delivery: "local-preview", reference: "test:2" };
      },
    };

    await submitFeedback(validInput({ route: "/settings?token=super-secret#billing" }), {
      ...silent,
      config: { provider: "memory" },
      provider,
      principal: null,
      consumeLimit: allowLimit,
    });

    expect(captured).toMatchObject({ route: "/settings" });
    expect(JSON.stringify(captured)).not.toContain("super-secret");
    expect(JSON.stringify(captured)).not.toContain("#billing");
  });

  test("reports a Notion delivery only after the provider confirms it", async () => {
    const provider: FeedbackProvider = {
      kind: "notion",
      async submit() {
        return { delivery: "provider", reference: "notion:page-42" };
      },
    };

    const receipt = await submitFeedback(validInput(), {
      ...silent,
      config: {
        provider: "notion",
        token: TOKEN,
        databaseId: DATABASE_ID,
        dataSourceId: DATA_SOURCE_ID,
        apiBase: "https://api.notion.com",
        apiVersion: "2026-12-01",
      },
      provider,
      principal: null,
      clientKey: "203.0.113.9",
      consumeLimit: allowLimit,
    });

    expect(receipt).toEqual({ accepted: true, delivery: "provider", reference: "notion:page-42" });
  });

  test("fails closed when the rate limit rejects the submission", async () => {
    let called = false;
    const provider: FeedbackProvider = {
      kind: "memory",
      async submit() {
        called = true;
        return { delivery: "local-preview", reference: null };
      },
    };

    await expect(
      submitFeedback(validInput(), {
        ...silent,
        config: { provider: "memory" },
        provider,
        principal: { userId: "11111111-1111-4111-8111-111111111111", email: "a@b.test" },
        consumeLimit: async () => ({
          allowed: false as const,
          remaining: 0,
          limit: 5,
          policy: "feedback",
          retryAfterSeconds: 600,
          reason: "limit" as const,
        }),
      }),
    ).rejects.toBeInstanceOf(PublicAppError);
    expect(called).toBe(false);
  });

  test("maps a provider failure to the safe unavailable contract", async () => {
    const provider: FeedbackProvider = {
      kind: "notion",
      async submit() {
        throw new FeedbackProviderError("rejected", "provider detail must not leak");
      },
    };

    await expect(
      submitFeedback(validInput({ category: "events" }), {
        ...silent,
        config: {
          provider: "notion",
          token: TOKEN,
          databaseId: DATABASE_ID,
          dataSourceId: DATA_SOURCE_ID,
          apiBase: "https://api.notion.com",
          apiVersion: "2026-12-01",
        },
        provider,
        principal: null,
        clientKey: "203.0.113.9",
        consumeLimit: allowLimit,
      }),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });

  test("refuses to send when the selected provider is misconfigured", async () => {
    await expect(
      submitFeedback(validInput(), {
        ...silent,
        config: { provider: "misconfigured", problems: ["NOTION_API_KEY"] },
      }),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
});

describe("P4-S4 provider", () => {
  test("keeps a bounded local inbox", async () => {
    const provider = new MemoryFeedbackProvider();
    const message = notionMessage({ category: "general", subject: "General note" });
    await provider.submit(message);
    expect(provider.buffered).toBe(1);
    expect(provider.drain()).toHaveLength(1);
    expect(provider.buffered).toBe(0);
  });
});

describe("integration health", () => {
  test("never echoes a configured value", () => {
    const report = inspectIntegrations({
      VITE_DATA_MODE: "supabase-staging",
      VITE_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: `sb_publishable_${"a".repeat(24)}`,
      FEEDBACK_PROVIDER: "notion",
      NOTION_API_KEY: TOKEN,
      NOTION_DATABASE_ID: DATABASE_ID,
      RATE_LIMIT_DRIVER: "upstash",
      UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "opaque-token-value",
      RATE_LIMIT_HASH_SECRET: "0123456789abcdef",
      APP_ORIGIN: "https://app.thescenes.test",
      PWA_MODE: "enabled",
    });

    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain(TOKEN);
    expect(serialized).not.toContain(DATABASE_ID);
    expect(serialized).not.toContain("opaque-token-value");
    expect(serialized).not.toContain("abcdefghijklmnopqrst");
    expect(report.ok).toBe(true);
    expect(report.integrations.find((item) => item.name === "supabase")?.state).toBe(
      "configured-unverified",
    );
    expect(report.integrations.find((item) => item.name === "rate-limit")?.state).toBe(
      "configured-unverified",
    );
    expect(report.integrations.find((item) => item.name === "feedback")?.state).toBe("ready");
  });

  test("reports the missing Notion variable names, never their values", () => {
    const report = inspectIntegrations({
      VITE_DATA_MODE: "supabase-staging",
      VITE_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: `sb_publishable_${"a".repeat(24)}`,
      FEEDBACK_PROVIDER: "notion",
    });
    const feedback = report.integrations.find((item) => item.name === "feedback");
    expect(feedback?.state).toBe("misconfigured");
    expect(feedback?.missingVariables).toEqual(["NOTION_API_KEY", "NOTION_DATABASE_ID"]);
  });
});

describe("P4-S4 category mapping", () => {
  test("maps every in-app category onto a Notion category option", () => {
    const categories = Object.keys(FEEDBACK_CATEGORY_LABELS) as FeedbackCategory[];
    expect(categories).toHaveLength(9);
    for (const category of categories) {
      expect(FEEDBACK_NOTION_CATEGORIES).toContain(FEEDBACK_CATEGORY_NOTION[category]);
    }
    expect(FEEDBACK_CATEGORY_NOTION.bug).toBe("Bug");
    expect(FEEDBACK_CATEGORY_NOTION["feature-request"]).toBe("Feature");
    expect(FEEDBACK_CATEGORY_NOTION.payment).toBe("Payments");
  });
});
