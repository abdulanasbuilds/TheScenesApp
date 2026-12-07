import "@tanstack/react-start/server-only";
import type {
  BrowserPushStatus,
  PushSubscriptionInput,
} from "../../features/notifications/push-contracts";
import { isSupportedPushEndpoint } from "../../features/notifications/push-contracts";
import { encryptPushSubscription, hashPushEndpoint } from "../../lib/push-subscription-crypto";
import { PublicAppError } from "../../features/shared/safe-handler";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import { readRuntimeEnv } from "../runtime-env.server";
import { readWebPushConfiguration } from "../push/push-config.server";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";

type PushStatusRow = Readonly<{ active_count: number; active_for_this_browser: boolean }>;

async function requireUserId(): Promise<string> {
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to manage browser alerts.");
  return principal.userId;
}

async function requireWriteUserId(): Promise<string> {
  const userId = await requireUserId();
  assertRateLimit(
    await consumeRateLimit("account-write", userId),
    "Please wait a moment before changing browser alerts.",
  );
  return userId;
}

function unavailable(): PublicAppError {
  return new PublicAppError(
    "UNAVAILABLE",
    "Browser alerts are temporarily unavailable. Your in-app notifications still work.",
  );
}

async function endpointHash(endpoint: string | null): Promise<string | null> {
  if (!endpoint || !isSupportedPushEndpoint(endpoint)) return null;
  return hashPushEndpoint(endpoint);
}

export async function getBrowserPushStatus(endpoint: string | null): Promise<BrowserPushStatus> {
  applyPrivateNoStoreResponse();
  const userId = await requireUserId();
  const config = readWebPushConfiguration(readRuntimeEnv());
  const client = createRequestSupabaseClient();
  const hash = await endpointHash(endpoint);
  const { data, error } = await client.rpc("get_my_push_subscription_status", {
    p_endpoint_hash: hash,
  });
  if (error) throw unavailable();
  const row = (data as unknown as PushStatusRow[] | null)?.[0];
  if (!row || !Number.isSafeInteger(row.active_count) || row.active_count < 0) {
    throw unavailable();
  }
  return {
    enabled: config.state === "enabled",
    publicKey: config.state === "enabled" ? config.publicKey : null,
    activeCount: row.active_count,
    activeForThisBrowser: hash !== null && row.active_for_this_browser === true,
  };
}

export async function registerBrowserPushSubscription(
  subscription: PushSubscriptionInput,
): Promise<BrowserPushStatus> {
  applyPrivateNoStoreResponse();
  const userId = await requireWriteUserId();
  const source = readRuntimeEnv();
  const config = readWebPushConfiguration(source);
  if (config.state !== "enabled") throw unavailable();
  const encryptionKey = source.PUSH_SUBSCRIPTION_ENCRYPTION_KEY;
  if (!encryptionKey) throw unavailable();

  const expiresAt =
    subscription.expirationTime === null ? null : new Date(subscription.expirationTime);
  if (
    expiresAt &&
    (!Number.isFinite(expiresAt.getTime()) ||
      expiresAt.getTime() <= Date.now() ||
      expiresAt.getTime() > Date.now() + 5 * 365 * 24 * 60 * 60 * 1000)
  ) {
    throw new PublicAppError("VALIDATION", "This browser subscription has expired or is invalid.");
  }

  try {
    const hash = await hashPushEndpoint(subscription.endpoint);
    const ciphertext = await encryptPushSubscription(subscription, encryptionKey);
    const { error } = await createRequestSupabaseClient().rpc("register_push_subscription", {
      p_endpoint_hash: hash,
      p_subscription_ciphertext: ciphertext,
      p_expires_at: expiresAt?.toISOString() ?? null,
    });
    if (error) throw error;
  } catch {
    throw unavailable();
  }
  return getBrowserPushStatus(subscription.endpoint);
}

export async function revokeBrowserPushSubscription(endpoint: string): Promise<BrowserPushStatus> {
  applyPrivateNoStoreResponse();
  await requireWriteUserId();
  if (!isSupportedPushEndpoint(endpoint)) {
    throw new PublicAppError("VALIDATION", "This browser subscription is not valid.");
  }
  try {
    const hash = await hashPushEndpoint(endpoint);
    const { error } = await createRequestSupabaseClient().rpc("revoke_my_push_subscription", {
      p_endpoint_hash: hash,
    });
    if (error) throw error;
  } catch {
    throw unavailable();
  }
  return getBrowserPushStatus(null);
}

export async function recordPushNotificationOpened(notificationId: string): Promise<void> {
  applyPrivateNoStoreResponse();
  await requireUserId();
  const { error } = await createRequestSupabaseClient().rpc("record_push_notification_opened", {
    p_notification_id: notificationId,
  });
  if (error) throw unavailable();
}
