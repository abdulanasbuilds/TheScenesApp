import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import {
  Award,
  CheckCircle2,
  FlaskConical,
  ListChecks,
  Play,
  RotateCcw,
  Route as RouteIcon,
} from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import { Badge, Button, Card, EmptyState, Progress, Stat, buttonClass } from "@/components/ui";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { courseProgress, courseQuizzes } from "@/features/assessments/domain";
import { useAssessments, useLearnerName } from "@/features/assessments/store";
import { AssessmentNotice, PassBadge } from "@/features/assessments/ui";
import { useToast } from "@/store/app-store";

export const Route = createFileRoute("/assessments/")({
  loader: async () => {
    await requireAuthenticatedViewer("/assessments");
  },
  head: () => ({
    meta: [
      { title: "Assessments — The Scenes" },
      {
        name: "description",
        content: "Take course quizzes, track your score and collect certificates as you learn.",
      },
    ],
  }),
  component: AssessmentsPage,
});

function AssessmentsPage() {
  const { state, loadSandboxSample } = useAssessments();
  const [learnerName] = useLearnerName();
  const { toast } = useToast();

  const courses = useMemo(() => {
    const slugs: string[] = [];
    state.quizzes.forEach((quiz) => {
      if (quiz.status !== "published") return;
      if (!slugs.includes(quiz.courseSlug)) slugs.push(quiz.courseSlug);
    });
    return slugs.map((slug) => {
      const quizzes = courseQuizzes(state.quizzes, slug);
      return {
        slug,
        title: quizzes[0]?.courseTitle ?? slug,
        quizzes,
        progress: courseProgress(state, slug, learnerName || "Learner"),
      };
    });
  }, [state, learnerName]);

  const attemptedQuizIds = new Set(state.attempts.map((attempt) => attempt.quizId));
  const passedCertificates = state.certificates.length;

  return (
    <MemberShell active="assessments">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                  Knowledge checks
                </p>
                <Badge tone="outline">
                  {learnerName ? `Signed as ${learnerName}` : "Set your name when you submit"}
                </Badge>
              </div>
              <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                Assessments
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Answer the questions, see what you got right, and pass every quiz in a path to earn
                a certificate.
              </p>
            </div>
            <a href="/certificates" className={buttonClass("secondary", "md")}>
              <Award className="h-4 w-4" /> My certificates
            </a>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <AssessmentNotice />

        {courses.length ? (
          <>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Learning paths" value={courses.length} hint="Courses with quizzes" />
              <Stat
                label="Quizzes available"
                value={courses.reduce((sum, course) => sum + course.quizzes.length, 0)}
                hint="Across published paths"
              />
              <Stat
                label="Quizzes attempted"
                value={attemptedQuizIds.size}
                hint="Unique quizzes you have taken"
              />
              <Stat label="Certificates" value={passedCertificates} hint="Earned in this sandbox" />
            </div>

            <div className="mt-8 space-y-6">
              {courses.map((course) => (
                <Card key={course.slug} className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
                    <div className="min-w-0">
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.12em] text-indigo-700 uppercase">
                        <RouteIcon className="h-3.5 w-3.5" aria-hidden="true" /> Learning path
                      </p>
                      <h2 className="mt-1 font-display text-xl font-extrabold text-slate-950">
                        {course.title}
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        {course.progress.passedCount} of {course.progress.quizCount} quizzes passed
                        · average {course.progress.averageScore}%
                      </p>
                    </div>
                    {course.progress.allPassed ? (
                      <Badge tone="green">
                        <CheckCircle2 className="h-3 w-3" /> Path complete
                      </Badge>
                    ) : (
                      <Badge tone="slate">In progress</Badge>
                    )}
                  </div>
                  <div className="px-5 pt-4">
                    <Progress
                      value={
                        course.progress.quizCount
                          ? Math.round(
                              (course.progress.passedCount / course.progress.quizCount) * 100,
                            )
                          : 0
                      }
                      tone="emerald"
                      label={`${course.title} progress`}
                    />
                  </div>
                  <ul className="mt-4 divide-y divide-slate-100">
                    {course.quizzes.map((quiz) => {
                      const best = state.attempts
                        .filter(
                          (attempt) =>
                            attempt.quizId === quiz.id &&
                            attempt.learnerName.trim().toLowerCase() ===
                              (learnerName || "Learner").trim().toLowerCase(),
                        )
                        .sort((a, b) => b.scorePercent - a.scorePercent)[0];
                      return (
                        <li key={quiz.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                            <ListChecks className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-slate-900">{quiz.title}</p>
                            <p className="text-xs text-slate-500">
                              {quiz.moduleTitle} · {quiz.questions.length} questions · pass at{" "}
                              {quiz.passPercent}%
                            </p>
                          </div>
                          {best ? (
                            <PassBadge
                              passed={best.passed}
                              label={
                                best.passed
                                  ? `Passed · ${best.scorePercent}%`
                                  : `${best.scorePercent}% · retry`
                              }
                            />
                          ) : (
                            <Badge tone="outline">Not attempted</Badge>
                          )}
                          <a
                            href={`/assessments/${quiz.id}`}
                            className={buttonClass(best ? "secondary" : "primary", "sm")}
                          >
                            {best ? (
                              <>
                                <RotateCcw className="h-3.5 w-3.5" /> Retake
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5" /> Start quiz
                              </>
                            )}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              ))}
            </div>
          </>
        ) : (
          <EmptyState
            className="mt-6"
            icon={<ListChecks className="h-5 w-5" />}
            title="No quizzes yet"
            description="This preview starts empty. Load a deterministic sample learning path to try quizzes, scoring and certificates end to end."
            action={
              <Button
                onClick={() => {
                  loadSandboxSample();
                  toast(
                    "Sandbox sample loaded",
                    "A sample learning path with two quizzes is ready to attempt.",
                  );
                }}
              >
                <FlaskConical className="h-4 w-4" /> Load sandbox sample
              </Button>
            }
          />
        )}
      </div>
    </MemberShell>
  );
}
