import { z } from "zod";

/**
 * Wire contracts for connected (server-backed) direct messaging.
 *
 * The server returns bounded, already-shaped JSON from the caller-bound messaging functions. These
 * schemas validate that shape before it reaches the UI, so a malformed row degrades to an empty list
 * instead of breaking the workspace.
 */

export type MessagingParticipant = Readonly<{
  id: string;
  displayName: string;
  handle: string;
  avatarUrl: string | null;
}>;

export type MessagingLastMessage = Readonly<{
  id: string;
  senderId: string;
  body: string;
  createdAt: string;
}>;

export type ConversationSummary = Readonly<{
  id: string;
  createdAt: string;
  lastMessageAt: string;
  unread: number;
  participants: readonly MessagingParticipant[];
  lastMessage: MessagingLastMessage | null;
}>;

export type MessagingMessage = Readonly<{
  id: string;
  senderId: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
}>;

export type MessageableMember = Readonly<{
  id: string;
  displayName: string;
  handle: string;
  avatarUrl: string | null;
}>;

export const messagingParticipantSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string(),
  handle: z.string(),
  avatarUrl: z.string().nullable(),
});

export const messagingLastMessageSchema = z.object({
  id: z.string().uuid(),
  senderId: z.string().uuid(),
  body: z.string(),
  createdAt: z.string(),
});

export const conversationSummarySchema = z.object({
  id: z.string().uuid(),
  createdAt: z.string(),
  lastMessageAt: z.string(),
  unread: z.number().int().nonnegative(),
  participants: z.array(messagingParticipantSchema),
  lastMessage: messagingLastMessageSchema.nullable(),
});

export const messagingMessageSchema = z.object({
  id: z.string().uuid(),
  senderId: z.string().uuid(),
  body: z.string(),
  createdAt: z.string(),
  editedAt: z.string().nullable(),
});

export const conversationListResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  conversations: z.array(conversationSummarySchema).optional(),
});

export const conversationMessagesResultSchema = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  messages: z.array(messagingMessageSchema).optional(),
});
