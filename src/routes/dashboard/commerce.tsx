import { createFileRoute } from "@tanstack/react-router";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { ArrowRight, LockKeyhole, Wallet } from "lucide-react";
import { CreatorShell } from "@/components/layout/creator-shell";
import { Card, buttonClass } from "@/components/ui";

export const Route = createFileRoute("/dashboard/commerce")({
  loader: async () => {
    await requireAuthenticatedViewer("/dashboard/commerce");
  },
  head: () => ({ meta: [{ title: "Creator commerce — The Scenes" }] }),
  component: CreatorCommercePage,
});

function CreatorCommercePage() {
  return (
    <CreatorShell active="commerce">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
              Creator tools
            </span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Your work first. Earnings tools next.
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Build your community and publish useful learning experiences first. Commerce opens when
            checkout, refunds, creator verification and payouts are connected and tested; until then
            there is nothing to reconcile and nothing is shown that does not exist.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <Card className="mx-auto max-w-2xl p-6 sm:p-8">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 font-display text-xl font-extrabold text-slate-950">
            Nothing to reconcile yet
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            There are no orders, balances or payouts in this workspace. We will only show financial
            records after a real, verified transaction exists.
          </p>
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <LockKeyhole className="h-4 w-4 text-indigo-700" />
              What is being prepared
            </p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>Secure checkout and payment confirmation</li>
              <li>Refunds, disputes and a traceable earnings ledger</li>
              <li>Creator verification and scheduled payouts</li>
            </ul>
          </div>
          <a href="/dashboard/creator" className={buttonClass("secondary", "md", "mt-6")}>
            Back to your creator home <ArrowRight className="h-4 w-4" />
          </a>
        </Card>
      </div>
    </CreatorShell>
  );
}
