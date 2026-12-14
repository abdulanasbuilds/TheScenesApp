import {
  buildPushPayload,
  type PushSubscription,
  type VapidKeys,
} from "@block65/webcrypto-web-push";
import { decryptPushSubscription } from "../../lib/push-subscription-crypto";
import { resolveWebPushConfiguration } from "../../lib/web-push-config";
import { isSupportedPushEndpoint } from "../../features/notifications/push-contracts";

type DispatcherEnv = Readonly<Record<string, string | undefined>>;
type ExecutionContext = Readonly<{ waitUntil(promise: Promise<unknown>): void }>;
type PushJob = Readonly<{ notification_id: string; user_id: string; attempt_count: number }>;
type StoredSubscription = Readonly<{ endpoint_hash: string; subscription_ciphertext: string }>;

const MAX_PUSH_BATCH = 10;
const PUSH_REQUEST_TIMEOUT_MS = 5_000;
const GENERIC_PAYLOAD = Object.freeze({
  title: "The Scenes",
  body: "You have a new notification. Open The Scenes to see what’s new.",
});

class DispatcherError extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean,
  ) {
    super(code);
    this.name = "DispatcherError";
  }
}

function readSupabaseSettings(
  env: DispatcherEnv,
): Readonly<{ serviceKey: string; supabaseUrl: URL }> | null {
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const rawUrl = env.SUPABASE_URL?.trim() ?? "";
  let supabaseUrl: URL | null = null;
  try {
    const candidate = new URL(rawUrl);
    if (
      candidate.protocol === "https:" &&
      candidate.hostname.endsWith(".supabase.co") &&
      !candidate.username &&
      !candidate.password &&
      !candidate.search &&
      !candidate.hash &&
      candidate.pathname === "/"
    ) {
      supabaseUrl = candidate;
    }
  } catch {
    supabaseUrl = null;
  }
  if (!serviceKey || !supabaseUrl) return null;
  return { serviceKey, supabaseUrl };
}

function readDispatcherSettings(env: DispatcherEnv) {
  const push = resolveWebPushConfiguration(env);
  const supabase = readSupabaseSettings(env);
  if (push.state !== "enabled" || !supabase) return null;
  return { push, serviceKey: supabase.serviceKey, supabaseUrl: supabase.supabaseUrl };
}

