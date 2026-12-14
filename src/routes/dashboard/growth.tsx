import { createFileRoute } from "@tanstack/react-router";
import { CreatorShell } from "@/components/layout/creator-shell";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { GrowthPanel } from "@/features/commerce/growth-panel";

export const Route = createFileRoute("/dashboard/growth")({
  loader: async () => {
    await requireAuthenticatedViewer("/dashboard/growth");
  },
  head: () => ({ meta: [{ title: "Growth — The Scenes creator workspace" }] }),
  component: GrowthPage,
});

function GrowthPage() {
  return (
    <CreatorShell active="growth">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
            Business tools
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Growth
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Landing pages, custom domains, recovery automations and webhooks.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <GrowthPanel />
      </div>
    </CreatorShell>
  );
}
