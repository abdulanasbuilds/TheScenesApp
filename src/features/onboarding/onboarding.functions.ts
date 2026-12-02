import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import { saveOnboardingSchema } from "./schemas";

const noInputSchema = z.object({});

export const getOnboardingState = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(noInputSchema, async () => {
      const { getOnboardingState: read } =
        await import("../../server/services/onboarding.service.server");
      return read();
    }),
  );

export const saveOnboardingState = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(saveOnboardingSchema, async ({ data, requestId }) => {
      const { saveOnboardingState: save } =
        await import("../../server/services/onboarding.service.server");
      return save(data, requestId);
    }),
  );
