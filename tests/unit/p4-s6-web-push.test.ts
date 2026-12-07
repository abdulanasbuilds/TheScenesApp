import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isSupportedPushEndpoint,
  pushSubscriptionInputSchema,
} from "../../src/features/notifications/push-contracts";
import {
  decryptPushSubscription,
  encryptPushSubscription,
  hashPushEndpoint,
} from "../../src/lib/push-subscription-crypto";
import {
  resolveWebPushAppConfiguration,
  resolveWebPushConfiguration,
} from "../../src/lib/web-push-config";
import pushDispatcher, {
  dispatchPushNotifications,
} from "../../src/server/push/push-dispatcher.worker";

const MIGRATION = readFileSync(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../supabase/migrations/20261207170000_phase4_0029_web_push.sql",
  ),
  "utf8",
).replaceAll("\r\n", "\n");

const ENCRYPTION_KEY = base64Url(new Uint8Array(32).fill(17));
const NOTIFICATION_ID = "11111111-1111-4111-8111-111111111111";

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function createFixtureCredentials() {
  const vapid = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const privateJwk = await crypto.subtle.exportKey("jwk", vapid.privateKey);
  const publicBytes = new Uint8Array(await crypto.subtle.exportKey("raw", vapid.publicKey));
  const browser = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ]);
  const browserPublic = new Uint8Array(await crypto.subtle.exportKey("raw", browser.publicKey));
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/test-endpoint-token",
    expirationTime: null,
    keys: {
      p256dh: base64Url(browserPublic),
      auth: base64Url(new Uint8Array(16).fill(5)),
    },
  };
  return {
    subscription,
    env: {
      PUSH_DELIVERY_ENABLED: "true",
      VAPID_PUBLIC_KEY: base64Url(publicBytes),
      VAPID_PRIVATE_KEY: privateJwk.d ?? "",
      VAPID_SUBJECT: "mailto:push@example.test",
      PUSH_SUBSCRIPTION_ENCRYPTION_KEY: ENCRYPTION_KEY,
      SUPABASE_URL: "https://thescenes-test.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "test-only-service-key",
    },
  };
}

function responseForRpc(name: string, requestBody: unknown): Response {
  if (name === "push_worker_claim_jobs") {
    return Response.json([
      {
        notification_id: NOTIFICATION_ID,
        user_id: "22222222-2222-4222-8222-222222222222",
        attempt_count: 1,
      },
    ]);
  }
  if (name === "push_worker_list_subscriptions") {
    return Response.json([
      {
        endpoint_hash: "a".repeat(64),
        subscription_ciphertext: (requestBody as { ciphertext: string }).ciphertext,
      },
    ]);
  }
  return new Response(null, { status: 204 });
}

describe("P4-S6 Web Push contracts and encrypted storage", () => {
  test("accepts supported HTTPS push endpoints and rejects arbitrary destinations", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/token",
      "https://updates.push.services.mozilla.com/wpush/v2/token",
      "https://web.push.apple.com/token",
      "https://wns2.notify.windows.com/w/endpoint",
    ]) {
      expect(isSupportedPushEndpoint(endpoint)).toBe(true);
    }
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/token",
      "https://127.0.0.1/metadata",
      "https://user:pass@fcm.googleapis.com/fcm/send/token",
      "https://evil.example/push",
      "https://fcm.googleapis.com:8443/push",
    ]) {
      expect(isSupportedPushEndpoint(endpoint)).toBe(false);
    }
  });

  test("validates endpoint and browser key material before storage", () => {
    const valid = {
      endpoint: "https://fcm.googleapis.com/fcm/send/token",
      expirationTime: null,
      keys: {
        p256dh: base64Url(new Uint8Array(65).fill(4)),
        auth: base64Url(new Uint8Array(16).fill(5)),
      },
    };
    expect(pushSubscriptionInputSchema.safeParse(valid).success).toBe(true);
    expect(
      pushSubscriptionInputSchema.safeParse({
        ...valid,
        keys: { p256dh: base64Url(new Uint8Array(64).fill(4)), auth: valid.keys.auth },
      }).success,
    ).toBe(false);
    expect(
      pushSubscriptionInputSchema.safeParse({ ...valid, endpoint: "https://evil.example/push" })
        .success,
    ).toBe(false);
  });

  test("encrypts, authenticates and hashes subscription data without storing the endpoint", async () => {
    const subscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/endpoint-secret",
      expirationTime: null,
      keys: {
        p256dh: base64Url(new Uint8Array(65).fill(4)),
        auth: base64Url(new Uint8Array(16).fill(5)),
      },
    };
    const encrypted = await encryptPushSubscription(subscription, ENCRYPTION_KEY);
    expect(encrypted).not.toContain(subscription.endpoint);
    expect(encrypted).not.toContain(subscription.keys.auth);
    expect(await decryptPushSubscription(encrypted, ENCRYPTION_KEY)).toEqual(subscription);
    expect(await hashPushEndpoint(subscription.endpoint)).toMatch(/^[a-f0-9]{64}$/);
    await expect(
      decryptPushSubscription(encrypted, base64Url(new Uint8Array(32).fill(18))),
    ).rejects.toThrow();
  });

  test("keeps delivery disabled until the whole server-only environment contract is valid", () => {
    expect(resolveWebPushConfiguration({}).state).toBe("disabled");
    expect(
      resolveWebPushConfiguration({
        PUSH_DELIVERY_ENABLED: "true",
        VAPID_PUBLIC_KEY: "partial",
      }),
    ).toMatchObject({ state: "misconfigured", publicKey: null });
  });

  test("does not require the VAPID signing key in the app Worker", () => {
    const publicBytes = new Uint8Array(65).fill(17);
    publicBytes[0] = 4;
    const result = resolveWebPushAppConfiguration({
      PUSH_DELIVERY_ENABLED: "true",
      VAPID_PUBLIC_KEY: base64Url(publicBytes),
      PUSH_SUBSCRIPTION_ENCRYPTION_KEY: ENCRYPTION_KEY,
    });
    expect(result).toMatchObject({ state: "enabled", publicKey: base64Url(publicBytes) });
    expect(result.missingVariables).toEqual([]);
  });
});

