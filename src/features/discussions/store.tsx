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
import type { DiscussionPost, DiscussionReport, DiscussionState, ReportReason } from "./contracts";
import {
  addPost as addPostToState,
  addReply as addReplyToState,
  addReport as addReportToState,
  resolveReport as resolveReportInState,
} from "./domain";

const STORAGE_KEY = "the-scenes-discussions-v1";
const SCHEMA_VERSION = 1;

const SAMPLE_PREFIX = "sample-";

/**
 * Deterministic sample learning-path discussions used to exercise the board end to end. They are
 * only installed by an explicit "Load sandbox sample" action so a fresh preview never pretends a
 * real conversation exists.
 */
const samplePosts: DiscussionPost[] = [
  {
    id: `${SAMPLE_PREFIX}post-foundations-intro`,
    courseSlug: "content-systems-foundations",
    courseTitle: "Content Systems Foundations",
    authorName: "Ama Mensah",
    title: "How do you decide what to publish first?",
    body: "I finished module one and I am stuck choosing between three ideas. What helped you pick the first piece of a new system?",
    pinned: true,
    createdAt: "2026-12-02T10:15:00.000Z",
    replies: [
      {
        id: `${SAMPLE_PREFIX}reply-foundations-1`,
        authorName: "Kwame Osei",
        body: "Pick the one you can ship this week without a new tool. Momentum beats the perfect topic.",
        createdAt: "2026-12-02T12:40:00.000Z",
      },
      {
        id: `${SAMPLE_PREFIX}reply-foundations-2`,
        authorName: "Ama Mensah",
        body: "That is helpful. I chose the shortest one and it is already drafted.",
        createdAt: "2026-12-02T15:05:00.000Z",
      },
    ],
  },
  {
    id: `${SAMPLE_PREFIX}post-publishing-cadence`,
    courseSlug: "content-systems-foundations",
    courseTitle: "Content Systems Foundations",
    authorName: "Kwame Osei",
    title: "Realistic weekly cadence for a one-person studio",
    body: "Two posts a week is what I can sustain. Has anyone kept that going for more than a month?",
    pinned: false,
    createdAt: "2026-12-03T08:30:00.000Z",
    replies: [
      {
        id: `${SAMPLE_PREFIX}reply-publishing-1`,
        authorName: "Nadia Bello",
        body: "Yes — batching the drafts on Monday makes the second post much easier.",
        createdAt: "2026-12-03T11:20:00.000Z",
      },
    ],
  },
  {
    id: `${SAMPLE_PREFIX}post-leadership-warmstart`,
    courseSlug: "community-leadership",
    courseTitle: "Community Leadership",
    authorName: "Nadia Bello",
    title: "First prompt for a brand-new community",
    body: "What single question do you open with so members actually reply instead of lurking?",
    pinned: false,
    createdAt: "2026-12-04T09:00:00.000Z",
    replies: [],
  },
];

function emptyState(): DiscussionState {
  return { posts: [], reports: [] };
}

type StoredEnvelope = { version: number; state: DiscussionState };

function loadState(): DiscussionState {
  if (typeof window === "undefined") return emptyState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as StoredEnvelope;
    if (!parsed || parsed.version !== SCHEMA_VERSION || !parsed.state) return emptyState();
    const posts = Array.isArray(parsed.state.posts) ? parsed.state.posts : [];
    const reports = Array.isArray(parsed.state.reports) ? parsed.state.reports : [];
    return { posts, reports };
  } catch {
    return emptyState();
  }
}

type Action =
  | { type: "hydrate"; state: DiscussionState }
  | { type: "post.create"; post: DiscussionPost }
  | { type: "reply.create"; postId: string; reply: DiscussionPost["replies"][number] }
  | { type: "post.togglePin"; id: string }
  | { type: "post.delete"; id: string }
  | { type: "reply.delete"; postId: string; replyId: string }
  | { type: "report.create"; report: DiscussionReport }
  | { type: "report.resolve"; id: string; status: "dismissed" | "removed" }
  | { type: "sample.load" }
  | { type: "resetAll" };

function reducer(state: DiscussionState, action: Action): DiscussionState {
  switch (action.type) {
    case "hydrate":
      return action.state;
    case "post.create":
      return { ...state, posts: addPostToState(state.posts, action.post) };
    case "reply.create":
      return { ...state, posts: addReplyToState(state.posts, action.postId, action.reply) };
    case "post.togglePin":
      return {
        ...state,
        posts: state.posts.map((post) =>
          post.id === action.id ? { ...post, pinned: !post.pinned } : post,
        ),
      };
    case "post.delete":
      return { ...state, posts: state.posts.filter((post) => post.id !== action.id) };
    case "reply.delete":
      return {
        ...state,
        posts: state.posts.map((post) =>
          post.id === action.postId
            ? { ...post, replies: post.replies.filter((reply) => reply.id !== action.replyId) }
            : post,
        ),
      };
    case "report.create":
      return { ...state, reports: addReportToState(state.reports, action.report) };
    case "report.resolve":
      return {
        ...state,
        reports: resolveReportInState(state.reports, action.id, action.status),
      };
    case "sample.load": {
      if (state.posts.some((post) => post.id.startsWith(SAMPLE_PREFIX))) return state;
      return { ...state, posts: [...samplePosts, ...state.posts] };
    }
    case "resetAll":
      return emptyState();
    default:
      return state;
  }
}

export type PostDraft = {
  courseSlug: string;
  courseTitle: string;
  authorName: string;
  title: string;
  body: string;
};

export type ReplyDraft = {
  postId: string;
  authorName: string;
  body: string;
};

