/**
 * Pure assessment logic.
 *
 * Everything here is deterministic and side-effect free so it can be unit-tested and reused by
 * both the learner quiz player and the creator assessment workspace. It scores answers, decides
 * pass/fail, and works out certificate eligibility. It does not persist anything.
 */

import type { AssessmentState, Certificate, Quiz, QuizAttempt } from "./contracts";

export type GradeResult = {
  correctCount: number;
  totalCount: number;
  scorePercent: number;
  passed: boolean;
};

/** Normalise a learner name for comparison; the sandbox is case- and space-insensitive. */
export function normalizeLearnerName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Score a set of answers against a quiz. `answers[i]` is the chosen choice index for question `i`,
 * or `-1` when the learner left the question unanswered.
 */
export function gradeAttempt(quiz: Quiz, answers: number[]): GradeResult {
  const totalCount = quiz.questions.length;
  let correctCount = 0;
  quiz.questions.forEach((question, index) => {
    if (answers[index] === question.correctIndex) correctCount += 1;
  });
  const scorePercent = totalCount ? Math.round((correctCount / totalCount) * 100) : 0;
  return {
    correctCount,
    totalCount,
    scorePercent,
    passed: totalCount > 0 && scorePercent >= quiz.passPercent,
  };
}

/** Published quizzes that belong to a course, in the order they should be attempted. */
export function courseQuizzes(quizzes: Quiz[], courseSlug: string): Quiz[] {
  return quizzes.filter((quiz) => quiz.courseSlug === courseSlug && quiz.status === "published");
}

/** Distinct course slugs that have at least one published quiz. */
export function courseSlugsWithQuizzes(quizzes: Quiz[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  quizzes.forEach((quiz) => {
    if (quiz.status !== "published" || seen.has(quiz.courseSlug)) return;
    seen.add(quiz.courseSlug);
    ordered.push(quiz.courseSlug);
  });
  return ordered;
}

/** The learner's best attempt for one quiz (highest score, then most recent). */
export function bestAttempt(
  attempts: QuizAttempt[],
  quizId: string,
  learnerName: string,
): QuizAttempt | undefined {
  const name = normalizeLearnerName(learnerName);
  return attempts
    .filter(
      (attempt) => attempt.quizId === quizId && normalizeLearnerName(attempt.learnerName) === name,
    )
    .sort((a, b) => b.scorePercent - a.scorePercent || b.takenAt.localeCompare(a.takenAt))[0];
}

export function attemptsForQuiz(attempts: QuizAttempt[], quizId: string): QuizAttempt[] {
  return attempts
    .filter((attempt) => attempt.quizId === quizId)
    .sort((a, b) => b.takenAt.localeCompare(a.takenAt));
}

export type CourseProgress = {
  quizCount: number;
  passedCount: number;
  allPassed: boolean;
  averageScore: number;
};

/** How far a learner has progressed through a course's quizzes. */
export function courseProgress(
  state: Pick<AssessmentState, "quizzes" | "attempts">,
  courseSlug: string,
  learnerName: string,
): CourseProgress {
  const quizzes = courseQuizzes(state.quizzes, courseSlug);
  if (!quizzes.length) return { quizCount: 0, passedCount: 0, allPassed: false, averageScore: 0 };
  let passedCount = 0;
  let scoreSum = 0;
  quizzes.forEach((quiz) => {
    const best = bestAttempt(state.attempts, quiz.id, learnerName);
    scoreSum += best?.scorePercent ?? 0;
    if (best?.passed) passedCount += 1;
  });
  return {
    quizCount: quizzes.length,
    passedCount,
    allPassed: passedCount === quizzes.length,
    averageScore: Math.round(scoreSum / quizzes.length),
  };
}

/** Deterministic, non-secret verification code for a certificate. */
export function certificateCode(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const value = (hash >>> 0).toString(36).toUpperCase().padStart(7, "0").slice(0, 7);
  return `TS-${value.slice(0, 3)}-${value.slice(3, 7)}`;
}

export function certificateSeed(courseSlug: string, learnerName: string): string {
  return `${courseSlug}::${normalizeLearnerName(learnerName)}`;
}

export function findCertificate(
  certificates: Certificate[],
  courseSlug: string,
  learnerName: string,
): Certificate | undefined {
  const name = normalizeLearnerName(learnerName);
  return certificates.find(
    (certificate) =>
      certificate.courseSlug === courseSlug &&
      normalizeLearnerName(certificate.learnerName) === name,
  );
}

/**
 * Build a certificate when a learner has passed every published quiz in a course and no
 * certificate exists yet. Returns `null` when the learner is not yet eligible.
 */
export function buildCertificate(
  state: AssessmentState,
  courseSlug: string,
  learnerName: string,
  nowIso: string,
): Certificate | null {
  const progress = courseProgress(state, courseSlug, learnerName);
  if (!progress.allPassed || progress.quizCount === 0) return null;
  if (findCertificate(state.certificates, courseSlug, learnerName)) return null;
  const quizzes = courseQuizzes(state.quizzes, courseSlug);
  return {
    id: `cert-${certificateCode(certificateSeed(courseSlug, learnerName))}`,
    code: certificateCode(certificateSeed(courseSlug, learnerName)),
    learnerName: learnerName.trim() || "Learner",
    courseSlug,
    courseTitle: quizzes[0]?.courseTitle ?? courseSlug,
    averageScore: progress.averageScore,
    quizCount: progress.quizCount,
    issuedAt: nowIso,
  };
}

/** Aggregate creator-facing numbers for the assessment workspace. */
export function assessmentSummary(state: AssessmentState) {
  const published = state.quizzes.filter((quiz) => quiz.status === "published");
  const attempts = state.attempts.length
    ? Math.round(
        (state.attempts.filter((attempt) => attempt.passed).length / state.attempts.length) * 100,
      )
    : 0;
  return {
    quizCount: state.quizzes.length,
    publishedCount: published.length,
    attemptCount: state.attempts.length,
    passRate: attempts,
    certificateCount: state.certificates.length,
  };
}
