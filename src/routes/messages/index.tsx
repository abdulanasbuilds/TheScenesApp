import { createFileRoute } from "@tanstack/react-router";
import { MemberShell } from "@/components/layout/member-shell";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { ConnectedMessagingWorkspace } from "@/features/messaging/connected-workspace";
import { listConversations } from "@/features/messaging/messaging.functions";
import { MessagingWorkspace } from "@/features/messaging/workspace";
import { resolveRuntimeDataMode } from "@/features/shared/runtime-mode";

export const Route = createFileRoute("/messages/")({
  loader: async () => {
    await requireAuthenticatedViewer("/messages");
    if ((await resolveRuntimeDataMode()) === "fixtures") {
      return { connected: false as const, conversations: [] };
    }
    const result = await listConversations({ data: {} });
    return { connected: true as const, conversations: result.ok ? result.data : [] };
  },
  head: () => ({
    meta: [
      { title: "Messages — The Scenes" },
      { name: "description", content: "Direct conversations with members, hosts and organisers." },
    ],
  }),
  component: MessagesPage,
});

function MessagesPage() {
  const data = Route.useLoaderData();
  return (
    <MemberShell active="messages">
      {data.connected ? (
        <ConnectedMessagingWorkspace conversations={data.conversations} messages={[]} />
      ) : (
        <MessagingWorkspace />
      )}
    </MemberShell>
  );
}
