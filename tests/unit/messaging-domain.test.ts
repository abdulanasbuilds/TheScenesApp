import { describe, expect, test } from "bun:test";
import type { Conversation, DirectMessage } from "../../src/features/messaging/contracts";
import {
  appendMessage,
  findConversation,
  lastMessage,
  markRead,
  preview,
  searchConversations,
  sortConversations,
  totalUnread,
} from "../../src/features/messaging/domain";

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: "c1",
    participantName: "Ama Mensah",
    participantHandle: "ama-mensah",
    participantRole: "Community host",
    online: true,
    unread: 0,
    updatedAt: "2026-12-12T09:00:00.000Z",
    messages: [
      {
        id: "m1",
        author: "them",
        body: "Welcome to the scene!",
        sentAt: "2026-12-12T08:00:00.000Z",
      },
      {
        id: "m2",
        author: "me",
        body: "Thanks, glad to be here.",
        sentAt: "2026-12-12T09:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

describe("sortConversations", () => {
  test("orders by most recently updated first without mutating the input", () => {
    const older = makeConversation({ id: "old", updatedAt: "2026-12-01T00:00:00.000Z" });
    const newer = makeConversation({ id: "new", updatedAt: "2026-12-10T00:00:00.000Z" });
    const input = [older, newer];
    expect(sortConversations(input).map((c) => c.id)).toEqual(["new", "old"]);
    expect(input[0]?.id).toBe("old");
  });
});

describe("totalUnread", () => {
  test("sums unread counts and ignores negatives", () => {
    expect(
      totalUnread([
        makeConversation({ id: "a", unread: 2 }),
        makeConversation({ id: "b", unread: 0 }),
        makeConversation({ id: "c", unread: -3 }),
      ]),
    ).toBe(2);
  });
});

describe("lastMessage and preview", () => {
  test("returns the final message", () => {
    expect(lastMessage(makeConversation())?.id).toBe("m2");
  });

  test("previews messages the visitor sent with a You prefix", () => {
    expect(preview(makeConversation())).toBe("You: Thanks, glad to be here.");
  });

  test("truncates long bodies with an ellipsis", () => {
    const long = makeConversation({
      messages: [
        { id: "m1", author: "them", body: "x".repeat(200), sentAt: "2026-12-12T08:00:00.000Z" },
      ],
    });
    const text = preview(long, 20);
    expect(text.length).toBeLessThanOrEqual(20);
    expect(text.endsWith("…")).toBe(true);
  });

  test("reports an empty thread honestly", () => {
    expect(preview(makeConversation({ messages: [] }))).toBe("No messages yet");
  });
});

describe("searchConversations", () => {
  test("matches on name, handle and message body", () => {
    const conversations = [
      makeConversation({ id: "a", participantName: "Ama Mensah" }),
      makeConversation({ id: "b", participantName: "Kwame Boateng", participantHandle: "kwame" }),
    ];
    expect(searchConversations(conversations, "kwame").map((c) => c.id)).toEqual(["b"]);
    expect(searchConversations(conversations, "welcome").map((c) => c.id)).toEqual(["a", "b"]);
    expect(searchConversations(conversations, "")).toHaveLength(2);
  });
});

describe("appendMessage", () => {
  test("a message the visitor sent clears unread", () => {
    const conversation = makeConversation({ unread: 3 });
    const message: DirectMessage = {
      id: "m3",
      author: "me",
      body: "New message",
      sentAt: "2026-12-13T10:00:00.000Z",
    };
    const next = appendMessage(conversation, message);
    expect(next.unread).toBe(0);
    expect(next.messages).toHaveLength(3);
    expect(next.updatedAt).toBe("2026-12-13T10:00:00.000Z");
    expect(conversation.messages).toHaveLength(2);
  });

  test("a message from the other person increments unread", () => {
    const conversation = makeConversation({ unread: 1 });
    const message: DirectMessage = {
      id: "m3",
      author: "them",
      body: "Another one",
      sentAt: "2026-12-13T10:00:00.000Z",
    };
    expect(appendMessage(conversation, message).unread).toBe(2);
  });
});

describe("markRead", () => {
  test("clears unread and keeps identity when already read", () => {
    const conversation = makeConversation({ unread: 0 });
    expect(markRead(conversation)).toBe(conversation);
    expect(markRead(makeConversation({ unread: 2 })).unread).toBe(0);
  });
});

describe("findConversation", () => {
  test("finds by id", () => {
    const conversations = [makeConversation({ id: "a" }), makeConversation({ id: "b" })];
    expect(findConversation(conversations, "b")?.id).toBe("b");
    expect(findConversation(conversations, "z")).toBeUndefined();
  });
});
