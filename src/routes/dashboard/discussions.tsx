import { createFileRoute } from "@tanstack/react-router";
import { MessageSquareText } from "lucide-react";
import { CreatorShell } from "@/components/layout/creator-shell";
import { buttonClass } from "@/components/ui";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { DiscussionCreatorPanel } from "@/features/discussions/creator-panel";
import { DiscussionNotice } from "@/features/discussions/ui";

export const Route = createFileRoute("/dashboard/discussions")({
  loader: async () => {
    await requireAuthenticatedViewer("/dashboard/discussions");
  },
  head: () => ({ meta: [{ title: "Course discussions — The Scenes creator workspace" }] }),
  component: CreatorDiscussionsPage,
});

function CreatorDiscussionsPage() {
  return (
    <CreatorShell active="discussions">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                Learning tools
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                Course discussions
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Keep each learning path useful: pin the threads worth reading first and remove
                replies that do not belong.
              </p>
            </div>
            <a href="/discussions" className={buttonClass("secondary", "md")}>
              <MessageSquareText className="h-4 w-4" /> Learner view
            </a>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <DiscussionNotice className="mb-6" />
        <DiscussionCreatorPanel />
      </div>
    </CreatorShell>
  );
}
