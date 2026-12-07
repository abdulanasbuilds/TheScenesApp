import { useState, type FormEvent } from "react";
import { useRouter } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, MessageCircle, Pin, PinOff, Trash2 } from "lucide-react";
import { CommunityShell } from "@/components/layout/community-shell";
import { Avatar, Badge, Button, Card } from "@/components/ui";
import { RichContent } from "@/components/domain/rich-content";
import type { Community } from "@/data/types";
import { cn, relativeTime } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import type { CommunityPostThread } from "./community-wire";
import {
  addCommunityComment,
  deleteCommunityComment,
  deleteCommunityPost,
  setCommunityPostActionCompletion,
  setCommunityPostPinned,
  toggleCommunityPostReaction,
} from "./community.functions";

const REACTIONS = ["👍", "❤️", "🎉"] as const;

export function ConnectedPostThreadPage({
  community,
  thread,
}: {
  community: Community;
  thread: CommunityPostThread | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [reply, setReply] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  if (!thread) {
    return (
      <CommunityShell community={community} active="feed">
        <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
          <Card className="p-7 text-center">
            <h1 className="font-display text-2xl font-extrabold text-slate-900">
              This discussion is no longer available.
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              It may have been removed, or you may no longer have access to this community.
            </p>
            <a
              href={`/c/${community.slug}`}
              className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-indigo-700 px-5 text-sm font-semibold text-white"
            >
              Return to community
            </a>
          </Card>
        </div>
      </CommunityShell>
    );
  }

  const { post, comments } = thread;
  const { canModerate, viewerId } = thread;
  const refresh = async () => {
    await router.invalidate();
  };

  const submitReply = async (event: FormEvent) => {
    event.preventDefault();
    if (reply.trim().length < 2) {
      setError("Write at least two characters before posting.");
      return;
    }
    setPending(true);
    setError("");
    const result = await addCommunityComment({ data: { postId: post.id, body: reply.trim() } });
    setPending(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setReply("");
    toast("Reply posted", undefined);
    await refresh();
  };

  const react = async (emoji: string) => {
    const result = await toggleCommunityPostReaction({ data: { postId: post.id, emoji } });
    if (!result.ok) {
      toast("Reaction was not saved", result.error.message);
      return;
    }
    await refresh();
  };

  const toggleComplete = async () => {
    const result = await setCommunityPostActionCompletion({
      data: { postId: post.id, completed: !post.actionCompleted },
    });
    if (!result.ok) {
      toast("Progress was not saved", result.error.message);
      return;
    }
    await refresh();
  };

  const togglePin = async () => {
    const result = await setCommunityPostPinned({
      data: { postId: post.id, pinned: !post.isPinned },
    });
    if (!result.ok) {
      toast("Pin was not saved", result.error.message);
      return;
    }
    await refresh();
  };

  const removePost = async () => {
    const result = await deleteCommunityPost({ data: { postId: post.id } });
    if (!result.ok) {
      toast("Post was not deleted", result.error.message);
      return;
    }
    toast("Post deleted", undefined);
    await router.navigate({ href: `/c/${community.slug}` });
  };

  const removeComment = async (commentId: string) => {
    const result = await deleteCommunityComment({ data: { commentId } });
    if (!result.ok) {
      toast("Reply was not deleted", result.error.message);
      return;
    }
    await refresh();
  };

  return (
    <CommunityShell community={community} active="feed">
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6">
          <a
            href={`/c/${community.slug}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to community
          </a>
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <Card as="article" className="overflow-hidden">
          {post.isPinned ? (
            <div className="flex items-center gap-1.5 border-b border-indigo-100 bg-indigo-50 px-5 py-2.5 text-[11px] font-bold tracking-wide text-indigo-800 uppercase">
              <Pin className="h-3 w-3" aria-hidden="true" /> Pinned discussion
            </div>
          ) : null}
          <div className="p-5 sm:p-7">
            <div className="flex items-start gap-3">
              <Avatar name={post.authorName} size={46} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900">{post.authorName}</p>
                <p className="text-xs text-slate-500">
                  {post.authorHandle ? `@${post.authorHandle} · ` : ""}
                  {relativeTime(post.createdAt)}
                  {post.categoryName ? ` · ${post.categoryEmoji} ${post.categoryName}` : ""}
                </p>
              </div>
              {canModerate ? (
                <span className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={togglePin}
                    aria-pressed={post.isPinned}
                    title={post.isPinned ? "Unpin post" : "Pin post"}
                  >
                    {post.isPinned ? (
                      <PinOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Pin className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span className="sr-only">{post.isPinned ? "Unpin post" : "Pin post"}</span>
                  </Button>
                  <Button variant="ghost" size="sm" onClick={removePost} title="Delete post">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Delete post</span>
                  </Button>
                </span>
              ) : null}
            </div>

            {post.title ? (
              <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-slate-900">
                {post.title}
              </h1>
            ) : null}
            <RichContent source={post.body} className="mt-3 text-[15px] leading-7" />
            {post.imageUrl ? (
              <img
                src={post.imageUrl}
                alt=""
                loading="lazy"
                className="mt-4 max-h-96 w-full rounded-xl border border-slate-200 object-cover"
              />
            ) : null}

            {post.isAction ? (
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                <p className="text-xs font-bold tracking-wide text-amber-900 uppercase">
                  Actionable step
                </p>
                <p className="mt-1 text-sm leading-6 text-amber-950">
                  {post.actionPrompt ?? "Complete this step to keep your onboarding moving."}
                </p>
                <Button
                  variant={post.actionCompleted ? "secondary" : "soft"}
                  size="sm"
                  className="mt-3"
                  aria-pressed={post.actionCompleted}
                  onClick={toggleComplete}
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {post.actionCompleted ? "Completed" : "Mark complete"}
                </Button>
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              {REACTIONS.map((emoji) => {
                const count = post.reactionCounts.find((item) => item.emoji === emoji)?.count ?? 0;
                const mine = post.viewerReactions.includes(emoji);
                return (
                  <button
                    key={emoji}
                    type="button"
                    aria-pressed={mine}
                    aria-label={`React with ${emoji}`}
                    onClick={() => react(emoji)}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
                      mine
                        ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50",
                    )}
                  >
                    <span aria-hidden="true">{emoji}</span>
                    {count > 0 ? count : ""}
                  </button>
                );
              })}
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {comments.length} {comments.length === 1 ? "reply" : "replies"}
              </span>
            </div>
          </div>
        </Card>

        {canModerate || post.authorId === viewerId ? (
          <p className="text-xs text-slate-500">You can moderate this discussion.</p>
        ) : null}

        <Card className="p-4">
          <form onSubmit={submitReply}>
            <label htmlFor="thread-reply" className="text-xs font-bold text-slate-700">
              Reply as a member
            </label>
            <textarea
              id="thread-reply"
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Add something useful…"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
            />
            {error ? (
              <p role="alert" className="mt-1 text-xs font-semibold text-rose-700">
                {error}
              </p>
            ) : null}
            <div className="mt-2 flex justify-end">
              <Button type="submit" size="sm" disabled={pending}>
                {pending ? "Posting…" : "Post reply"}
              </Button>
            </div>
          </form>
        </Card>

        <div className="space-y-3">
          {comments.length ? (
            comments.map((comment) => (
              <Card key={comment.id} className="p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={comment.authorName} size={34} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{comment.authorName}</span>
                      <span className="text-xs text-slate-500">
                        {relativeTime(comment.createdAt)}
                      </span>
                      {comment.authorId === post.authorId ? (
                        <Badge tone="outline">Author</Badge>
                      ) : null}
                    </div>
                    <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-slate-700">
                      {comment.body}
                    </p>
                  </div>
                  {comment.canEdit || canModerate ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeComment(comment.id)}
                      title="Delete reply"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">Delete reply</span>
                    </Button>
                  ) : null}
                </div>
              </Card>
            ))
          ) : (
            <p className="py-4 text-center text-sm text-slate-500">
              No replies yet. Start the conversation.
            </p>
          )}
        </div>
      </div>
    </CommunityShell>
  );
}
