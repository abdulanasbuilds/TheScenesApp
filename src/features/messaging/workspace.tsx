import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, FlaskConical, MessageSquare, Plus, Search, Send, Users } from "lucide-react";
import { Avatar, Badge, Button, EmptyState, Field, Input, Modal } from "@/components/ui";
import { cn, relativeTime } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import { preview, searchConversations, sortConversations } from "./domain";
import { useMessaging } from "./store";

/**
 * The shared messaging workspace. The route decides whether a conversation is open; this component
 * renders the list, the thread and the composer, and works on mobile and desktop.
 */
export function MessagingWorkspace({ activeId }: { activeId?: string }) {
  const { state, createConversation, sendMessage, markConversationRead, loadSandboxSample } =
    useMessaging();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [composer, setComposer] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [draft, setDraft] = useState({ name: "", handle: "", role: "" });
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const conversations = useMemo(
    () => searchConversations(sortConversations(state.conversations), query),
    [state.conversations, query],
  );
  const active = state.conversations.find((conversation) => conversation.id === activeId);

  useEffect(() => {
    if (active?.unread) markConversationRead(active.id);
  }, [active, markConversationRead]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [active?.messages.length, active?.id]);

  const handleCreate = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) {
      setError("Enter the person's name.");
      return;
    }
    setError("");
    const handle = draft.handle.trim() || draft.name.trim().toLowerCase().replace(/\s+/g, "-");
    const conversation = createConversation({
      participantName: draft.name,
      participantHandle: handle,
      participantRole: draft.role,
    });
    setDraft({ name: "", handle: "", role: "" });
    setNewOpen(false);
    toast("Conversation started", `You can now message ${conversation.participantName}.`);
  };

  const handleSend = (event: FormEvent) => {
    event.preventDefault();
    if (!active) return;
    const message = sendMessage(active.id, composer);
    if (!message) return;
    setComposer("");
  };

  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-[360px_minmax(0,1fr)]">
      {/* Conversation list */}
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
          {conversations.length ? (
            <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto">
              {conversations.map((conversation) => {
                const last = conversation.messages[conversation.messages.length - 1];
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
                        name={conversation.participantName}
                        size={40}
                        online={conversation.online}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {conversation.participantName}
                          </p>
                          {last ? (
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {relativeTime(last.sentAt)}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {preview(conversation)}
                        </p>
                      </div>
                      {conversation.unread ? (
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
                title={state.conversations.length ? "No matches" : "No conversations yet"}
                description={
                  state.conversations.length
                    ? "Try a different name or keyword."
                    : "Start a conversation, or load a deterministic sample to try direct messaging."
                }
                action={
                  state.conversations.length ? undefined : (
                    <Button
                      onClick={() => {
                        loadSandboxSample();
                        toast("Sandbox sample loaded", "Three sample conversations were added.");
                      }}
                    >
                      <FlaskConical className="h-4 w-4" /> Load sandbox sample
                    </Button>
                  )
                }
              />
            </div>
          )}
          <div className="flex items-center gap-2 border-t border-slate-200 bg-amber-50 px-4 py-2.5 text-[11px] text-amber-900">
            <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Sandbox messages — stored in this browser only, never delivered.
          </div>
        </div>
      </aside>

      {/* Thread */}
      <section className="flex min-h-0 flex-col bg-slate-50" aria-label="Conversation">
        {active ? (
          <>
            <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
              <a
                href="/messages"
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 lg:hidden"
                aria-label="Back to conversations"
              >
                <ArrowLeft className="h-4 w-4" />
              </a>
              <Avatar name={active.participantName} size={38} online={active.online} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">
                  {active.participantName}
                </p>
                <p className="text-xs text-slate-500">
                  @{active.participantHandle} · {active.participantRole}
                </p>
              </div>
              <Badge tone={active.online ? "green" : "slate"}>
                {active.online ? "Online" : "Offline"}
              </Badge>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {active.messages.length ? (
                active.messages.map((message) => (
                  <div
                    key={message.id}
                    className={cn(
                      "flex",
                      message.author === "me" ? "justify-end" : "justify-start",
                    )}
                  >
                    <div
                      className={cn(
                        "max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm leading-6",
                        message.author === "me"
                          ? "bg-indigo-700 text-white"
                          : "border border-slate-200 bg-white text-slate-800",
                      )}
                    >
                      <p>{message.body}</p>
                      <p
                        className={cn(
                          "mt-1 text-[10px]",
                          message.author === "me" ? "text-indigo-200" : "text-slate-400",
                        )}
                      >
                        {relativeTime(message.sentAt)}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex h-full items-center justify-center">
                  <EmptyState
                    compact
                    icon={<Users className="h-5 w-5" />}
                    title="Say hello"
                    description={`Send the first message in this conversation.`}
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
                    handleSend(event);
                  }
                }}
                rows={1}
                placeholder={`Message ${active.participantName}`}
                className="min-h-10 flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 focus:outline-none"
              />
              <Button type="submit" disabled={!composer.trim()}>
                <Send className="h-4 w-4" /> Send
              </Button>
            </form>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6">
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title="Open a conversation"
              description="Choose a conversation on the left, or start a new one to begin messaging."
              action={
                <Button variant="secondary" onClick={() => setNewOpen(true)}>
                  <Plus className="h-4 w-4" /> New conversation
                </Button>
              }
            />
          </div>
        )}
      </section>

      <Modal
        open={newOpen}
        onOpenChange={setNewOpen}
        title="New conversation"
        description="Start a direct message with a community member, host or organiser."
        footer={
          <>
            <Button variant="secondary" type="button" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button form="new-conversation-form" type="submit">
              Start conversation
            </Button>
          </>
        }
      >
        <form id="new-conversation-form" className="space-y-4" onSubmit={handleCreate}>
          <Field label="Name" htmlFor="dm-new-name" required>
            <Input
              id="dm-new-name"
              value={draft.name}
              onChange={(event) =>
                setDraft((current) => ({ ...current, name: event.target.value }))
              }
              placeholder="e.g. Ama Mensah"
            />
          </Field>
          <Field label="Handle" htmlFor="dm-new-handle" hint="Without the @. Optional.">
            <Input
              id="dm-new-handle"
              value={draft.handle}
              onChange={(event) =>
                setDraft((current) => ({ ...current, handle: event.target.value }))
              }
              placeholder="ama-mensah"
            />
          </Field>
          <Field label="Role" htmlFor="dm-new-role" hint="Optional.">
            <Input
              id="dm-new-role"
              value={draft.role}
              onChange={(event) =>
                setDraft((current) => ({ ...current, role: event.target.value }))
              }
              placeholder="Member"
            />
          </Field>
          {error ? (
            <p role="alert" className="text-sm font-medium text-red-600">
              {error}
            </p>
          ) : null}
        </form>
      </Modal>
    </div>
  );
}
