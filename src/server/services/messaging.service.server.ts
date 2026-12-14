import "@tanstack/react-start/server-only";
import { applyPrivateNoStoreResponse } from "../http/errors.server";
import {
  MessagingRepository,
  type MessagingCommandResult,
} from "../repositories/messaging.repository.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";
import { PublicAppError } from "../../features/shared/safe-handler";
import { assertRateLimit, consumeRateLimit } from "../security/rate-limit.server";
import type {
  ConversationSummary,
  MessageableMember,
  MessagingMessage,
} from "../../features/messaging/messaging-wire";

export type MessagingMutation = Readonly<{ changed: boolean; conversationId?: string }>;

function mapFailure(result: MessagingCommandResult, fallback: string): never {
  switch (result.code) {
    case "not_authenticated":
      throw new PublicAppError("UNAUTHENTICATED", "Sign in to continue.");
    case "forbidden":
      throw new PublicAppError("FORBIDDEN", "You do not have permission to do that here.");
    case "not_found":
      throw new PublicAppError("NOT_FOUND", "That person or conversation no longer exists.");
    case "invalid":
      throw new PublicAppError("VALIDATION", "Please check the message and try again.");
    case "conflict":
      throw new PublicAppError("CONFLICT", "That change conflicts with the current state.");
    default:
      throw new PublicAppError("UNAVAILABLE", fallback);
  }
}

async function requirePrincipal(): Promise<{ userId: string }> {
  const principal = await getVerifiedPrincipal();
  if (!principal) throw new PublicAppError("UNAUTHENTICATED", "Sign in to continue.");
  return principal;
}

async function withWriteLimit(subjectNote: string) {
  const principal = await requirePrincipal();
  assertRateLimit(await consumeRateLimit("account-write", principal.userId), subjectNote);
  return principal;
}

function toMutation(result: MessagingCommandResult): MessagingMutation {
  return {
    changed: result.changed,
    ...(result.conversationId ? { conversationId: result.conversationId } : {}),
  };
}

export async function listConversations(): Promise<ConversationSummary[]> {
  applyPrivateNoStoreResponse();
  await requirePrincipal();
  const client = createRequestSupabaseClient();
  return new MessagingRepository(client).listConversations();
}

export async function getConversationMessages(
  conversationId: string,
  limit = 50,
  before: string | null = null,
): Promise<MessagingMessage[]> {
  applyPrivateNoStoreResponse();
  await requirePrincipal();
  const client = createRequestSupabaseClient();
  const messages = await new MessagingRepository(client).getMessages(conversationId, limit, before);
  if (messages === null) {
    throw new PublicAppError("FORBIDDEN", "This conversation is not available to you.");
  }
  return messages;
}

export async function searchMembers(query: string): Promise<MessageableMember[]> {
  applyPrivateNoStoreResponse();
  const principal = await requirePrincipal();
  const client = createRequestSupabaseClient();
  return new MessagingRepository(client).searchMembers(principal.userId, query);
}

export async function startConversation(
  participantId: string,
  requestId: string,
): Promise<MessagingMutation> {
  applyPrivateNoStoreResponse();
  await withWriteLimit("Please wait before starting another conversation.");
  const client = createRequestSupabaseClient();
  const result = await new MessagingRepository(client).startConversation(participantId, requestId);
  if (!result.ok) mapFailure(result, "Could not start the conversation. Please try again.");
  return toMutation(result);
}

export async function sendMessage(
  conversationId: string,
  body: string,
  requestId: string,
): Promise<MessagingMutation> {
  applyPrivateNoStoreResponse();
  await withWriteLimit("Please wait before sending again.");
  const client = createRequestSupabaseClient();
  const result = await new MessagingRepository(client).sendMessage(conversationId, body, requestId);
  if (!result.ok) mapFailure(result, "Could not send the message. Please try again.");
  return toMutation(result);
}

export async function markConversationRead(conversationId: string): Promise<MessagingMutation> {
  applyPrivateNoStoreResponse();
  await requirePrincipal();
  const client = createRequestSupabaseClient();
  await new MessagingRepository(client).markRead(conversationId);
  return { changed: true };
}
