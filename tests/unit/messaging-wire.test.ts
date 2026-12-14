import { describe, expect, test } from "bun:test";
import {
  conversationListResultSchema,
  conversationMessagesResultSchema,
} from "../../src/features/messaging/messaging-wire";

const conversationId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const messageId = "33333333-3333-4333-8333-333333333333";

describe("connected messaging wire contracts", () => {
  test("accepts a conversation with an unread count and a last message", () => {
    const parsed = conversationListResultSchema.safeParse({
      ok: true,
      conversations: [
        {
          id: conversationId,
          createdAt: "2026-12-14T09:00:00.000Z",
          lastMessageAt: "2026-12-14T10:00:00.000Z",
          unread: 2,
          participants: [
            {
              id: otherId,
              displayName: "Ama Mensah",
              handle: "ama-mensah",
              avatarUrl: null,
            },
          ],
          lastMessage: {
            id: messageId,
            senderId: otherId,
            body: "See you at the live session.",
            createdAt: "2026-12-14T10:00:00.000Z",
          },
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.conversations?.[0]?.unread).toBe(2);
      expect(parsed.data.conversations?.[0]?.lastMessage?.body).toBe(
        "See you at the live session.",
      );
    }
  });

  test("accepts a brand-new conversation with no messages yet", () => {
    const parsed = conversationListResultSchema.safeParse({
      ok: true,
      conversations: [
        {
          id: conversationId,
          createdAt: "2026-12-14T09:00:00.000Z",
          lastMessageAt: "2026-12-14T09:00:00.000Z",
          unread: 0,
          participants: [],
          lastMessage: null,
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  test("rejects a non-uuid conversation id", () => {
    const parsed = conversationListResultSchema.safeParse({
      ok: true,
      conversations: [
        {
          id: "not-a-uuid",
          createdAt: "2026-12-14T09:00:00.000Z",
          lastMessageAt: "2026-12-14T09:00:00.000Z",
          unread: 0,
          participants: [],
          lastMessage: null,
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  test("rejects a negative unread count", () => {
    const parsed = conversationListResultSchema.safeParse({
      ok: true,
      conversations: [
        {
          id: conversationId,
          createdAt: "2026-12-14T09:00:00.000Z",
          lastMessageAt: "2026-12-14T09:00:00.000Z",
          unread: -1,
          participants: [],
          lastMessage: null,
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  test("accepts a thread of messages and keeps their order-independent shape", () => {
    const parsed = conversationMessagesResultSchema.safeParse({
      ok: true,
      messages: [
        {
          id: messageId,
          senderId: otherId,
          body: "First",
          createdAt: "2026-12-14T10:00:00.000Z",
          editedAt: null,
        },
        {
          id: "44444444-4444-4444-8444-444444444444",
          senderId: conversationId,
          body: "Second",
          createdAt: "2026-12-14T10:01:00.000Z",
          editedAt: "2026-12-14T10:02:00.000Z",
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.messages?.map((message) => message.body)).toEqual(["First", "Second"]);
      expect(parsed.data.messages?.[1]?.editedAt).toBe("2026-12-14T10:02:00.000Z");
    }
  });

  test("rejects a message missing its sender", () => {
    const parsed = conversationMessagesResultSchema.safeParse({
      ok: true,
      messages: [
        {
          id: messageId,
          body: "No sender",
          createdAt: "2026-12-14T10:00:00.000Z",
          editedAt: null,
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  test("accepts a denial envelope with no data", () => {
    const list = conversationListResultSchema.safeParse({ ok: false, code: "forbidden" });
    const thread = conversationMessagesResultSchema.safeParse({ ok: false, code: "forbidden" });
    expect(list.success).toBe(true);
    expect(thread.success).toBe(true);
  });
});
