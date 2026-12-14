import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ArrowLeft, MessageSquareText, Pin, Send } from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Textarea,
  buttonClass,
} from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { useAuthorName, useDiscussions } from "@/features/discussions/store";
import { DiscussionNotice, InlineError, ReportControl } from "@/features/discussions/ui";
import { useToast } from "@/store/app-store";

export const Route = createFileRoute("/discussions/$postId")({
  head: () => ({ meta: [{ title: "Discussion — The Scenes" }] }),
  component: DiscussionThreadPage,
});

function DiscussionThreadPage() {
  const { postId } = Route.useParams();
  const { state, addReply, reportContent } = useDiscussions();
  const [authorName, setAuthorName] = useAuthorName();
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const { toast } = useToast();

  const post = state.posts.find((item) => item.id === postId);

  if (!post) {
    return (
      <MemberShell active="discussions">
        <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
          <EmptyState
            icon={<MessageSquareText className="h-5 w-5" />}
            title="This discussion is not available"
            description="It may have been removed, or the sandbox sample has not been loaded in this browser. Open course discussions and load the sample to try a thread."
            action={
              <a href="/discussions" className={buttonClass("primary", "md")}>
                <ArrowLeft className="h-4 w-4" /> Back to discussions
              </a>
            }
          />
        </div>
      </MemberShell>
    );
  }

  const handleReply = (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) {
      setError("Write a reply before posting.");
      return;
    }
    const saved = addReply({
      postId: post.id,
      authorName: authorName.trim() || "Learner",
      body,
    });
    if (!saved) {
      setError("That reply could not be saved. Try again.");
      return;
    }
    setError("");
    setBody("");
    toast("Reply posted", "It is stored in this browser only.");
  };

  return (
    <MemberShell active="discussions">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
          <a
            href="/discussions"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-700"
          >
            <ArrowLeft className="h-4 w-4" /> Course discussions
          </a>
          <p className="mt-4 text-[11px] font-bold tracking-[0.12em] text-indigo-700 uppercase">
            {post.courseTitle}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-950">
              {post.title}
            </h1>
            {post.pinned ? (
              <Badge tone="amber">
                <Pin className="h-3 w-3" /> Pinned
              </Badge>
            ) : null}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Started by {post.authorName} · {formatDate(post.createdAt)}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <DiscussionNotice className="mb-6" />

        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <Avatar name={post.authorName} size={38} />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">{post.authorName}</p>
                <p className="mt-1 text-sm leading-6 whitespace-pre-line text-slate-700">
                  {post.body}
                </p>
              </div>
            </div>
            <ReportControl
              id={`report-post-${post.id}`}
              label={`Report ${post.title}`}
              onReport={(reason, note) =>
                reportContent({
                  postId: post.id,
                  reporterName: authorName || "Learner",
                  reason,
                  note,
                })
              }
            />
          </div>
        </Card>

        <section className="mt-6" aria-label="Replies">
          <h2 className="font-display text-lg font-extrabold text-slate-950">
            {post.replies.length} {post.replies.length === 1 ? "reply" : "replies"}
          </h2>
          {post.replies.length ? (
            <ul className="mt-3 space-y-3">
              {post.replies.map((reply) => (
                <li key={reply.id}>
                  <Card className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <Avatar name={reply.authorName} size={32} />
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                            {reply.authorName}
                            <span className="text-xs font-normal text-slate-500">
                              {formatDate(reply.createdAt)}
                            </span>
                          </p>
                          <p className="mt-1 text-sm leading-6 whitespace-pre-line text-slate-700">
                            {reply.body}
                          </p>
                        </div>
                      </div>
                      <ReportControl
                        id={`report-reply-${reply.id}`}
                        label={`Report reply by ${reply.authorName}`}
                        onReport={(reason, note) =>
                          reportContent({
                            postId: post.id,
                            replyId: reply.id,
                            reporterName: authorName || "Learner",
                            reason,
                            note,
                          })
                        }
                      />
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">No replies yet. Be the first to answer.</p>
          )}
        </section>

        <Card className="mt-6 p-5">
          <h2 className="font-display text-lg font-extrabold text-slate-950">Add a reply</h2>
          <form className="mt-4 space-y-4" onSubmit={handleReply}>
            <Field label="Your name" htmlFor="reply-author">
              <Input
                id="reply-author"
                value={authorName}
                onChange={(event) => setAuthorName(event.target.value)}
                placeholder="e.g. Ama Mensah"
                autoComplete="name"
              />
            </Field>
            <Field label="Reply" htmlFor="reply-body" required>
              <Textarea
                id="reply-body"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Share what worked, or ask a follow-up."
              />
            </Field>
            {error ? <InlineError>{error}</InlineError> : null}
            <Button type="submit">
              <Send className="h-4 w-4" /> Post reply
            </Button>
          </form>
        </Card>
      </div>
    </MemberShell>
  );
}
