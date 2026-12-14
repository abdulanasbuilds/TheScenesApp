import { createFileRoute } from "@tanstack/react-router";
import { ListChecks } from "lucide-react";
import { CreatorShell } from "@/components/layout/creator-shell";
import { buttonClass } from "@/components/ui";
import { AssessmentCreatorPanel } from "@/features/assessments/creator-panel";
import { AssessmentNotice } from "@/features/assessments/ui";
import { requireAuthenticatedViewer } from "@/features/auth/guard";

export const Route = createFileRoute("/dashboard/assessments")({
  loader: async () => {
    await requireAuthenticatedViewer("/dashboard/assessments");
  },
  head: () => ({ meta: [{ title: "Assessments — The Scenes creator workspace" }] }),
  component: CreatorAssessmentsPage,
});

function CreatorAssessmentsPage() {
  return (
    <CreatorShell active="assessments">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                Learning tools
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                Assessments
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Build quizzes, see how learners scored and watch certificates issue as paths are
                completed.
              </p>
            </div>
            <a href="/assessments" className={buttonClass("secondary", "md")}>
              <ListChecks className="h-4 w-4" /> Learner view
            </a>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <AssessmentNotice className="mb-6" />
        <AssessmentCreatorPanel />
      </div>
    </CreatorShell>
  );
}
