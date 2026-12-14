/**
 * Learning assessment contracts.
 *
 * Quizzes, attempts and certificates currently live in a local sandbox so the full learning
 * workflow (answer, score, pass, certify) can be demonstrated and tested before a server-side
 * record of attempts exists. Nothing in this module grades against a real learner account or
 * issues a certificate from the server.
 */

export type QuizQuestion = {
  id: string;
  prompt: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
};

export type QuizStatus = "draft" | "published";

export type Quiz = {
  id: string;
  /** Course this quiz belongs to; a course is presented to learners as a learning path. */
  courseTitle: string;
  courseSlug: string;
  moduleTitle: string;
  title: string;
  description: string;
  /** Minimum score (as a percentage) a learner needs before the quiz counts as passed. */
  passPercent: number;
  questions: QuizQuestion[];
  status: QuizStatus;
  createdAt: string;
};

export type QuizAttempt = {
  id: string;
  quizId: string;
  learnerName: string;
  answers: number[];
  correctCount: number;
  totalCount: number;
  scorePercent: number;
  passed: boolean;
  takenAt: string;
};

export type Certificate = {
  id: string;
  /** Deterministic, shareable verification code derived from the learner and course. */
  code: string;
  learnerName: string;
  courseSlug: string;
  courseTitle: string;
  averageScore: number;
  quizCount: number;
  issuedAt: string;
};

export type AssessmentState = {
  quizzes: Quiz[];
  attempts: QuizAttempt[];
  certificates: Certificate[];
};
