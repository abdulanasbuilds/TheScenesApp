import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, Award, Check, CheckCircle2, ListChecks, RotateCcw, X } from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Progress,
  buttonClass,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import { gradeAttempt } from "@/features/assessments/domain";
import {
  useAssessments,
  useLearnerName,
  type SubmitAttemptResult,
} from "@/features/assessments/store";
import { AssessmentNotice, InlineError, PassBadge } from "@/features/assessments/ui";
import { useToast } from "@/store/app-store";

export const Route = createFileRoute("/assessments/$quizId")({
  head: () => ({ meta: [{ title: "Quiz — The Scenes" }] }),
  component: QuizPlayerPage,
});

function QuizPlayerPage() {
  const { quizId } = Route.useParams();
  const { state, submitAttempt } = useAssessments();
  const [learnerName, setLearnerName] = useLearnerName();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [error, setError] = useState("");
  const [result, setResult] = useState<SubmitAttemptResult | null>(null);
  const { toast } = useToast();

  const quiz = useMemo(
    () => state.quizzes.find((item) => item.id === quizId),
    [state.quizzes, quizId],
  );

  const answeredCount = quiz
    ? quiz.questions.filter((question) => answers[question.id] !== undefined).length
    : 0;

  if (!quiz) {
    return (
      <MemberShell active="assessments">
        <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
          <EmptyState
            icon={<ListChecks className="h-5 w-5" />}
            title="This quiz is not available"
            description="It may have been removed, or the sandbox sample has not been loaded in this browser. Open Assessments and load the sample to try a quiz."
            action={
              <a href="/assessments" className={buttonClass("primary", "md")}>
                <ArrowLeft className="h-4 w-4" /> Back to assessments
              </a>
            }
          />
        </div>
      </MemberShell>
    );
  }

  const preview = gradeAttempt(
    quiz,
    quiz.questions.map((question) => answers[question.id] ?? -1),
  );

  const handleSubmit = () => {
    if (answeredCount < quiz.questions.length) {
      setError("Answer every question before submitting.");
      return;
    }
    setError("");
    const outcome = submitAttempt({
      quizId: quiz.id,
      learnerName: learnerName.trim() || "Learner",
      answers: quiz.questions.map((question) => answers[question.id] ?? -1),
    });
    if (!outcome) {
      setError("That quiz could not be scored. Please reload and try again.");
      return;
    }
    setResult(outcome);
    toast(
      outcome.attempt.passed ? "Quiz passed" : "Quiz submitted",
      `${outcome.attempt.correctCount} of ${outcome.attempt.totalCount} correct · ${outcome.attempt.scorePercent}%`,
    );
  };

  const retake = () => {
    setAnswers({});
    setResult(null);
    setError("");
  };

  return (
    <MemberShell active="assessments">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
          <a
            href="/assessments"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-700"
          >
            <ArrowLeft className="h-4 w-4" /> Assessments
          </a>
          <p className="mt-4 text-[11px] font-bold tracking-[0.12em] text-indigo-700 uppercase">
            {quiz.courseTitle} · {quiz.moduleTitle}
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
            {quiz.title}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">{quiz.description}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge tone="outline">{quiz.questions.length} questions</Badge>
            <Badge tone="slate">Pass at {quiz.passPercent}%</Badge>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <AssessmentNotice className="mb-6" />

        {result ? (
          <ResultPanel
            quizPassPercent={quiz.passPercent}
            result={result}
            questions={quiz.questions}
            onRetake={retake}
          />
        ) : (
          <>
            <Card className="p-5">
              <Field
                label="Your name (used on the certificate)"
                htmlFor="learner-name"
                hint="Kept in this browser only. It is not sent anywhere."
              >
                <Input
                  id="learner-name"
                  value={learnerName}
                  onChange={(event) => setLearnerName(event.target.value)}
                  placeholder="e.g. Ama Mensah"
                  autoComplete="name"
                />
              </Field>
            </Card>

            <form
              className="mt-5 space-y-5"
              onSubmit={(event) => {
                event.preventDefault();
                handleSubmit();
              }}
            >
              {quiz.questions.map((question, index) => {
                const chosen = answers[question.id];
                return (
                  <fieldset
                    key={question.id}
                    className="rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <legend className="px-1 text-sm font-bold text-slate-900">
                      {index + 1}. {question.prompt}
                    </legend>
                    <div className="mt-3 space-y-2">
                      {question.choices.map((choice, choiceIndex) => {
                        const id = `${question.id}-${choiceIndex}`;
                        const selected = chosen === choiceIndex;
                        return (
                          <label
                            key={id}
                            htmlFor={id}
                            className={cn(
                              "flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm",
                              selected
                                ? "border-indigo-500 bg-indigo-50 text-indigo-950"
                                : "border-slate-200 hover:border-slate-300 hover:bg-slate-50",
                            )}
                          >
                            <input
                              id={id}
                              type="radio"
                              name={question.id}
                              value={choiceIndex}
                              checked={selected}
                              onChange={() =>
                                setAnswers((current) => ({
                                  ...current,
                                  [question.id]: choiceIndex,
                                }))
                              }
                              className="h-4 w-4 accent-indigo-700"
                            />
                            <span>{choice}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}

              {error ? <InlineError>{error}</InlineError> : null}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" size="lg">
                  <Check className="h-4 w-4" /> Submit answers
                </Button>
                <p className="text-xs text-slate-500">
                  {answeredCount} of {quiz.questions.length} answered
                </p>
              </div>
            </form>
          </>
        )}
      </div>
    </MemberShell>
  );
}

function ResultPanel({
  quizPassPercent,
  result,
  questions,
  onRetake,
}: {
  quizPassPercent: number;
  result: SubmitAttemptResult;
  questions: {
    id: string;
    prompt: string;
    choices: string[];
    correctIndex: number;
    explanation: string;
  }[];
  onRetake: () => void;
}) {
  const { attempt, certificate } = result;
  return (
    <div className="space-y-5">
      <Card
        className={cn(
          "p-5",
          attempt.passed ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold tracking-[0.12em] uppercase text-slate-600">
              Your score
            </p>
            <p className="font-display text-4xl font-extrabold text-slate-950">
              {attempt.scorePercent}%
            </p>
            <p className="mt-1 text-sm text-slate-700">
              {attempt.correctCount} of {attempt.totalCount} correct · pass at {quizPassPercent}%
            </p>
          </div>
          <PassBadge passed={attempt.passed} label={attempt.passed ? "Passed" : "Not passed yet"} />
        </div>
        <Progress
          value={attempt.scorePercent}
          tone={attempt.passed ? "emerald" : "clay"}
          className="mt-4"
          label="Quiz score"
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onRetake}>
            <RotateCcw className="h-4 w-4" /> Try again
          </Button>
          <a href="/assessments" className={buttonClass("secondary", "md")}>
            Back to assessments
          </a>
        </div>
      </Card>

      {certificate ? (
        <Card className="border-indigo-200 bg-indigo-50 p-5">
          <div className="flex items-start gap-3">
            <Award className="mt-0.5 h-5 w-5 text-indigo-700" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-extrabold text-slate-950">
                Certificate earned
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">
                You passed every quiz in {certificate.courseTitle}. Your certificate code is{" "}
                <span className="font-mono font-bold">{certificate.code}</span>.
              </p>
              <a
                href={`/certificates/${certificate.code}`}
                className={cn(buttonClass("primary", "sm"), "mt-3")}
              >
                <Award className="h-3.5 w-3.5" /> View certificate
              </a>
            </div>
          </div>
        </Card>
      ) : null}

      <div className="space-y-3">
        <h2 className="font-display text-lg font-extrabold text-slate-950">Review answers</h2>
        {questions.map((question, index) => {
          const chosen = attempt.answers[index] ?? -1;
          const correct = chosen === question.correctIndex;
          return (
            <Card key={question.id} className="p-4">
              <div className="flex items-start gap-2">
                <span
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white",
                    correct ? "bg-emerald-600" : "bg-rose-600",
                  )}
                  aria-hidden="true"
                >
                  {correct ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">
                    {index + 1}. {question.prompt}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    Correct answer:{" "}
                    <span className="font-semibold text-slate-900">
                      {question.choices[question.correctIndex]}
                    </span>
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{question.explanation}</p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <p className="flex items-center gap-2 text-xs text-slate-500">
        <CheckCircle2 className="h-3.5 w-3.5" /> This result is stored in your browser only.
      </p>
    </div>
  );
}
