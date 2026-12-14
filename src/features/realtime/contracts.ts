/**
 * Real-time delivery contracts.
 *
 * The application keeps authentication in an httpOnly session cookie, so the browser holds no
 * Supabase access token and cannot open a Realtime websocket as the signed-in user. Instead the
 * server opens the authenticated channel and pushes a tiny "something changed" signal over
 * Server-Sent Events. The signal carries no message body and no notification content — only a
 * non-reversible signature — so nothing private travels on the wire and the client re-reads the
 * changed data through the existing caller-bound server functions.
 */

/** The event name the browser listens for. A change means "re-read your data now". */
export const LIVE_UPDATE_EVENT = "update";

/** Frames the server sends. `ready` opens the stream, `update` means data changed. */
export type LiveUpdateEvent = "ready" | "update" | "bye";

export type SyncConversation = Readonly<{
  id: string;
  lastMessageAt: string | null;
  unread: number;
}>;

export type SyncSignatureInput = Readonly<{
  conversations: readonly SyncConversation[];
  newestNotificationId: string | null;
  unreadNotifications: number;
}>;

/**
 * A deterministic, content-free fingerprint of everything the viewer can see changing: their
 * conversation list (last message time + unread) and their newest notification plus unread count.
 * Two calls that return the same string mean nothing requires a refresh, so the client is never
 * woken up for no reason.
 */
export function buildSyncSignature(input: SyncSignatureInput): string {
  const conversations = [...input.conversations]
    .map(
      (conversation) =>
        `${conversation.id}:${conversation.lastMessageAt ?? ""}:${conversation.unread}`,
    )
    .sort()
    .join(",");
  return `${conversations}|n:${input.newestNotificationId ?? ""}|u:${input.unreadNotifications}`;
}

/** Encode one SSE frame. `JSON.stringify` keeps the payload single-line for the SSE parser. */
export function encodeSseEvent(event: LiveUpdateEvent, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** A comment frame keeps idle connections and intermediary buffers from closing the stream. */
export function encodeSseHeartbeat(): string {
  return ": ping\n\n";
}
