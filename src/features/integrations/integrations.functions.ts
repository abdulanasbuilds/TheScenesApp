import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import type { IntegrationsView } from "./contracts";

/**
 * Reports every integration by NAME and STATE only. The underlying report is built on the server and
 * never includes a credential value, so it is safe to return to an authenticated creator.
 */
export const getIntegrationsViewFn = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({}), async (): Promise<IntegrationsView> => {
      const { inspectIntegrations } = await import("../../server/integrations/health.server");
      const report = inspectIntegrations();
      return {
        dataMode: report.dataMode,
        generatedAt: report.generatedAt,
        ok: report.ok,
        integrations: report.integrations.map((integration) => ({
          name: integration.name,
          label: integration.label,
          state: integration.state,
          detail: integration.detail,
          requiredVariables: integration.requiredVariables,
          missingVariables: integration.missingVariables,
        })),
      };
    }),
  );