describe("P4-S6 dispatcher delivery states", () => {
  test("does not expose an HTTP delivery endpoint", async () => {
    const response = await pushDispatcher.fetch();
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  test("leaves in-app delivery independent when Web Push is disabled", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      throw new Error("network should not be called");
    }) as unknown as typeof fetch;
    try {
      await dispatchPushNotifications({});
      expect(calls).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("records provider acceptance without claiming that the person saw the alert", async () => {
    const credentials = await createFixtureCredentials();
    const encrypted = await encryptPushSubscription(credentials.subscription, ENCRYPTION_KEY);
    const calls: string[] = [];
    const acceptedHeaders: string[] = [];
    let acceptedPayloadLength = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      if (url.hostname === "thescenes-test.supabase.co") {
        const rpc = url.pathname.split("/").at(-1) ?? "";
        calls.push(rpc);
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        return responseForRpc(rpc, { ...body, ciphertext: encrypted });
      }
      const headers = new Headers(init?.headers);
      acceptedHeaders.push(
        headers.get("authorization") ?? "",
        headers.get("content-encoding") ?? "",
      );
      acceptedPayloadLength = Number(headers.get("content-length"));
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;

    try {
      await dispatchPushNotifications(credentials.env);
      expect(calls).toEqual([
        "push_worker_claim_jobs",
        "push_worker_list_subscriptions",
        "push_worker_record_delivery",
        "push_worker_finish_job",
      ]);
      expect(acceptedHeaders[0]).toMatch(/^vapid t=/);
      expect(acceptedHeaders[1]).toBe("aes128gcm");
      expect(acceptedPayloadLength).toBe(4096);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("retries transient push-service responses and retires expired subscriptions", async () => {
    const credentials = await createFixtureCredentials();
    const encrypted = await encryptPushSubscription(credentials.subscription, ENCRYPTION_KEY);
    const originalFetch = globalThis.fetch;
    const outcomes: Record<string, unknown>[] = [];
    const queueOutcomes: Record<string, unknown>[] = [];
    let pushStatus = 429;
    globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      if (url.hostname === "thescenes-test.supabase.co") {
        const rpc = url.pathname.split("/").at(-1) ?? "";
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        if (rpc === "push_worker_record_delivery") outcomes.push(body);
        if (rpc === "push_worker_retry_job") queueOutcomes.push(body);
        return responseForRpc(rpc, { ...body, ciphertext: encrypted });
      }
      return new Response(null, { status: pushStatus, headers: { "retry-after": "120" } });
    }) as unknown as typeof fetch;
    try {
      await dispatchPushNotifications(credentials.env);
      expect(outcomes[0]).toMatchObject({ p_outcome: "retryable", p_response_status: 429 });
      expect(queueOutcomes[0]).toMatchObject({
        p_failure_code: "transient_delivery",
        p_delay_seconds: 120,
      });

      outcomes.length = 0;
      queueOutcomes.length = 0;
      pushStatus = 410;
      await dispatchPushNotifications(credentials.env);
      expect(outcomes[0]).toMatchObject({ p_outcome: "expired", p_response_status: 410 });
      expect(queueOutcomes).toHaveLength(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("P4-S6 migration permission boundary", () => {
  test("stores private encrypted subscriptions and never grants direct row access", () => {
    expect(MIGRATION).toContain("create table private.push_subscriptions");
    expect(MIGRATION).toContain("alter table private.push_subscriptions enable row level security");
    expect(MIGRATION).toContain(
      "revoke all on table private.push_subscriptions from public, anon, authenticated, service_role",
    );
    expect(MIGRATION).toContain("subscription_ciphertext text not null");
    expect(MIGRATION).toContain("create trigger notifications_enqueue_push");
    expect(MIGRATION).toContain("on conflict (notification_id) do nothing");
    expect(MIGRATION).toContain("for update skip locked");
  });

  test("limits subscription commands to the caller and worker commands to service_role", () => {
    expect(MIGRATION).toMatch(
      /grant execute on function public\.register_push_subscription\([^;]+to authenticated;/,
    );
    expect(MIGRATION).toMatch(
      /grant execute on function public\.revoke_my_push_subscription\([^;]+to authenticated;/,
    );
    expect(MIGRATION).toMatch(
      /grant execute on function public\.get_my_push_subscription_status\([^;]+to authenticated;/,
    );
    expect(MIGRATION).toMatch(
      /grant execute on function public\.record_push_notification_opened\([^;]+to authenticated;/,
    );
    expect(MIGRATION).toMatch(
      /grant execute on function public\.push_worker_claim_jobs\([^;]+to service_role;/,
    );
    expect(MIGRATION).toMatch(
      /grant execute on function public\.push_worker_list_subscriptions\([^;]+to service_role;/,
    );
    expect(MIGRATION).toMatch(
      /grant execute on function public\.push_worker_record_delivery\([^;]+to service_role;/,
    );
    expect(MIGRATION).toMatch(
      /grant execute on function public\.push_worker_finish_job\([^;]+to service_role;/,
    );
    expect(MIGRATION).toMatch(
      /grant execute on function public\.push_worker_retry_job\([^;]+to service_role;/,
    );
    expect(MIGRATION).toMatch(/if coalesce\(auth\.role\(\), ''\) <> 'service_role' then/);
  });
});
