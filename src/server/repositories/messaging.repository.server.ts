import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../db/database.types";
import {
  conversationListResultSchema,
  conversationMessagesResultSchema,
  type ConversationSummary,
  type MessageableMember,
  type MessagingMessage,
} from "../../features/messaging/messaging-wire";

type Client = SupabaseClient<Database>;

export type MessagingCommandResult = Readonly<{
  ok: boolean;
  changed: boolean;
  code?: string;
  conversationId?: string;
  messageId?: string;
}>;

type RpcEnvelope = {
  ok?: boolean;
  changed?: boolean;
  code?: string;
  conversation?: { id?: string };
  message?: { id?: string };
};

function toCommandResult(data: Json | null): MessagingCommandResult {
  const value = (data ?? { ok: false, code: "unavailable" }) as unknown as RpcEnvelope;
  return {
    ok: value.ok === true,
    changed: value.changed === true,
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    ...(typeof value.conversation?.id === "string"
      ? { conversationId: value.conversation.id }
      : {}),
    ...(typeof value.message?.id === "string" ? { messageId: value.message.id } : {}),
  };
}

/**
 * Reads and writes for direct messaging. Every write delegates to a SECURITY DEFINER function that
 * re-derives the caller from auth.uid(); the client never chooses who it sends as. Reads come back
 * from caller-bound functions so a non-participant cannot observe a thread.
 */
export class MessagingRepository {
  constructor(private readonly client: Client) {}

  async listConversations(): Promise<ConversationSummary[]> {
    const { data, error } = await this.client.rpc("list_my_conversations");
    if (error) throw error;
    const parsed = conversationListResultSchema.safeParse(data ?? null);
    if (!parsed.success || !parsed.data.ok) return [];
    return [...(parsed.data.conversations ?? [])];
  }

  async getMessages(
    conversationId: string,
    limit = 50,
    before: string | null = null,
  ): Promise<MessagingMessage[] | null> {
    const { data, error } = await this.client.rpc("get_conversation_messages", {
      p_conversation_id: conversationId,
      p_limit: limit,
      p_before: before ?? undefined,
    });
    if (error) throw error;
    const parsed = conversationMessagesResultSchema.safeParse(data ?? null);
    if (!parsed.success || !parsed.data.ok) return null;
    return [...(parsed.data.messages ?? [])];
  }

  async startConversation(
    participantId: string,
    requestId: string,
  ): Promise<MessagingCommandResult> {
    const { data, error } = await this.client.rpc("start_direct_conversation", {
      p_participant_id: participantId,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toCommandResult(data);
  }

  async sendMessage(
    conversationId: string,
    body: string,
    requestId: string,
  ): Promise<MessagingCommandResult> {
    const { data, error } = await this.client.rpc("send_direct_message", {
      p_conversation_id: conversationId,
      p_body: body,
      p_request_id: requestId,
    });
    if (error) throw error;
    return toCommandResult(data);
  }

  async markRead(conversationId: string): Promise<void> {
    const { error } = await this.client.rpc("mark_conversation_read", {
      p_conversation_id: conversationId,
    });
    if (error) throw error;
  }

  /**
   * Members the caller can start a conversation with. Searches active profiles by display name and
   * handle with two plain ILIKE queries rather than an OR-filter string, so the pattern can never be
   * read as PostgREST filter syntax.
   */
  async searchMembers(viewerId: string, rawQuery: string): Promise<MessageableMember[]> {
    const query = rawQuery.trim().slice(0, 60);
    if (!query) return [];
    const pattern = `%${query}%`;
    const [byName, byHandle] = await Promise.all([
      this.client
        .from("profiles")
        .select("id, display_name, handle, avatar_url")
        .eq("status", "active")
        .neq("id", viewerId)
        .ilike("display_name", pattern)
        .limit(8),
      this.client
        .from("profiles")
        .select("id, display_name, handle, avatar_url")
        .eq("status", "active")
        .neq("id", viewerId)
        .ilike("handle", pattern)
        .limit(8),
    ]);
    if (byName.error) throw byName.error;
    if (byHandle.error) throw byHandle.error;

    const seen = new Set<string>();
    const members: MessageableMember[] = [];
    for (const row of [...(byName.data ?? []), ...(byHandle.data ?? [])]) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      members.push({
        id: row.id,
        displayName: row.display_name,
        handle: row.handle,
        avatarUrl: row.avatar_url,
      });
      if (members.length >= 10) break;
    }
    return members;
  }
}