export type ReportDraft = {
  postId: string;
  replyId?: string;
  reporterName: string;
  reason: ReportReason;
  note?: string;
};

type DiscussionContextValue = {
  state: DiscussionState;
  createPost: (draft: PostDraft) => DiscussionPost | null;
  addReply: (draft: ReplyDraft) => boolean;
  togglePin: (id: string) => void;
  deletePost: (id: string) => void;
  deleteReply: (postId: string, replyId: string) => void;
  reportContent: (draft: ReportDraft) => boolean;
  resolveReport: (id: string, status: "dismissed" | "removed") => void;
  loadSandboxSample: () => void;
  resetAll: () => void;
};

const DiscussionContext = createContext<DiscussionContextValue | null>(null);

export function DiscussionProvider({ children }: { children: ReactNode }) {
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
      // A full or blocked quota keeps the in-memory board usable; it just will not survive a reload.
    }
  }, [state]);

  const createPost = useCallback((draft: PostDraft): DiscussionPost | null => {
    const title = draft.title.trim();
    const body = draft.body.trim();
    const courseSlug = draft.courseSlug.trim();
    if (!title || !body || !courseSlug) return null;
    const post: DiscussionPost = {
      id: createLocalId("post"),
      courseSlug,
      courseTitle: draft.courseTitle.trim() || courseSlug,
      authorName: draft.authorName.trim() || "Learner",
      title,
      body,
      pinned: false,
      createdAt: new Date().toISOString(),
      replies: [],
    };
    dispatch({ type: "post.create", post });
    return post;
  }, []);

  const addReply = useCallback((draft: ReplyDraft): boolean => {
    const body = draft.body.trim();
    if (!body) return false;
    dispatch({
      type: "reply.create",
      postId: draft.postId,
      reply: {
        id: createLocalId("reply"),
        authorName: draft.authorName.trim() || "Learner",
        body,
        createdAt: new Date().toISOString(),
      },
    });
    return true;
  }, []);

  const togglePin = useCallback((id: string) => dispatch({ type: "post.togglePin", id }), []);
  const deletePost = useCallback((id: string) => dispatch({ type: "post.delete", id }), []);
  const deleteReply = useCallback(
    (postId: string, replyId: string) => dispatch({ type: "reply.delete", postId, replyId }),
    [],
  );

  const reportContent = useCallback(
    (draft: ReportDraft): boolean => {
      const post = state.posts.find((item) => item.id === draft.postId);
      if (!post) return false;
      const reply = draft.replyId
        ? post.replies.find((item) => item.id === draft.replyId)
        : undefined;
      if (draft.replyId && !reply) return false;
      const reporterName = draft.reporterName.trim() || "Learner";
      const report: DiscussionReport = {
        id: createLocalId("report"),
        postId: post.id,
        replyId: reply?.id ?? null,
        courseTitle: post.courseTitle,
        targetTitle: reply ? `Reply by ${reply.authorName}` : post.title,
        targetAuthor: reply?.authorName ?? post.authorName,
        reporterName,
        reason: draft.reason,
        note: (draft.note ?? "").trim(),
        createdAt: new Date().toISOString(),
        status: "open",
      };
      const duplicate = state.reports.some(
        (existing) =>
          existing.status === "open" &&
          existing.postId === report.postId &&
          (existing.replyId ?? "") === (report.replyId ?? "") &&
          existing.reporterName.toLowerCase() === reporterName.toLowerCase(),
      );
      if (duplicate) return false;
      dispatch({ type: "report.create", report });
      return true;
    },
    [state.posts, state.reports],
  );

  const resolveReport = useCallback(
    (id: string, status: "dismissed" | "removed") =>
      dispatch({ type: "report.resolve", id, status }),
    [],
  );

  const loadSandboxSample = useCallback(() => dispatch({ type: "sample.load" }), []);
  const resetAll = useCallback(() => dispatch({ type: "resetAll" }), []);

  const value = useMemo<DiscussionContextValue>(
    () => ({
      state,
      createPost,
      addReply,
      togglePin,
      deletePost,
      deleteReply,
      reportContent,
      resolveReport,
      loadSandboxSample,
      resetAll,
    }),
    [
      state,
      createPost,
      addReply,
      togglePin,
      deletePost,
      deleteReply,
      reportContent,
      resolveReport,
      loadSandboxSample,
      resetAll,
    ],
  );

  return <DiscussionContext.Provider value={value}>{children}</DiscussionContext.Provider>;
}

export function useDiscussions(): DiscussionContextValue {
  const context = useContext(DiscussionContext);
  if (!context) throw new Error("useDiscussions must be used inside DiscussionProvider");
  return context;
}

const AUTHOR_NAME_KEY = "the-scenes-discussion-author";
const authorNameListeners = new Set<() => void>();

function readAuthorName(): string {
  try {
    return window.localStorage.getItem(AUTHOR_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribeAuthorName(callback: () => void): () => void {
  authorNameListeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    authorNameListeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function authorNameServerSnapshot(): string {
  return "";
}

/**
 * The display name attached to local discussion posts. It stays outside the board state so a fresh
 * preview never shows a fabricated author for someone who has not entered a name yet.
 */
export function useAuthorName(): [string, (name: string) => void] {
  const name = useSyncExternalStore(subscribeAuthorName, readAuthorName, authorNameServerSnapshot);
  const setName = useCallback((next: string) => {
    try {
      window.localStorage.setItem(AUTHOR_NAME_KEY, next);
    } catch {
      // Storage being unavailable only means the name is not remembered across reloads.
    }
    authorNameListeners.forEach((listener) => listener());
  }, []);
  return [name, setName];
}
