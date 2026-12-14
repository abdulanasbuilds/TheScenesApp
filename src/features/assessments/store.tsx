import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createLocalId } from "@/lib/utils";
import { useIsomorphicLayoutEffect } from "@/features/shared/use-isomorphic-layout-effect";
import type { AssessmentState, Certificate, Quiz, QuizAttempt, QuizQuestion } from "./contracts";
import { buildCertificate, gradeAttempt } from "./domain";

const STORAGE_KEY = "the-scenes-assessments-v1";
const SCHEMA_VERSION = 1;

const SAMPLE_PREFIX = "sample-";

/**
 * Deterministic sample business used to exercise the learning workspace end to end. It is only
 * installed by an explicit "Load sandbox sample" action, never automatically, so a fresh preview
 * never pretends a real course or quiz exists.
 */
const sampleQuizzes: Quiz[] = [
  {
    id: `${SAMPLE_PREFIX}quiz-foundations`,
    courseTitle: "Content Systems Foundations",
    courseSlug: "content-systems-foundations",
    moduleTitle: "Module 1 · Foundations",
    title: "Foundations check",
    description: "A short knowledge check on the core ideas from module one.",
    passPercent: 70,
    questions: [
      {
        id: "q1",
        prompt: "What is the first step before choosing tools for a content system?",
        choices: [
          "Choose the most popular tool",
          "Describe the outcome you want to repeat",
          "Automate everything immediately",
          "Buy a template pack",
        ],
        correctIndex: 1,
        explanation:
          "Start from the repeatable outcome, then pick the smallest tool that gets you there.",
      },
      {
        id: "q2",
        prompt: "A good weekly cadence is best described as one that…",
        choices: [
          "Is identical for every creator",
          "Fits the time and energy you actually have",
          "Requires a paid subscription",
          "Produces the most posts possible",
        ],
        correctIndex: 1,
        explanation: "A cadence only holds if it fits real time and energy.",
      },
      {
        id: "q3",
        prompt: "Which artefact keeps a content system honest over time?",
        choices: [
          "A private journal",
          "A single big file",
          "A visible, reviewed checklist",
          "A folder of screenshots",
        ],
        correctIndex: 2,
        explanation: "Visible checklists make gaps obvious before they become habits.",
      },
    ],
    status: "published",
    createdAt: "2026-11-20T09:00:00.000Z",
  },
  {
    id: `${SAMPLE_PREFIX}quiz-publishing`,
    courseTitle: "Content Systems Foundations",
    courseSlug: "content-systems-foundations",
    moduleTitle: "Module 2 · Publishing",
    title: "Publishing check",
    description: "Confirm you can ship a piece from draft to published without rework.",
    passPercent: 70,
    questions: [
      {
        id: "q1",
        prompt: "What should happen immediately after a piece is published?",
        choices: [
          "Rewrite it from scratch",
          "Capture the result so the next one is easier",
          "Delete the draft",
          "Start a new unrelated project",
        ],
        correctIndex: 1,
        explanation: "Capturing the result turns one publish into a reusable pattern.",
      },
      {
        id: "q2",
        prompt: "The smallest correct change principle means you should…",
        choices: [
          "Change everything at once",
          "Only change what the evidence supports",
          "Never change anything",
          "Wait for a redesign",
        ],
        correctIndex: 1,
        explanation: "Small, evidence-backed changes are easier to review and keep.",
      },
      {
        id: "q3",
        prompt: "Why keep a receipt of each publish?",
        choices: [
          "It replaces testing",
          "It is required by law",
          "It shows what actually shipped and when",
          "It increases reach automatically",
        ],
        correctIndex: 2,
        explanation: "A record of what shipped is the base for honest reporting.",
      },
    ],
    status: "published",
    createdAt: "2026-11-21T09:00:00.000Z",
  },
  {
    id: `${SAMPLE_PREFIX}quiz-draft`,
    courseTitle: "Community Leadership",
    courseSlug: "community-leadership",
    moduleTitle: "Module 1 · Getting started",
    title: "Warm-start draft",
    description: "An unpublished draft quiz used to show the creator draft flow.",
    passPercent: 70,
    questions: [
      {
        id: "q1",
        prompt: "What makes a community feel alive on day one?",
        choices: [
          "A large member count",
          "One clear prompt people can answer",
          "Many channels",
          "A paid tier",
        ],
        correctIndex: 1,
        explanation: "One clear prompt is easier to answer than a busy room.",
      },
    ],
    status: "draft",
    createdAt: "2026-11-22T09:00:00.000Z",
  },
];

