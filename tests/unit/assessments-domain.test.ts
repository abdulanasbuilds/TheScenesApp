import { describe, expect, test } from "bun:test";
import type { AssessmentState, Quiz, QuizAttempt } from "../../src/features/assessments/contracts";
import {
  assessmentSummary,
  bestAttempt,
  buildCertificate,
  certificateCode,
  certificateSeed,
  courseProgress,
  courseQuizzes,
  courseSlugsWithQuizzes,
  findCertificate,
  gradeAttempt,
  normalizeLearnerName,
} from "../../src/features/assessments/domain";

function makeQuiz(overrides: Partial<Quiz> = {}): Quiz {
  return {
    id: "quiz-1",
    courseTitle: "Foundations",
    courseSlug: "foundations",
    moduleTitle: "Module 1",
    title: "Check",
    description: "",
    passPercent: 70,
    questions: [
      { id: "q1", prompt: "A", choices: ["a", "b"], correctIndex: 0, explanation: "" },
      { id: "q2", prompt: "B", choices: ["a", "b"], correctIndex: 1, explanation: "" },
    ],
    status: "published",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function attempt(overrides: Partial<QuizAttempt> = {}): QuizAttempt {
  return {
    id: "a1",
    quizId: "quiz-1",
    learnerName: "Ama",
    answers: [0, 1],
    correctCount: 2,
    totalCount: 2,
    scorePercent: 100,
    passed: true,
    takenAt: "2026-01-02T00:00:00.000Z",
    ...overrides,
  };
}

describe("gradeAttempt", () => {
  test("scores a perfect attempt and passes", () => {
    const result = gradeAttempt(makeQuiz(), [0, 1]);
    expect(result).toEqual({ correctCount: 2, totalCount: 2, scorePercent: 100, passed: true });
  });

  test("treats unanswered (-1) questions as incorrect", () => {
    const result = gradeAttempt(makeQuiz(), [-1, 1]);
    expect(result.correctCount).toBe(1);
    expect(result.scorePercent).toBe(50);
    expect(result.passed).toBe(false);
  });

  test("passes exactly at the pass mark", () => {
    const quiz = makeQuiz({
      questions: [
        { id: "q1", prompt: "A", choices: ["a", "b"], correctIndex: 0, explanation: "" },
        { id: "q2", prompt: "B", choices: ["a", "b"], correctIndex: 1, explanation: "" },
        { id: "q3", prompt: "C", choices: ["a", "b"], correctIndex: 0, explanation: "" },
      ],
      passPercent: 67,
    });
    const result = gradeAttempt(quiz, [0, 1, 1]);
    expect(result.scorePercent).toBe(67);
    expect(result.passed).toBe(true);
  });

  test("never passes a quiz with no questions", () => {
    const result = gradeAttempt(makeQuiz({ questions: [] }), []);
    expect(result).toEqual({ correctCount: 0, totalCount: 0, scorePercent: 0, passed: false });
  });
});

describe("course grouping", () => {
  test("only published quizzes of a course are returned", () => {
    const quizzes = [
      makeQuiz({ id: "a", courseSlug: "x" }),
      makeQuiz({ id: "b", courseSlug: "x", status: "draft" }),
      makeQuiz({ id: "c", courseSlug: "y" }),
    ];
    expect(courseQuizzes(quizzes, "x").map((quiz) => quiz.id)).toEqual(["a"]);
    expect(courseSlugsWithQuizzes(quizzes)).toEqual(["x", "y"]);
  });
});

describe("bestAttempt", () => {
  test("picks the highest score, then the most recent", () => {
    const attempts = [
      attempt({ id: "a1", scorePercent: 50, takenAt: "2026-01-02T00:00:00.000Z" }),
      attempt({ id: "a2", scorePercent: 90, takenAt: "2026-01-01T00:00:00.000Z" }),
      attempt({ id: "a3", scorePercent: 90, takenAt: "2026-01-03T00:00:00.000Z" }),
    ];
    expect(bestAttempt(attempts, "quiz-1", "ama")?.id).toBe("a3");
  });

  test("matches learner names case- and space-insensitively", () => {
    const attempts = [attempt({ learnerName: "  Ama  " })];
    expect(bestAttempt(attempts, "quiz-1", "ama")?.id).toBe("a1");
  });
});

describe("courseProgress", () => {
  test("reports passed count and average score", () => {
    const state = {
      quizzes: [makeQuiz({ id: "q1" }), makeQuiz({ id: "q2" })],
      attempts: [
        attempt({ id: "a1", quizId: "q1", scorePercent: 100, passed: true }),
        attempt({ id: "a2", quizId: "q2", scorePercent: 50, passed: false }),
      ],
    };
    const progress = courseProgress(state, "foundations", "Ama");
    expect(progress).toEqual({
      quizCount: 2,
      passedCount: 1,
      allPassed: false,
      averageScore: 75,
    });
  });
});

describe("certificate", () => {
  const state = {
    quizzes: [makeQuiz({ id: "q1" }), makeQuiz({ id: "q2" })],
    attempts: [
      attempt({ id: "a1", quizId: "q1", scorePercent: 100, passed: true }),
      attempt({ id: "a2", quizId: "q2", scorePercent: 80, passed: true }),
    ],
    certificates: [],
  } satisfies AssessmentState;

  test("issues when every quiz is passed", () => {
    const certificate = buildCertificate(state, "foundations", "Ama", "2026-02-01T00:00:00.000Z");
    expect(certificate).not.toBeNull();
    expect(certificate?.averageScore).toBe(90);
    expect(certificate?.quizCount).toBe(2);
    expect(certificate?.learnerName).toBe("Ama");
  });

  test("does not issue twice for the same learner and course", () => {
    const first = buildCertificate(state, "foundations", "Ama", "2026-02-01T00:00:00.000Z")!;
    const second = buildCertificate(
      { ...state, certificates: [first] },
      "foundations",
      "Ama",
      "2026-02-02T00:00:00.000Z",
    );
    expect(second).toBeNull();
    expect(findCertificate([first], "foundations", "ama")?.id).toBe(first.id);
  });

  test("does not issue while a quiz is still failed", () => {
    const failing = {
      ...state,
      attempts: [attempt({ id: "a1", quizId: "q1", passed: true, scorePercent: 100 })],
    };
    expect(buildCertificate(failing, "foundations", "Ama", "2026-02-01T00:00:00.000Z")).toBeNull();
  });

  test("certificate codes are stable and seed-specific", () => {
    const a = certificateCode(certificateSeed("foundations", "Ama"));
    const b = certificateCode(certificateSeed("foundations", "ama"));
    const c = certificateCode(certificateSeed("foundations", "Kofi"));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^TS-[A-Z0-9]{3}-[A-Z0-9]{4}$/);
  });
});

describe("assessmentSummary", () => {
  test("counts quizzes, attempts, pass rate and certificates", () => {
    const state: AssessmentState = {
      quizzes: [makeQuiz({ id: "q1" }), makeQuiz({ id: "q2", status: "draft" })],
      attempts: [
        attempt({ id: "a1", passed: true }),
        attempt({ id: "a2", passed: false, scorePercent: 30 }),
      ],
      certificates: [
        {
          id: "cert-1",
          code: "TS-AAA-0001",
          learnerName: "Ama",
          courseSlug: "foundations",
          courseTitle: "Foundations",
          averageScore: 90,
          quizCount: 2,
          issuedAt: "2026-02-01T00:00:00.000Z",
        },
      ],
    };
    expect(assessmentSummary(state)).toEqual({
      quizCount: 2,
      publishedCount: 1,
      attemptCount: 2,
      passRate: 50,
      certificateCount: 1,
    });
  });
});

describe("normalizeLearnerName", () => {
  test("trims, lowercases and collapses whitespace", () => {
    expect(normalizeLearnerName("  Ama   Mensah  ")).toBe("ama mensah");
  });
});
