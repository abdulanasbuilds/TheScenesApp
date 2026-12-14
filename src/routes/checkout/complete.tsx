import { createFileRoute, redirect } from "@tanstack/react-router";
import { PublicShell } from "@/components/layout/public-shell";
import { ConnectedCheckoutComplete } from "@/features/commerce/connected";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";

type CompleteSearch = { reference?: string; provider?: string };

export const Route = createFileRoute("/checkout/complete")({
  validateSearch: (search: Record<string, unknown>): CompleteSearch => {
    const next: CompleteSearch = {};
    if (typeof search.reference === "string" && search.reference) next.reference = search.reference;
    if (typeof search.provider === "string" && search.provider) next.provider = search.provider;
    return next;
  },
  loader: async ({ location }) => {
    if ((await resolveRuntimeDataMode()) === "fixtures") {
      throw redirect({ to: "/marketplace" });
    }
    return { reference: new URLSearchParams(location.searchStr).get("reference") ?? "" };
  },
  head: () => ({
    meta: [{ title: "Payment confirmation — The Scenes" }, { name: "robots", content: "noindex" }],
  }),
  component: CheckoutCompleteRoute,
});

function CheckoutCompleteRoute() {
  const { reference } = Route.useLoaderData();
  return (
    <PublicShell active="/marketplace">
      <ConnectedCheckoutComplete reference={reference} />
    </PublicShell>
  );
}