function emptyState(): AssessmentState {
  return { quizzes: [], attempts: [], certificates: [] };
}

type StoredEnvelope = { version: number; state: AssessmentState };

function loadState(): AssessmentState {
  if (typeof window === "undefined") return emptyState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as StoredEnvelope;
    if (!parsed || parsed.version !== SCHEMA_VERSION || !parsed.state) return emptyState();
    const { quizzes = [], attempts = [], certificates = [] } = parsed.state;
    if (!Array.isArray(quizzes) || !Array.isArray(attempts) || !Array.isArray(certificates)) {
      return emptyState();
    }
    return { quizzes, attempts, certificates };
  } catch {
    return emptyState();
  }
}

type Action =
  | { type: "hydrate"; state: AssessmentState }
  | { type: "quiz.create"; quiz: Quiz }
  | { type: "quiz.setStatus"; id: string; status: Quiz["status"] }
  | { type: "quiz.delete"; id: string }
  | { type: "attempt.submit"; attempt: QuizAttempt; certificate: Certificate | null }
  | { type: "sample.load" }
  | { type: "resetAll" };

function reducer(state: AssessmentState, action: Action): AssessmentState {
  switch (action.type) {
    case "hydrate":
      return action.state;
    case "quiz.create":
      return { ...state, quizzes: [action.quiz, ...state.quizzes] };
    case "quiz.setStatus":
      return {
        ...state,
        quizzes: state.quizzes.map((quiz) =>
          quiz.id === action.id ? { ...quiz, status: action.status } : quiz,
        ),
      };
    case "quiz.delete":
      return {
        ...state,
        quizzes: state.quizzes.filter((quiz) => quiz.id !== action.id),
        attempts: state.attempts.filter((attempt) => attempt.quizId !== action.id),
      };
    case "attempt.submit": {
      const certificates =
        action.certificate && !state.certificates.some((c) => c.id === action.certificate!.id)
          ? [action.certificate, ...state.certificates]
          : state.certificates;
      return { ...state, attempts: [action.attempt, ...state.attempts], certificates };
    }
    case "sample.load": {
      if (state.quizzes.some((quiz) => quiz.id.startsWith(SAMPLE_PREFIX))) return state;
      return { ...state, quizzes: [...sampleQuizzes, ...state.quizzes] };
    }
    case "resetAll":
      return emptyState();
    default:
      return state;
  }
}

export type QuizDraft = {
  courseTitle: string;
  courseSlug: string;
  moduleTitle: string;
  title: string;
  description: string;
  passPercent: number;
  questions: QuizQuestion[];
};

export type SubmitAttemptInput = {
  quizId: string;
  learnerName: string;
  answers: number[];
};

export type SubmitAttemptResult = {
  attempt: QuizAttempt;
  certificate: Certificate | null;
};

type AssessmentContextValue = {
  state: AssessmentState;
  createQuiz: (draft: QuizDraft) => Quiz;
  setQuizStatus: (id: string, status: Quiz["status"]) => void;
  deleteQuiz: (id: string) => void;
  submitAttempt: (input: SubmitAttemptInput) => SubmitAttemptResult | null;
  loadSandboxSample: () => void;
  resetAll: () => void;
};

const AssessmentContext = createContext<AssessmentContextValue | null>(null);

