import { createServerFn } from "@tanstack/react-start";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import { changeEmailSchema, changePasswordSchema, noInputSchema } from "./schemas";

export const changeAccountPassword = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(changePasswordSchema, async ({ data }) => {
      const { changeOwnPassword } = await import("../../server/services/account.service.server");
      return changeOwnPassword(data);
    }),
  );

export const requestAccountEmailChange = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(changeEmailSchema, async ({ data }) => {
      const { requestOwnEmailChange } =
        await import("../../server/services/account.service.server");
      return requestOwnEmailChange(data);
    }),
  );

export const signOutAllOtherSessions = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(noInputSchema, async () => {
      const { signOutAllSessions } = await import("../../server/services/account.service.server");
      return signOutAllSessions();
    }),
  );

export const getAccountSession = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(noInputSchema, async () => {
      const { getOwnSessionSummary } = await import("../../server/services/account.service.server");
      return getOwnSessionSummary();
    }),
  );

export const exportAccountData = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(noInputSchema, async () => {
      const { exportOwnAccountData } = await import("../../server/services/account.service.server");
      return exportOwnAccountData();
    }),
  );
