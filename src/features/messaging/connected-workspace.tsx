import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Loader2, MessageSquare, Plus, Search, Send, Users } from "lucide-react";
import { Avatar, Badge, Button, EmptyState, Field, Input, Modal } from "@/components/ui";
import { cn, relativeTime } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import {
  listConversations,
  markConversationRead,
  searchMessageableMembers,
  sendMessage,
  startConversation,
} from "./messaging.functions";
import type { ConversationSummary, MessageableMember, MessagingMessage } from "./messaging-wire";

type Props = Readonly<{
  conversations: readonly ConversationSummary[];
  activeId?: string;
  messages: readonly MessagingMessage[];
}>;

function otherParticipant(conversation: ConversationSummary) {
  return conversation.participants[0] ?? null;
}

function conversationSearchText(conversation: ConversationSummary): string {
  const names = conversation.participants.map((p) => `${p.displayName} ${p.handle}`).join(" ");
  return `${names} ${conversation.lastMessage?.body ?? ""}`.toLowerCase();
}

/**
 * Connected direct messaging. Every read and write goes through the caller-bound server functions,
 * so the conversation list, the thread and the unread counts all come from the real database.
 */
export function ConnectedMessagingWorkspace({ conversations, activeId, messages }: Props) {
  const router = useRouter();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [composer, setComposer] = useState("");
  const [sending, setSending] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const active = conversations.find((conversation) => conversation.id === activeId);
  const other = active ? otherParticipant(active) : null;

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return conversations;
    return conversations.filter((conversation) =>
      conversationSearchText(conversation).includes(normalized),
    );
  }, [conversations, query]);

  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    void (async () => {
      const result = await markConversationRead({ data: { conversationId: activeId } });
      if (!cancelled && result.ok) await router.invalidate();
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId, router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, activeId]);

  // Keep the thread current without a heavy socket. On a low-bandwidth connection we refresh on
  // window focus and on a slow, visibility-gated timer so new messages arrive without a manual
  // navigation. The timer pauses while the tab is hidden, so a background tab costs nothing.
  useEffect(() => {
    let timer: number | undefined;

    const refresh = () => {
      if (document.visibilityState === "visible") void router.invalidate();
    };
    const start = () => {
      window.clearInterval(timer);
      timer = window.setInterval(refresh, 12_000);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refresh();
        start();
      } else {
        window.clearInterval(timer);
      }
    };

    start();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router]);

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    if (!active || !composer.trim() || sending) return;
    const body = composer.trim();
    setSending(true);
    const result = await sendMessage({ data: { conversationId: active.id, body } });
    setSending(false);
    if (!result.ok) {
      toast("Message not sent", result.error.message);
      return;
    }
    setComposer("");
    await router.invalidate();
  };

  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-[360px_minmax(0,1fr)]">
      <aside
        className={cn("border-r border-slate-200 bg-white lg:block", activeId ? "hidden" : "block")}
        aria-label="Conversations"
      >
        <div className="flex h-full flex-col">
          <div className="border-b border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-xl font-extrabold tracking-tight text-slate-950">
                Messages
              </h1>
              <Button size="sm" onClick={() => setNewOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> New
              </Button>
            </div>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <label htmlFor="dm-search" className="sr-only">
                Search conversations
              </label>
              <Input
                id="dm-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search conversations"
                className="pl-9"
              />
            </div>
          </div>

          {filtered.length ? (
            <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto">
              {filtered.map((conversation) => {
                const person = otherParticipant(conversation);
                return (
                  <li key={conversation.id}>
                    <a
                      href={`/messages/${conversation.id}`}
                      aria-current={conversation.id === activeId ? "page" : undefined}
                      className={cn(
                        "flex items-start gap-3 p-4 hover:bg-slate-50",
                        conversation.id === activeId ? "bg-indigo-50/60" : "bg-white",
                      )}
                    >
                      <Avatar
                        name={person?.displayName ?? "Member"}
                        src={person?.avatarUrl ?? undefined}
                        size={40}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {person?.displayName ?? "Member"}
                          </p>
                          {conversation.lastMessage ? (
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {relativeTime(conversation.lastMessage.createdAt)}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {conversation.lastMessage?.body ?? "No messages yet — say hello."}
                        </p>
                      </div>
                      {conversation.unread > 0 ? (
                        <span
                          className="mt-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-clay-600 px-1.5 text-[10px] font-bold text-white"
                          aria-label={`${conversation.unread} unread`}
                        >
                          {conversation.unread}
                        </span>
                      ) : null}
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex-1 p-4">
              <EmptyState
                compact
                icon={<MessageSquare className="h-5 w-5" />}
                title={conversations.length ? "No matches" : "No conversations yet"}
                description={
                  conversations.length
                    ? "Try a different name or keyword."
                    : "Start a conversation with a member of your communities."
                }
                action={
                  conversations.length ? undefined : (
                    <Button onClick={() => setNewOpen(true)}>
                      <Plus className="h-4 w-4" /> New conversation
                    </Button>
                  )
                }
              />
            </div>
          )}

          <div className="flex items-center gap-2 border-t border-slate-200 bg-emerald-50 px-4 py-2.5 text-[11px] text-emerald-900">
            <Badge tone="green">Live</Badge>
            Messages are stored and delivered to members of this platform.
          </div>
        </div>
      </aside>

      <section className="flex min-h-0 flex-col bg-slate-50" aria-label="Conversation">
        {active && other ? (
          <>
            <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
              <a
                href="/messages"
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 lg:hidden"
                aria-label="Back to conversations"
              >
                <ArrowLeft className="h-4 w-4" />
              </a>
              <Avatar name={other.displayName} src={other.avatarUrl ?? undefined} size={38} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">{other.displayName}</p>
                <p className="text-xs text-slate-500">@{other.handle}</p>
              </div>
              <Badge tone="green">Member</Badge>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.length ? (
                messages.map((message) => {
                  const mine = message.senderId !== other.id;
                  return (
                    <div
                      key={message.id}
                      className={cn("flex", mine ? "justify-end" : "justify-start")}
                    >
                      <div
                        className={cn(
                          "max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm leading-6",
                          mine
                            ? "bg-indigo-700 text-white"
                            : "border border-slate-200 bg-white text-slate-800",
                        )}
                      >
                        <p className="whitespace-pre-wrap">{message.body}</p>
                        <p
                          className={cn(
                            "mt-1 text-[10px]",
                            mine ? "text-indigo-200" : "text-slate-400",
                          )}
                        >
                          {relativeTime(message.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="flex h-full items-center justify-center">
                  <EmptyState
                    compact
                    icon={<Users className="h-5 w-5" />}
                    title="Say hello"
                    description="Send the first message in this conversation."
                  />
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="flex items-end gap-2 border-t border-slate-200 bg-white p-3"
            >
              <label htmlFor="dm-composer" className="sr-only">
                Message
              </label>
              <textarea
                id="dm-composer"
                value={composer}
                onChange={(event) => setComposer(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void handleSend(event);
                  }
                }}
                rows={1}
                placeholder={`Message ${other.displayName}`}
                className="min-h-10 flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 focus:outline-none"
              />
              <Button type="submit" disabled={!composer.trim() || sending}>
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Send
              </Button>
            </form>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6">
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title={activeId ? "Conversation unavailable" : "Open a conversation"}
              description={
                activeId
                  ? "This conversation is not available to your account. Choose another from the list."
                  : "Choose a conversation on the left, or start a new one to begin messaging."
              }
              action={
                <Button variant="secondary" onClick={() => navigate({ to: "/messages" })}>
                  <ArrowLeft className="h-4 w-4" /> All conversations
                </Button>
              }
            />
          </div>
        )}
      </section>

      <NewConversationModal open={newOpen} onOpenChange={setNewOpen} />
    </div>
  );
}

function NewConversationModal({
  open,
  onOpenChange,
}: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void }>) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MessageableMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const trimmedQuery = query.trim();
  const visibleResults = trimmedQuery.length >= 2 ? results : [];
  const showLoading = trimmedQuery.length >= 2 && loading;

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      void (async () => {
        const result = await searchMessageableMembers({ data: { query: trimmed } });
        if (cancelled) return;
        setLoading(false);
        setResults(result.ok ? result.data : []);
      })();
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  const handleStart = async (member: MessageableMember) => {
    setStarting(true);
    setError("");
    const result = await startConversation({ data: { participantId: member.id } });
    setStarting(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    const conversationId = result.data.conversationId;
    if (!conversationId) {
      setError("Could not open the conversation. Please try again.");
      return;
    }
    setQuery("");
    setResults([]);
    onOpenChange(false);
    toast("Conversation ready", `You can now message ${member.displayName}.`);
    await navigate({ to: "/messages/$conversationId", params: { conversationId } });
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="New conversation"
      description="Search for a member by name or @handle to start a private conversation."
      footer={
        <Button variant="secondary" type="button" onClick={() => onOpenChange(false)}>
          Close
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Find a member" htmlFor="dm-member-search" required>
          <Input
            id="dm-member-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="e.g. Ama or ama-mensah"
            autoComplete="off"
          />
        </Field>
        {showLoading ? (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Searching…
          </p>
        ) : null}
        {trimmedQuery.length >= 2 && !showLoading && visibleResults.length === 0 ? (
          <p className="text-sm text-slate-500">No members match that search.</p>
        ) : null}
        {visibleResults.length ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {visibleResults.map((member) => (
              <li key={member.id}>
                <button
                  type="button"
                  onClick={() => void handleStart(member)}
                  disabled={starting}
                  className="flex w-full items-center gap-3 p-3 text-left hover:bg-slate-50 disabled:opacity-60"
                >
                  <Avatar name={member.displayName} src={member.avatarUrl ?? undefined} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-900">
                      {member.displayName}
                    </span>
                    <span className="block text-xs text-slate-500">@{member.handle}</span>
                  </span>
                  <Send className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm font-medium text-red-600">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

export async function loadMessagingInbox() {
  const result = await listConversations({ data: {} });
  return result.ok ? result.data : [];
}
