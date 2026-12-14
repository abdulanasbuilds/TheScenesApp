import { createFileRoute } from "@tanstack/react-router";
import { Award, ShieldCheck } from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import { Badge, Card, EmptyState, buttonClass } from "@/components/ui";
import { useAssessments } from "@/features/assessments/store";
import { AssessmentNotice } from "@/features/assessments/ui";
import { formatDate } from "@/lib/utils";

export const Route = createFileRoute("/certificates/$code")({
  head: () => ({ meta: [{ title: "Certificate — The Scenes" }] }),
  component: CertificatePage,
});

function CertificatePage() {
  const { code } = Route.useParams();
  const { state } = useAssessments();
  const certificate = state.certificates.find(
    (item) => item.code.toLowerCase() === code.toLowerCase(),
  );

  if (!certificate) {
    return (
      <MemberShell active="assessments">
        <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
          <EmptyState
            icon={<Award className="h-5 w-5" />}
            title="No certificate found for this code"
            description="A sandbox certificate only exists in the browser that earned it. Check the code, or earn it again by passing the learning path."
            action={
              <a href="/certificates" className={buttonClass("primary", "md")}>
                Back to certificates
              </a>
            }
          />
        </div>
      </MemberShell>
    );
  }

  return (
    <MemberShell active="assessments">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <a
          href="/certificates"
          className="text-sm font-semibold text-slate-600 hover:text-indigo-700"
        >
          ← Back to certificates
        </a>

        <Card className="mt-4 overflow-hidden">
          <div className="bg-slate-950 px-6 py-8 text-center text-white">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-indigo-500/20 ring-1 ring-indigo-400/40">
              <Award className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="mt-4 text-[11px] font-bold tracking-[0.18em] text-indigo-200 uppercase">
              The Scenes · Certificate of completion
            </p>
            <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight">
              {certificate.learnerName}
            </h1>
            <p className="mt-2 text-sm text-slate-300">has passed every quiz in</p>
            <p className="mt-1 font-display text-xl font-bold">{certificate.courseTitle}</p>
          </div>
          <dl className="grid gap-4 p-6 sm:grid-cols-3">
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.12em] text-slate-500 uppercase">
                Average score
              </dt>
              <dd className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                {certificate.averageScore}%
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.12em] text-slate-500 uppercase">
                Quizzes passed
              </dt>
              <dd className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                {certificate.quizCount}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.12em] text-slate-500 uppercase">
                Issued
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">
                {formatDate(certificate.issuedAt)}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4">
            <p className="inline-flex items-center gap-2 font-mono text-sm font-bold text-slate-700">
              <ShieldCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              {certificate.code}
            </p>
            <Badge tone="amber">Sandbox certificate — not verified by The Scenes</Badge>
          </div>
        </Card>

        <AssessmentNotice className="mt-4" />
      </div>
    </MemberShell>
  );
}