export function AssessmentProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, emptyState);
  const hydratedRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    dispatch({ type: "hydrate", state: loadState() });
    hydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: SCHEMA_VERSION, state } satisfies StoredEnvelope),
      );
    } catch {
      // A full or blocked storage quota must not break the workspace; the session keeps its
      // in-memory state and simply will not survive a reload.
    }
  }, [state]);

  const createQuiz = useCallback((draft: QuizDraft) => {
    const quiz: Quiz = {
      id: createLocalId("quiz"),
      courseTitle: draft.courseTitle.trim(),
      courseSlug: draft.courseSlug.trim(),
      moduleTitle: draft.moduleTitle.trim(),
      title: draft.title.trim(),
      description: draft.description.trim(),
      passPercent: Math.max(1, Math.min(100, Math.round(draft.passPercent))),
      questions: draft.questions,
      status: "draft",
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: "quiz.create", quiz });
    return quiz;
  }, []);

  const setQuizStatus = useCallback((id: string, status: Quiz["status"]) => {
    dispatch({ type: "quiz.setStatus", id, status });
  }, []);

  const deleteQuiz = useCallback((id: string) => {
    dispatch({ type: "quiz.delete", id });
  }, []);

  const loadSandboxSample = useCallback(() => {
    dispatch({ type: "sample.load" });
  }, []);

  const resetAll = useCallback(() => {
    dispatch({ type: "resetAll" });
  }, []);

  const submitAttempt = useCallback(
    (input: SubmitAttemptInput): SubmitAttemptResult | null => {
      const quiz = state.quizzes.find((item) => item.id === input.quizId);
      if (!quiz) return null;
      const learnerName = input.learnerName.trim() || "Learner";
      const grade = gradeAttempt(quiz, input.answers);
      const nowIso = new Date().toISOString();
      const attempt: QuizAttempt = {
        id: createLocalId("attempt"),
        quizId: quiz.id,
        learnerName,
        answers: input.answers,
        correctCount: grade.correctCount,
        totalCount: grade.totalCount,
        scorePercent: grade.scorePercent,
        passed: grade.passed,
        takenAt: nowIso,
      };
      // Certificates are computed against the state that already includes this attempt.
      const certificate = buildCertificate(
        { ...state, attempts: [attempt, ...state.attempts] },
        quiz.courseSlug,
        learnerName,
        nowIso,
      );
      dispatch({ type: "attempt.submit", attempt, certificate });
      return { attempt, certificate };
    },
    [state],
  );

  const value = useMemo<AssessmentContextValue>(
    () => ({
      state,
      createQuiz,
      setQuizStatus,
      deleteQuiz,
      submitAttempt,
      loadSandboxSample,
      resetAll,
    }),
    [state, createQuiz, setQuizStatus, deleteQuiz, submitAttempt, loadSandboxSample, resetAll],
  );

  return <AssessmentContext.Provider value={value}>{children}</AssessmentContext.Provider>;
}

export function useAssessments(): AssessmentContextValue {
  const context = useContext(AssessmentContext);
  if (!context) throw new Error("useAssessments must be used inside AssessmentProvider");
  return context;
}

const LEARNER_NAME_KEY = "the-scenes-learner-name";
const learnerNameListeners = new Set<() => void>();

function readLearnerName(): string {
  try {
    return window.localStorage.getItem(LEARNER_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribeLearnerName(callback: () => void): () => void {
  learnerNameListeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    learnerNameListeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function learnerNameServerSnapshot(): string {
  return "";
}

/**
 * The learner name used to attribute local attempts and certificates. It is kept outside the
 * assessment state so an empty preview never shows a fabricated learner for someone who has not
 * entered a name yet. `useSyncExternalStore` reads it safely during SSR and hydration.
 */
export function useLearnerName(): [string, (name: string) => void] {
  const name = useSyncExternalStore(
    subscribeLearnerName,
    readLearnerName,
    learnerNameServerSnapshot,
  );
  const setName = useCallback((next: string) => {
    try {
      window.localStorage.setItem(LEARNER_NAME_KEY, next);
    } catch {
      // Storage being unavailable only means the name is not remembered across reloads.
    }
    learnerNameListeners.forEach((listener) => listener());
  }, []);
  return [name, setName];
}
