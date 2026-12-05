import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Boxes, Clock3 } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { Badge, Card, buttonClass } from "@/components/ui";

export const Route = createFileRoute("/marketplace")({
  head: () => ({
    meta: [
      { title: "Creator marketplace — Not available yet | The Scenes" },
      {
        name: "description",
        content: "A future home for creator resources on The Scenes.",
      },
    ],
  }),
  component: MarketplacePage,
});

function MarketplacePage() {
  return (
    <PublicShell active="/marketplace">
      <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-24">
        <Card className="p-7 text-center sm:p-10">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
            <Boxes className="h-6 w-6" aria-hidden="true" />
          </span>
          <Badge tone="slate" className="mt-5">
            <Clock3 className="h-3 w-3" /> Not available yet
          </Badge>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            Useful resources deserve a good home.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600">
            There are no products listed yet. The creator marketplace opens when listings, secure
            delivery, checkout, refunds and creator payouts are ready to work together.
          </p>
          <a href="/explore" className={buttonClass("primary", "lg", "mt-7")}>
            Explore communities <ArrowRight className="h-4 w-4" />
          </a>
          <p className="mx-auto mt-3 max-w-2xl text-xs leading-5 text-slate-500">
            Nothing is listed or sold here yet, and no products are fabricated in the meantime.
          </p>
        </Card>
      </section>
    </PublicShell>
  );
}
