import { createFileRoute } from "@tanstack/react-router";
import { CreatorShell } from "@/components/layout/creator-shell";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { AnalyticsPanel } from "@/features/commerce/analytics-panel";

export const Route = createFileRoute("/dashboard/analytics")({
  loader: async () => {
    await requireAuthenticatedViewer("/dashboard/analytics");
  },
  head: () => ({ meta: [{ title: "Analytics — The Scenes creator workspace" }] }),
  component: AnalyticsPage,
});

function AnalyticsPage() {
  return (
    <CreatorShell active="analytics">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
            Business tools
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Analytics and customers
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Sales analytics, revenue reports and a customer book that fills itself from paid orders.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <AnalyticsPanel />
      </div>
    </CreatorShell>
  );
}
