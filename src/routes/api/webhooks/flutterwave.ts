import { createFileRoute } from "@tanstack/react-router";

/**
 * Flutterwave webhook endpoint.
 *
 * Flutterwave sends a static secret hash in the `verif-hash` header; the hash is set in the
 * dashboard and compared in constant time. As with Paystack, the event is recorded idempotently and
 * the transaction is re-verified before any order is fulfilled.
 *
 * Without a configured processor the route answers 503 so deliveries are retried.
 */
export const Route = createFileRoute("/api/webhooks/flutterwave")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        const hash = request.headers.get("verif-hash");
        const { handleFlutterwaveWebhook } =
          await import("../../../server/services/commerce.service.server");
        const outcome = await handleFlutterwaveWebhook({ rawBody, hash });
        return new Response(outcome.body, {
          status: outcome.status,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      },
    },
  },
});
