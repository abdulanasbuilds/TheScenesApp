import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import { createLocalId } from "@/lib/utils";
import { useIsomorphicLayoutEffect } from "@/features/shared/use-isomorphic-layout-effect";
import type { Conversation, DirectMessage, MessagingState } from "./contracts";
import { appendMessage, markRead, totalUnread } from "./domain";

const STORAGE_KEY = "the-scenes-messaging-v1";
const SCHEMA_VERSION = 1;
const SAMPLE_PREFIX = "sample-";

/**
 * Deterministic sample conversations used to exercise the messaging workspace. They are installed
 * only by an explicit action, never automatically, and are clearly labelled as sample threads.
 */
const sampleConversations: Conversation[] = [
  {
    id: `${SAMPLE_PREFIX}ama-mensah`,
    participantName: "Ama Mensah",
    participantHandle: "ama-mensah",
    participantRole: "Community host",
    online: true,
    unread: 1,
    updatedAt: "2026-12-12T09:24:00.000Z",
    messages: [
      {
        id: "m1",
        author: "them",
        body: "Welcome to the scene! The start-here post has the house rules and the first prompt.",
        sentAt: "2026-12-12T09:20:00.000Z",
      },
      {
        id: "m2",
        author: "them",
        body: "Ask one question in the feed this week and I will make sure it gets answered.",
        sentAt: "2026-12-12T09:24:00.000Z",
      },
    ],
  },
  {
    id: `${SAMPLE_PREFIX}kwame-boateng`,
    participantName: "Kwame Boateng",
    participantHandle: "kwame-boateng",
    participantRole: "Member",
    online: false,
    unread: 0,
    updatedAt: "2026-12-10T17:02:00.000Z",
    messages: [
      {
        id: "m1",
        author: "me",
        body: "Thanks for sharing the resource pack — the checklist was the useful part.",
        sentAt: "2026-12-10T16:58:00.000Z",
      },
      {
        id: "m2",
        author: "them",
        body: "Glad it helped. I can walk you through the second module if you want.",
        sentAt: "2026-12-10T17:02:00.000Z",
      },
    ],
  },
  {
    id: `${SAMPLE_PREFIX}nana-adjei`,
    participantName: "Nana Adjei",
    participantHandle: "nana-adjei",
    participantRole: "Event organiser",
    online: true,
    unread: 0,
    updatedAt: "2026-12-08T11:30:00.000Z",
    messages: [
      {
        id: "m1",
        author: "them",
        body: "The live session on Thursday is confirmed. Want me to hold a question for you?",
        sentAt: "2026-12-08T11:30:00.000Z",
      },
    ],
  },
];

function emptyState(): MessagingState {
  return { conversations: [] };
}

type StoredEnvelope = { version: number; state: MessagingState };

function loadState(): MessagingState {
  if (typeof window === "undefined") return emptyState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as StoredEnvelope;
    if (!parsed || parsed.version !== SCHEMA_VERSION || !parsed.state) return emptyState();
    const { conversations = [] } = parsed.state;
    if (!Array.isArray(conversations)) return emptyState();
    return { conversations };
  } catch {
    return emptyState();
  }
}

type Action =
  | { type: "hydrate"; state: MessagingState }
  | { type: "conversation.create"; conversation: Conversation }
  | { type: "message.send"; conversationId: string; message: DirectMessage }
  | { type: "conversation.markRead"; id: string }
  | { type: "sample.load" }
  | { type: "resetAll" };

function reducer(state: MessagingState, action: Action): MessagingState {
  switch (action.type) {
    case "hydrate":
      return action.state;
    case "conversation.create":
      return { ...state, conversations: [action.conversation, ...state.conversations] };
    case "message.send":
      return {
        ...state,
        conversations: state.conversations.map((conversation) =>
          conversation.id === action.conversationId
            ? appendMessage(conversation, action.message)
            : conversation,
        ),
      };
    case "conversation.markRead":
      return {
        ...state,
        conversations: state.conversations.map((conversation) =>
          conversation.id === action.id ? markRead(conversation) : conversation,
        ),
      };
    case "sample.load": {
      if (state.conversations.some((conversation) => conversation.id.startsWith(SAMPLE_PREFIX))) {
        return state;
      }
      return { ...state, conversations: [...sampleConversations, ...state.conversations] };
    }
    case "resetAll":
      return emptyState();
    default:
      return state;
  }
}

export type ConversationDraft = {
  participantName: string;
  participantHandle: string;
  participantRole: string;
};

type MessagingContextValue = {
  state: MessagingState;
  unreadCount: number;
  createConversation: (draft: ConversationDraft) => Conversation;
  sendMessage: (conversationId: string, body: string) => DirectMessage | null;
  markConversationRead: (id: string) => void;
  loadSandboxSample: () => void;
  resetAll: () => void;
};

const MessagingContext = createContext<MessagingContextValue | null>(null);

export function MessagingProvider({ children }: { children: ReactNode }) {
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
      // A blocked or full storage quota must not break messaging; the session keeps its in-memory
      // threads and simply will not survive a reload.
    }
  }, [state]);

  const unreadCount = useMemo(() => totalUnread(state.conversations), [state.conversations]);

  const createConversation = useCallback((draft: ConversationDraft) => {
    const nowIso = new Date().toISOString();
    const conversation: Conversation = {
      id: createLocalId("dm"),
      participantName: draft.participantName.trim(),
      participantHandle: draft.participantHandle.trim().replace(/^@/, ""),
      participantRole: draft.participantRole.trim() || "Member",
      online: false,
      unread: 0,
      updatedAt: nowIso,
      messages: [],
    };
    dispatch({ type: "conversation.create", conversation });
    return conversation;
  }, []);

  const sendMessage = useCallback((conversationId: string, body: string) => {
    const text = body.trim();
    if (!text) return null;
    const message: DirectMessage = {
      id: createLocalId("msg"),
      author: "me",
      body: text,
      sentAt: new Date().toISOString(),
    };
    dispatch({ type: "message.send", conversationId, message });
    return message;
  }, []);

  const markConversationRead = useCallback((id: string) => {
    dispatch({ type: "conversation.markRead", id });
  }, []);

  const loadSandboxSample = useCallback(() => {
    dispatch({ type: "sample.load" });
  }, []);

  const resetAll = useCallback(() => {
    dispatch({ type: "resetAll" });
  }, []);

  const value = useMemo<MessagingContextValue>(
    () => ({
      state,
      unreadCount,
      createConversation,
      sendMessage,
      markConversationRead,
      loadSandboxSample,
      resetAll,
    }),
    [
      state,
      unreadCount,
      createConversation,
      sendMessage,
      markConversationRead,
      loadSandboxSample,
      resetAll,
    ],
  );

  return <MessagingContext.Provider value={value}>{children}</MessagingContext.Provider>;
}

export function useMessaging(): MessagingContextValue {
  const context = useContext(MessagingContext);
  if (!context) throw new Error("useMessaging must be used inside MessagingProvider");
  return context;
}
