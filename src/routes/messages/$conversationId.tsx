import { createFileRoute, notFound } from "@tanstack/react-router";
import { MemberShell } from "@/components/layout/member-shell";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { ConnectedMessagingWorkspace } from "@/features/messaging/connected-workspace";
import {
  getConversationMessages,
  listConversations,
} from "@/features/messaging/messaging.functions";
import { MessagingWorkspace } from "@/features/messaging/workspace";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";

export const Route = createFileRoute("/messages/$conversationId")({
  loader: async ({ params }) => {
    await requireAuthenticatedViewer("/messages");
    if ((await resolveRuntimeDataMode()) === "fixtures") {
      return { connected: false as const, conversations: [], messages: [] };
    }
    const [inbox, thread] = await Promise.all([
      listConversations({ data: {} }),
      getConversationMessages({ data: { conversationId: params.conversationId } }),
    ]);
    if (!thread.ok) throw notFound();
    return {
      connected: true as const,
      conversations: inbox.ok ? inbox.data : [],
      messages: thread.data,
    };
  },
  head: () => ({ meta: [{ title: "Conversation — The Scenes" }] }),
  component: ConversationPage,
});

function ConversationPage() {
  const { conversationId } = Route.useParams();
  const data = Route.useLoaderData();
  return (
    <MemberShell active="messages">
      {data.connected ? (
        <ConnectedMessagingWorkspace
          conversations={data.conversations}
          activeId={conversationId}
          messages={data.messages}
        />
      ) : (
        <MessagingWorkspace activeId={conversationId} />
      )}
    </MemberShell>
  );
}
