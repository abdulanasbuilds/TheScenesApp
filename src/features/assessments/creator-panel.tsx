import { useMemo, useState, type FormEvent } from "react";
import { Award, CheckCircle2, Eye, EyeOff, ListChecks, Plus, Trash2, X } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
  Stat,
  Textarea,
} from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import type { QuizQuestion } from "./contracts";
import { assessmentSummary } from "./domain";
import { useAssessments, type QuizDraft } from "./store";
import { InlineError, PanelHeading, PassBadge } from "./ui";

type QuestionDraft = {
  prompt: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
};

function blankQuestion(): QuestionDraft {
  return { prompt: "", choices: ["", "", "", ""], correctIndex: 0, explanation: "" };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function AssessmentCreatorPanel() {
  const { state, createQuiz, setQuizStatus, deleteQuiz, loadSandboxSample, resetAll } =
    useAssessments();
  const { toast } = useToast();
  const summary = useMemo(() => assessmentSummary(state), [state]);

  const [courseTitle, setCourseTitle] = useState("");
  const [courseSlug, setCourseSlug] = useState("");
  const [moduleTitle, setModuleTitle] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [passPercent, setPassPercent] = useState("70");
  const [questions, setQuestions] = useState<QuestionDraft[]>([blankQuestion()]);
  const [error, setError] = useState("");

  const updateQuestion = (index: number, patch: Partial<QuestionDraft>) => {
    setQuestions((current) =>
      current.map((question, position) =>
        position === index ? { ...question, ...patch } : question,
      ),
    );
  };

  const resetForm = () => {
    setCourseTitle("");
    setCourseSlug("");
    setModuleTitle("");
    setTitle("");
    setDescription("");
    setPassPercent("70");
    setQuestions([blankQuestion()]);
    setError("");
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const resolvedSlug = courseSlug.trim() || slugify(courseTitle);
    if (!courseTitle.trim() || !title.trim()) {
      setError("Add a course name and a quiz title.");
      return;
    }
    if (!resolvedSlug) {
      setError("The course needs a URL-friendly slug.");
      return;
    }
    const validQuestions: QuizQuestion[] = [];
    for (const [index, question] of questions.entries()) {
      const choices = question.choices.map((choice) => choice.trim()).filter(Boolean);
      if (!question.prompt.trim() || choices.length < 2) {
        setError(`Question ${index + 1} needs a prompt and at least two choices.`);
        return;
      }
      if (question.correctIndex >= choices.length) {
        setError(`Question ${index + 1} needs a valid correct answer.`);
        return;
      }
      validQuestions.push({
        id: `q${index + 1}`,
        prompt: question.prompt.trim(),
        choices,
        correctIndex: question.correctIndex,
        explanation: question.explanation.trim() || "No explanation provided.",
      });
    }
    setError("");
    const draft: QuizDraft = {
      courseTitle: courseTitle.trim(),
      courseSlug: resolvedSlug,
      moduleTitle: moduleTitle.trim() || "Module 1",
      title: title.trim(),
      description: description.trim(),
      passPercent: Number.parseInt(passPercent, 10) || 70,
      questions: validQuestions,
    };
    createQuiz(draft);
    toast("Quiz saved as draft", "Publish it when you are ready for learners to attempt it.");
    resetForm();
  };

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Quizzes" value={summary.quizCount} />
        <Stat label="Published" value={summary.publishedCount} />
        <Stat label="Attempts" value={summary.attemptCount} />
        <Stat label="Pass rate" value={`${summary.passRate}%`} />
        <Stat label="Certificates" value={summary.certificateCount} />
      </div>

      <Card className="p-5">
        <PanelHeading
          title="Build a quiz"
          description="Multiple-choice knowledge checks. New quizzes start as drafts so you can review before learners see them."
          action={
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  loadSandboxSample();
                  toast("Sandbox sample loaded", "A sample learning path was added.");
                }}
              >
                Load sandbox sample
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  resetAll();
                  toast(
                    "Sandbox cleared",
                    "All sandbox quizzes, attempts and certificates removed.",
                  );
                }}
              >
                Clear sandbox
              </Button>
            </div>
          }
        />
        <form className="mt-5 space-y-5" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Course / learning path" htmlFor="quiz-course" required>
              <Input
                id="quiz-course"
                value={courseTitle}
                onChange={(event) => {
                  setCourseTitle(event.target.value);
                  if (!courseSlug) setCourseSlug(slugify(event.target.value));
                }}
                placeholder="e.g. Content Systems Foundations"
              />
            </Field>
            <Field label="Course slug" htmlFor="quiz-course-slug" hint="Used to group quizzes.">
              <Input
                id="quiz-course-slug"
                value={courseSlug}
                onChange={(event) => setCourseSlug(slugify(event.target.value))}
                placeholder="content-systems-foundations"
              />
            </Field>
            <Field label="Module" htmlFor="quiz-module">
              <Input
                id="quiz-module"
                value={moduleTitle}
                onChange={(event) => setModuleTitle(event.target.value)}
                placeholder="Module 1 · Foundations"
              />
            </Field>
            <Field label="Quiz title" htmlFor="quiz-title" required>
              <Input
                id="quiz-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Foundations check"
              />
            </Field>
            <Field label="Description" htmlFor="quiz-description" className="sm:col-span-2">
              <Textarea
                id="quiz-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What this quiz checks."
              />
            </Field>
            <Field label="Pass mark (%)" htmlFor="quiz-pass">
              <Input
                id="quiz-pass"
                type="number"
                min={1}
                max={100}
                value={passPercent}
                onChange={(event) => setPassPercent(event.target.value)}
              />
            </Field>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Questions</h3>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setQuestions((current) => [...current, blankQuestion()])}
              >
                <Plus className="h-3.5 w-3.5" /> Add question
              </Button>
            </div>
            {questions.map((question, index) => (
              <div key={index} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700">Question {index + 1}</p>
                  {questions.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setQuestions((current) =>
                          current.filter((_, position) => position !== index),
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-rose-700"
                      aria-label={`Remove question ${index + 1}`}
                    >
                      <X className="h-3.5 w-3.5" /> Remove
                    </button>
                  ) : null}
                </div>
                <div className="mt-3 space-y-3">
                  <Field label="Prompt" htmlFor={`quiz-q-${index}`}>
                    <Input
                      id={`quiz-q-${index}`}
                      value={question.prompt}
                      onChange={(event) => updateQuestion(index, { prompt: event.target.value })}
                      placeholder="What is the first step…"
                    />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {question.choices.map((choice, choiceIndex) => (
                      <Field
                        key={choiceIndex}
                        label={`Choice ${choiceIndex + 1}`}
                        htmlFor={`quiz-q-${index}-c-${choiceIndex}`}
                      >
                        <Input
                          id={`quiz-q-${index}-c-${choiceIndex}`}
                          value={choice}
                          onChange={(event) =>
                            updateQuestion(index, {
                              choices: question.choices.map((item, position) =>
                                position === choiceIndex ? event.target.value : item,
                              ),
                            })
                          }
                        />
                      </Field>
                    ))}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Correct choice" htmlFor={`quiz-q-${index}-correct`}>
                      <Select
                        id={`quiz-q-${index}-correct`}
                        value={String(question.correctIndex)}
                        onChange={(event) =>
                          updateQuestion(index, {
                            correctIndex: Number.parseInt(event.target.value, 10),
                          })
                        }
                      >
                        {question.choices.map((_, choiceIndex) => (
                          <option key={choiceIndex} value={choiceIndex}>
                            Choice {choiceIndex + 1}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Explanation" htmlFor={`quiz-q-${index}-explain`}>
                      <Input
                        id={`quiz-q-${index}-explain`}
                        value={question.explanation}
                        onChange={(event) =>
                          updateQuestion(index, { explanation: event.target.value })
                        }
                        placeholder="Why this answer is correct."
                      />
                    </Field>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {error ? <InlineError>{error}</InlineError> : null}

          <div className="flex flex-wrap gap-2">
            <Button type="submit">
              <Plus className="h-4 w-4" /> Save quiz
            </Button>
            <Button type="button" variant="ghost" onClick={resetForm}>
              Reset form
            </Button>
          </div>
        </form>
      </Card>

      <section>
        <PanelHeading
          title="Your quizzes"
          description="Publish a quiz so it appears in the learner assessments list. Unpublish to hide it again."
        />
        {state.quizzes.length ? (
          <ul className="mt-4 space-y-3">
            {state.quizzes.map((quiz) => (
              <li
                key={quiz.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">{quiz.title}</p>
                  <p className="text-xs text-slate-500">
                    {quiz.courseTitle} · {quiz.moduleTitle} · {quiz.questions.length} questions ·{" "}
                    {quiz.passPercent}% to pass
                  </p>
                </div>
                <Badge tone={quiz.status === "published" ? "green" : "slate"}>
                  {quiz.status === "published" ? "Published" : "Draft"}
                </Badge>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setQuizStatus(quiz.id, quiz.status === "published" ? "draft" : "published")
                  }
                >
                  {quiz.status === "published" ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> Unpublish
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Publish
                    </>
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => deleteQuiz(quiz.id)}
                  aria-label={`Delete ${quiz.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            className="mt-4"
            icon={<ListChecks className="h-5 w-5" />}
            title="No quizzes yet"
            description="Build one above, or load the sandbox sample to see a working learning path instantly."
          />
        )}
      </section>

      <section>
        <PanelHeading
          title="Attempts"
          description="Every sandbox attempt taken against your quizzes, newest first."
        />
        {state.attempts.length ? (
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Quiz</th>
                  <th className="px-4 py-3">Learner</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Result</th>
                  <th className="px-4 py-3">Taken</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.attempts.map((attempt) => {
                  const quiz = state.quizzes.find((item) => item.id === attempt.quizId);
                  return (
                    <tr key={attempt.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {quiz?.title ?? "Removed quiz"}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{attempt.learnerName}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-700">
                        {attempt.correctCount}/{attempt.totalCount} · {attempt.scorePercent}%
                      </td>
                      <td className="px-4 py-3">
                        <PassBadge passed={attempt.passed} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDate(attempt.takenAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            className="mt-4"
            icon={<CheckCircle2 className="h-5 w-5" />}
            title="No attempts yet"
            description="When someone takes one of your quizzes, the score appears here."
          />
        )}
      </section>

      <section>
        <PanelHeading
          title="Issued certificates"
          description="Certificates are issued automatically when a learner passes every published quiz in a path."
        />
        {state.certificates.length ? (
          <ul className="mt-4 space-y-3">
            {state.certificates.map((certificate) => (
              <li
                key={certificate.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <Award className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">{certificate.learnerName}</p>
                  <p className="text-xs text-slate-500">
                    {certificate.courseTitle} · average {certificate.averageScore}%
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-slate-700">
                  {certificate.code}
                </span>
                <a
                  href={`/certificates/${certificate.code}`}
                  className="text-xs font-bold text-indigo-700"
                >
                  View
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            className="mt-4"
            icon={<Award className="h-5 w-5" />}
            title="No certificates issued yet"
            description="A learner earns a certificate after passing every quiz in a learning path."
          />
        )}
      </section>
    </div>
  );
}
