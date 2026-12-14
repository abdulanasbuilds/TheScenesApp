import { createFileRoute } from "@tanstack/react-router";

/**
 * Paystack webhook endpoint.
 *
 * Paystack signs the raw request body with HMAC-SHA512 using the account secret key and sends the
 * signature in `x-paystack-signature`. The handler verifies that signature over the exact bytes
 * received, records the event idempotently, re-verifies the transaction with Paystack, and only then
 * fulfils the order. A replayed delivery is a no-op; a spoofed one is rejected.
 *
 * The route is safe to leave deployed before keys exist: without a configured processor it answers
 * 503 so Paystack keeps retrying instead of treating the delivery as delivered.
 */
export const Route = createFileRoute("/api/webhooks/paystack")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        const signature = request.headers.get("x-paystack-signature");
        const { handlePaystackWebhook } =
          await import("../../../server/services/commerce.service.server");
        const outcome = await handlePaystackWebhook({ rawBody, signature });
        return new Response(outcome.body, {
          status: outcome.status,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      },
    },
  },
});
