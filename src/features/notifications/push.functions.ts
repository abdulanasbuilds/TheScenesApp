import { createServerFn } from "@tanstack/react-start";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import {
  browserPushStatusInputSchema,
  openedPushInputSchema,
  registerPushInputSchema,
  revokePushInputSchema,
} from "./push-contracts";

// The current browser endpoint is sensitive; keep it in a POST body, never a URL query.
export const getBrowserPushStatus = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(browserPushStatusInputSchema, async ({ data }) => {
      const { getBrowserPushStatus: read } =
        await import("../../server/services/push-subscriptions.service.server");
      return read(data.endpoint);
    }),
  );

export const registerBrowserPushSubscription = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(registerPushInputSchema, async ({ data }) => {
      const { registerBrowserPushSubscription: register } =
        await import("../../server/services/push-subscriptions.service.server");
      return register(data);
    }),
  );

export const revokeBrowserPushSubscription = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(revokePushInputSchema, async ({ data }) => {
      const { revokeBrowserPushSubscription: revoke } =
        await import("../../server/services/push-subscriptions.service.server");
      return revoke(data.endpoint);
    }),
  );

export const recordPushNotificationOpened = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(openedPushInputSchema, async ({ data }) => {
      const { recordPushNotificationOpened: record } =
        await import("../../server/services/push-subscriptions.service.server");
      await record(data.notificationId);
      return { recorded: true };
    }),
  );