function assertRpcName(name: string): void {
  const allowed = new Set([
    "push_worker_claim_jobs",
    "push_worker_list_subscriptions",
    "push_worker_record_delivery",
    "push_worker_finish_job",
    "push_worker_retry_job",
    "dispatch_due_notification_jobs",
  ]);
  if (!allowed.has(name)) throw new DispatcherError("rpc_not_allowed", false);
}
async function callRpc<T>(
  env: DispatcherEnv,
  name: string,
  body: Record<string, unknown>,
): Promise<T> {
  assertRpcName(name);
  const settings = readDispatcherSettings(env);
  if (!settings) throw new DispatcherError("configuration_unavailable", false);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PUSH_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(new URL(`/rest/v1/rpc/${name}`, settings.supabaseUrl), {
      method: "POST",
      headers: {
        apikey: settings.serviceKey,
        authorization: `Bearer ${settings.serviceKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new DispatcherError(
        `database_http_${response.status}`,
        response.status >= 500 || response.status === 429,
      );
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof DispatcherError) throw error;
    throw new DispatcherError("database_unavailable", true);
  } finally {
    clearTimeout(timeout);
  }
}

// The reminder queue only needs the service-role key, not the push/VAPID configuration, so it runs
// even while Web Push delivery stays disabled.
async function callReminderRpc<T>(
  env: DispatcherEnv,
  name: string,
  body: Record<string, unknown>,
): Promise<T> {
  assertRpcName(name);
  const settings = readSupabaseSettings(env);
  if (!settings) throw new DispatcherError("configuration_unavailable", false);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PUSH_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(new URL(`/rest/v1/rpc/${name}`, settings.supabaseUrl), {
      method: "POST",
      headers: {
        apikey: settings.serviceKey,
        authorization: `Bearer ${settings.serviceKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new DispatcherError(`database_http_${response.status}`, response.status >= 500);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof DispatcherError) throw error;
    throw new DispatcherError("database_unavailable", true);
  } finally {
    clearTimeout(timeout);
  }
}

const REMINDER_BATCH = 25;

/**
 * Turn due scheduled-notification jobs into in-app notifications exactly once. The database function
 * claims each due job with a row lock and marks it sent in the same transaction, so a retried cron
 * tick cannot double-notify. Failures are swallowed here because the job row already records them.
 */
export async function dispatchDueNotificationJobs(env: DispatcherEnv): Promise<number> {
  if (!readSupabaseSettings(env)) return 0;
  try {
    const result = await callReminderRpc<{ processed?: number }>(
      env,
      "dispatch_due_notification_jobs",
      { p_limit: REMINDER_BATCH },
    );
    return typeof result?.processed === "number" ? result.processed : 0;
  } catch {
    return 0;
  }
}

function parseRetryAfter(value: string | null): number {
  if (!value) return 60;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.min(Math.max(Math.floor(seconds), 15), 3600);
  const date = Date.parse(value);
  if (!Number.isFinite(date)) return 60;
  return Math.min(Math.max(Math.ceil((date - Date.now()) / 1000), 15), 3600);
}

async function sendToSubscription(
  subscription: PushSubscription,
  notificationId: string,
  env: DispatcherEnv,
): Promise<
  Readonly<{
    outcome: "accepted" | "expired" | "retryable" | "permanent";
    status: number | null;
    retryAfter: number;
  }>
> {
  const settings = readDispatcherSettings(env);
  if (!settings || !isSupportedPushEndpoint(subscription.endpoint)) {
    return { outcome: "permanent", status: null, retryAfter: 60 };
  }
  const vapid: VapidKeys = {
    subject: env.VAPID_SUBJECT,
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
  };
  const payload = await buildPushPayload(
    {
      data: {
        ...GENERIC_PAYLOAD,
        url: "/notifications",
        notificationId,
      },
      options: { ttl: 3600, urgency: "normal", topic: notificationId.replaceAll("-", "") },
    },
    subscription,
    vapid,
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PUSH_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(subscription.endpoint, {
      ...payload,
      redirect: "error",
      signal: controller.signal,
    });
    if (response.status === 404 || response.status === 410) {
      return { outcome: "expired", status: response.status, retryAfter: 60 };
    }
    if (response.status === 429 || response.status >= 500) {
      return {
        outcome: "retryable",
        status: response.status,
        retryAfter: parseRetryAfter(response.headers.get("retry-after")),
      };
    }
    if (response.status >= 200 && response.status < 300) {
      return { outcome: "accepted", status: response.status, retryAfter: 60 };
    }
    return { outcome: "permanent", status: response.status, retryAfter: 60 };
  } catch {
    return { outcome: "retryable", status: null, retryAfter: 60 };
  } finally {
    clearTimeout(timeout);
  }
}

async function retryJob(
  env: DispatcherEnv,
  job: PushJob,
  code: string,
  delaySeconds: number,
): Promise<void> {
  await callRpc(env, "push_worker_retry_job", {
    p_notification_id: job.notification_id,
    p_failure_code: code,
    p_delay_seconds: delaySeconds,
  });
}

async function processJob(env: DispatcherEnv, job: PushJob): Promise<void> {
  const subscriptions = await callRpc<StoredSubscription[]>(env, "push_worker_list_subscriptions", {
    p_notification_id: job.notification_id,
  });
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
    await callRpc(env, "push_worker_finish_job", {
      p_notification_id: job.notification_id,
      p_outcome: "skipped",
      p_failure_code: null,
    });
    return;
  }

  let retryable = false;
  let retryAfter = 60;
  let permanentFailure = false;
  let accepted = false;
  for (const stored of subscriptions) {
    let outcome: "accepted" | "expired" | "retryable" | "permanent";
    let status: number | null = null;
    try {
      const subscription = await decryptPushSubscription(
        stored.subscription_ciphertext,
        env.PUSH_SUBSCRIPTION_ENCRYPTION_KEY ?? "",
      );
      const result = await sendToSubscription(
        subscription as PushSubscription,
        job.notification_id,
        env,
      );
      outcome = result.outcome;
      status = result.status;
      if (outcome === "retryable") {
        retryable = true;
        retryAfter = Math.max(retryAfter, result.retryAfter);
      }
    } catch {
      // Bad/rotated encryption material cannot recover on retry. In-app data remains untouched.
      outcome = "permanent";
      permanentFailure = true;
    }
    if (outcome === "accepted") accepted = true;
    if (outcome === "permanent") permanentFailure = true;
    await callRpc(env, "push_worker_record_delivery", {
      p_notification_id: job.notification_id,
      p_endpoint_hash: stored.endpoint_hash,
      p_outcome: outcome,
      p_response_status: status,
    });
  }

  if (retryable) {
    await retryJob(env, job, "transient_delivery", retryAfter);
    return;
  }
  await callRpc(env, "push_worker_finish_job", {
    p_notification_id: job.notification_id,
    p_outcome: accepted ? "accepted" : permanentFailure ? "failed" : "skipped",
    p_failure_code: permanentFailure ? "provider_or_subscription_error" : null,
  });
}

export async function dispatchPushNotifications(env: DispatcherEnv): Promise<void> {
  if (!readDispatcherSettings(env)) return;
  let jobs: PushJob[];
  try {
    jobs = await callRpc<PushJob[]>(env, "push_worker_claim_jobs", { p_limit: MAX_PUSH_BATCH });
  } catch {
    return;
  }
  if (!Array.isArray(jobs)) return;

  for (const job of jobs) {
    try {
      await processJob(env, job);
    } catch (error) {
      const failure = error instanceof DispatcherError ? error : null;
      try {
        await retryJob(
          env,
          job,
          failure?.code ?? "delivery_processing_error",
          Math.min(60 * 2 ** Math.max(job.attempt_count - 1, 0), 3600),
        );
      } catch {
        // The database lock expires and makes the idempotent job claimable again.
      }
    }
  }
}

export default {
  async fetch(): Promise<Response> {
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  },
  scheduled(_controller: unknown, env: DispatcherEnv, context: ExecutionContext): void {
    context.waitUntil(dispatchPushNotifications(env));
    context.waitUntil(dispatchDueNotificationJobs(env));
  },
};
