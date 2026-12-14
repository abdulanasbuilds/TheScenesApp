/**
 * Pure direct-messaging logic.
 *
 * Sorting, unread counting, searching and message appends are all side-effect free so they can be
 * unit-tested and reused by every messaging surface.
 */

import type { Conversation, DirectMessage } from "./contracts";

/** Conversations ordered by most recently updated, newest first. */
export function sortConversations(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Total unread messages across every conversation. */
export function totalUnread(conversations: Conversation[]): number {
  return conversations.reduce((sum, conversation) => sum + Math.max(0, conversation.unread), 0);
}

export function lastMessage(conversation: Conversation): DirectMessage | undefined {
  return conversation.messages[conversation.messages.length - 1];
}

/** Short single-line preview of a conversation's latest message. */
export function preview(conversation: Conversation, max = 60): string {
  const message = lastMessage(conversation);
  if (!message) return "No messages yet";
  const body = message.body.replace(/\s+/g, " ").trim();
  const prefix = message.author === "me" ? "You: " : "";
  const text = `${prefix}${body}`;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Filter conversations by participant name, handle or message body. */
export function searchConversations(conversations: Conversation[], query: string): Conversation[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return conversations;
  return conversations.filter((conversation) => {
    const haystack = [
      conversation.participantName,
      conversation.participantHandle,
      ...conversation.messages.map((message) => message.body),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

/**
 * Append a message to a conversation. A message the visitor sent clears the unread count; a
 * message from the other person increments it. Returns a new conversation, never mutating.
 */
export function appendMessage(conversation: Conversation, message: DirectMessage): Conversation {
  return {
    ...conversation,
    messages: [...conversation.messages, message],
    updatedAt: message.sentAt,
    unread: message.author === "them" ? conversation.unread + 1 : 0,
  };
}

export function markRead(conversation: Conversation): Conversation {
  return conversation.unread === 0 ? conversation : { ...conversation, unread: 0 };
}

export function findConversation(
  conversations: Conversation[],
  id: string,
): Conversation | undefined {
  return conversations.find((conversation) => conversation.id === id);
}
