import { createFileRoute } from "@tanstack/react-router";
import { CreatorShell } from "@/components/layout/creator-shell";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { CreatorFinancePanel, CreatorFinanceUnavailable } from "@/features/payments/finance-panel";

/**
 * "Earnings" — where a creator answers the three money questions on their own.
 *
 *   How much can I withdraw right now?
 *   Where is the rest, and why is it not available yet?
 *   What is going to happen next, and when?
 *
 * The loader only checks that someone is signed in. The numbers themselves are read by the page's own
 * server function, so a creator with no workspace, a workspace with no payments configured, or a
 * server missing its service key each get a plain-English explanation instead of an empty screen.
 */
export const Route = createFileRoute("/dashboard/earnings")({
  loader: async () => {
    await requireAuthenticatedViewer("/dashboard/earnings");
    return {};
  },
  head: () => ({ meta: [{ title: "Earnings — The Scenes creator workspace" }] }),
  component: EarningsRoute,
});

function EarningsRoute() {
  return (
    <CreatorShell active="earnings">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
            Creator tools
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Earnings
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            What you have earned, what is still clearing, where the money will land, and when the
            next payout runs. Every figure here comes from the platform&apos;s own ledger, not from
            an estimate.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <CreatorFinancePanel emptySlot={<CreatorFinanceUnavailable />} />
      </div>
    </CreatorShell>
  );
}
