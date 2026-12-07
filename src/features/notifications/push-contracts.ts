import { z } from "zod";

const supportedPushHosts = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "web.push.apple.com",
] as const;

export function isSupportedPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === "443") &&
      !url.hash &&
      supportedPushHosts.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
    );
  } catch {
    return false;
  }
}

function hasBase64UrlByteLength(
  value: string,
  expectedLength: number,
  firstByte?: number,
): boolean {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return false;
  try {
    const standard = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(standard + "=".repeat((4 - (standard.length % 4)) % 4));
    return (
      binary.length === expectedLength &&
      (firstByte === undefined || binary.charCodeAt(0) === firstByte)
    );
  } catch {
    return false;
  }
}

const p256dhKey = z.string().refine((value) => hasBase64UrlByteLength(value, 65, 4));
const authSecret = z.string().refine((value) => hasBase64UrlByteLength(value, 16));

export const pushSubscriptionInputSchema = z
  .object({
    endpoint: z.string().min(1).max(2048).refine(isSupportedPushEndpoint),
    expirationTime: z.number().finite().positive().nullable(),
    keys: z
      .object({
        p256dh: p256dhKey,
        auth: authSecret,
      })
      .strict(),
  })
  .strict();

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;

export const browserPushStatusInputSchema = z
  .object({ endpoint: z.string().max(2048).nullable().default(null) })
  .strict();

export const browserPushStatusSchema = z
  .object({
    enabled: z.boolean(),
    publicKey: z.string().nullable(),
    activeCount: z.number().int().nonnegative(),
    activeForThisBrowser: z.boolean(),
  })
  .strict();

export type BrowserPushStatus = z.infer<typeof browserPushStatusSchema>;

export const registerPushInputSchema = pushSubscriptionInputSchema;
export const revokePushInputSchema = z.object({ endpoint: z.string().min(1).max(2048) }).strict();
export const openedPushInputSchema = z.object({ notificationId: z.string().uuid() }).strict();
