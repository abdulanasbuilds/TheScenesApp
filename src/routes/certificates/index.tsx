import { createFileRoute } from "@tanstack/react-router";
import { Award, ShieldCheck } from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import { Badge, Card, EmptyState, buttonClass } from "@/components/ui";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { useAssessments } from "@/features/assessments/store";
import { AssessmentNotice } from "@/features/assessments/ui";
import { formatDate } from "@/lib/utils";

export const Route = createFileRoute("/certificates/")({
  loader: async () => {
    await requireAuthenticatedViewer("/certificates");
  },
  head: () => ({
    meta: [
      { title: "Certificates — The Scenes" },
      { name: "description", content: "Certificates you earned by passing a learning path." },
    ],
  }),
  component: CertificatesPage,
});

function CertificatesPage() {
  const { state } = useAssessments();

  return (
    <MemberShell active="assessments">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-4xl px-4 py-7 sm:px-6">
          <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
            Your achievements
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
            Certificates
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Pass every quiz in a learning path to earn its certificate. Each certificate has a code
            you can share.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <AssessmentNotice />

        {state.certificates.length ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {state.certificates.map((certificate) => (
              <Card key={certificate.id} className="flex flex-col p-5">
                <div className="flex items-center gap-2">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                    <Award className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-slate-900">{certificate.courseTitle}</p>
                    <p className="text-xs text-slate-500">
                      Issued {formatDate(certificate.issuedAt)}
                    </p>
                  </div>
                </div>
                <dl className="mt-4 space-y-1 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Learner</dt>
                    <dd className="font-semibold text-slate-900">{certificate.learnerName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Average score</dt>
                    <dd className="font-semibold text-slate-900">{certificate.averageScore}%</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Code</dt>
                    <dd className="font-mono text-xs font-bold text-slate-900">
                      {certificate.code}
                    </dd>
                  </div>
                </dl>
                <a
                  href={`/certificates/${certificate.code}`}
                  className={`${buttonClass("secondary", "sm")} mt-4 self-start`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Open certificate
                </a>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            className="mt-6"
            icon={<Award className="h-5 w-5" />}
            title="No certificates yet"
            description="Pass every quiz in a learning path and your certificate will appear here."
            action={
              <a href="/assessments" className={buttonClass("primary", "md")}>
                Go to assessments
              </a>
            }
            meta={<Badge tone="outline">Sandbox certificates are local to this browser</Badge>}
          />
        )}
      </div>
    </MemberShell>
  );
}
