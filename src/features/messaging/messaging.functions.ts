import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { nonThrowingTypedPassthrough } from "../shared/contracts";
import { withSafeHandler } from "../shared/safe-handler";
import type { ConversationSummary, MessageableMember, MessagingMessage } from "./messaging-wire";

const conversationIdSchema = z.object({ conversationId: z.string().uuid() });

const conversationMessagesSchema = z.object({
  conversationId: z.string().uuid(),
  limit: z.number().int().min(1).max(100).optional(),
  before: z.string().datetime().nullable().optional(),
});

const searchMembersSchema = z.object({ query: z.string().max(60) });

const startConversationSchema = z.object({ participantId: z.string().uuid() });

const sendMessageSchema = z.object({
  conversationId: z.string().uuid(),
  body: z.string().trim().min(1).max(4000),
});

export const listConversations = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(z.object({}), async (): Promise<ConversationSummary[]> => {
      const { listConversations: load } =
        await import("../../server/services/messaging.service.server");
      return load();
    }),
  );

export const getConversationMessages = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(conversationMessagesSchema, async ({ data }): Promise<MessagingMessage[]> => {
      const { getConversationMessages: load } =
        await import("../../server/services/messaging.service.server");
      return load(data.conversationId, data.limit ?? 50, data.before ?? null);
    }),
  );

export const searchMessageableMembers = createServerFn({ method: "GET" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(searchMembersSchema, async ({ data }): Promise<MessageableMember[]> => {
      const { searchMembers } = await import("../../server/services/messaging.service.server");
      return searchMembers(data.query);
    }),
  );

export const startConversation = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(startConversationSchema, async ({ data, requestId }) => {
      const { startConversation: start } =
        await import("../../server/services/messaging.service.server");
      return start(data.participantId, requestId);
    }),
  );

export const sendMessage = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(sendMessageSchema, async ({ data, requestId }) => {
      const { sendMessage: send } = await import("../../server/services/messaging.service.server");
      return send(data.conversationId, data.body, requestId);
    }),
  );

export const markConversationRead = createServerFn({ method: "POST" })
  .validator(nonThrowingTypedPassthrough)
  .handler(
    withSafeHandler(conversationIdSchema, async ({ data }) => {
      const { markConversationRead: mark } =
        await import("../../server/services/messaging.service.server");
      return mark(data.conversationId);
    }),
  );
