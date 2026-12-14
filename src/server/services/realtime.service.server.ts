import "@tanstack/react-start/server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../../db/database.types";
import { buildSyncSignature } from "../../features/realtime/contracts";
import { MessagingRepository } from "../repositories/messaging.repository.server";
import { NotificationRepository } from "../repositories/notification.repository.server";
import { getVerifiedPrincipal } from "../supabase/auth.server";
import { createRequestSupabaseClient } from "../supabase/server-client.server";

type Client = SupabaseClient<Database>;

export type ViewerSyncSession = Readonly<{ client: Client; userId: string }>;

/**
 * Open the authenticated side of the real-time channel once per stream.
 *
 * Authentication is derived from the httpOnly session cookie, exactly like every server function, so
 * the channel can only ever observe the caller's own rows. Returns `null` for an anonymous caller or
 * when the connection is not configured (fixture mode), and the route answers 401 in that case.
 */
export async function openViewerSyncSession(): Promise<ViewerSyncSession | null> {
  const principal = await getVerifiedPrincipal();
  if (!principal) return null;
  return { client: createRequestSupabaseClient(), userId: principal.userId };
}

/**
 * Fingerprint everything the viewer could see change. Each read goes through a caller-bound function
 * or an owner-scoped query, so an empty signature for a user with no conversations and no
 * notifications is still correct and reveals nothing.
 */
export async function readViewerSyncSignature(session: ViewerSyncSession): Promise<string> {
  const { client, userId } = session;
  const notifications = new NotificationRepository(client);

  const [conversations, newestNotification, unreadNotifications] = await Promise.all([
    new MessagingRepository(client).listConversations(),
    notifications.listOwn(userId, { filter: "all", limit: 1, cursor: null }),
    notifications.countUnread(userId),
  ]);

  return buildSyncSignature({
    conversations: conversations.map((conversation) => ({
      id: conversation.id,
      lastMessageAt: conversation.lastMessageAt,
      unread: conversation.unread,
    })),
    newestNotificationId: newestNotification.items[0]?.id ?? null,
    unreadNotifications,
  });
}
