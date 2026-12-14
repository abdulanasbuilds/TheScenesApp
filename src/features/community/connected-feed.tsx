import { useState, type FormEvent } from "react";
import { useRouter } from "@tanstack/react-router";
import { CheckCircle2, EyeOff, MessageCircle, Pin, PinOff, Plus, Send, Trash2 } from "lucide-react";
import { Avatar, Badge, Button, Card, Chip } from "@/components/ui";
import { RichContent } from "@/components/domain/rich-content";
import { EventCard } from "@/components/domain/cards";
import type { Community, EventItem } from "@/data/types";
import { cn, relativeTime } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import type { CommunityFeed, CommunityFeedPost } from "./community-wire";
import {
  deleteCommunityPost,
  publishCommunityPost,
  setCommunityPostActionCompletion,
  setCommunityPostPinned,
  toggleCommunityPostReaction,
} from "./community.functions";

const REACTIONS = ["👍", "❤️", "🎉"] as const;

type Props = Readonly<{
  community: Community;
  feed: CommunityFeed;
  nextEvent?: EventItem | null;
}>;

export function ConnectedCommunityFeed({ community, feed, nextEvent = null }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [search, setSearch] = useState("");

  const refresh = async () => {
    await router.invalidate();
  };

  const reportFailure = (error: { message: string }) => {
    toast("That did not save", error.message);
  };

  const visiblePosts = feed.posts.filter((post) => {
    const categoryMatch = activeCategory === "all" || post.categoryId === activeCategory;
    const normalized = search.trim().toLowerCase();
    const searchMatch =
      !normalized || `${post.title ?? ""} ${post.body}`.toLowerCase().includes(normalized);
    return categoryMatch && searchMatch;
  });

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        {feed.canPost ? (
          <PostComposer
            community={community}
            feed={feed}
            onPublished={refresh}
            onError={reportFailure}
          />
        ) : (
          <Card className="p-5">
            <p className="text-sm font-semibold text-slate-900">Join this scene to post</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Members can start discussions, react and complete onboarding actions.
            </p>
          </Card>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Chip active={activeCategory === "all"} onClick={() => setActiveCategory("all")}>
            All posts
          </Chip>
          {feed.categories.map((category) => (
            <Chip
              key={category.id}
              active={activeCategory === category.id}
              onClick={() => setActiveCategory(category.id)}
            >
              <span aria-hidden="true">{category.emoji}</span> {category.name}
            </Chip>
          ))}
          <label htmlFor="connected-feed-search" className="sr-only">
            Search posts
          </label>
          <input
            id="connected-feed-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search posts"
            className="ml-auto h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none sm:w-56"
          />
        </div>

        {visiblePosts.length ? (
          visiblePosts.map((post) => (
            <ConnectedPostCard
              key={post.id}
              community={community}
              post={post}
              canModerate={feed.canModerate}
              viewerId={feed.viewerId}
              onChanged={refresh}
              onError={reportFailure}
            />
          ))
        ) : (
          <Card className="p-8 text-center">
            <h2 className="font-display text-lg font-bold text-slate-900">
              {feed.posts.length ? "Nothing matches this view" : "Start the conversation"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {feed.posts.length
                ? "Try another category, or clear the search."
                : feed.canPost
                  ? "Share a question, a win or something you are working on."
                  : "Posts from members will appear here."}
            </p>
            {feed.posts.length ? (
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setActiveCategory("all");
                  setSearch("");
                }}
              >
                Show all posts
              </Button>
            ) : null}
          </Card>
        )}
      </div>

      <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start" aria-label="Community details">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <Avatar name={community.name} size={42} />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{community.name}</p>
              <p className="text-xs text-slate-500">
                {feed.canModerate ? "You moderate this scene" : "Community member"}
              </p>
            </div>
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-600">{community.tagline}</p>
          <a
            href={`/communities/${community.slug}`}
            className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:text-indigo-900"
          >
            About this scene
          </a>
        </Card>
        {nextEvent ? (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-bold tracking-[0.12em] text-slate-500 uppercase">
                Next session
              </h2>
              <a
                href={`/c/${community.slug}/calendar`}
                className="text-xs font-semibold text-indigo-700"
              >
                View calendar
              </a>
            </div>
            <EventCard event={nextEvent} compact />
          </div>
        ) : null}
        <Card className="p-4">
          <h2 className="text-xs font-bold tracking-[0.12em] text-slate-500 uppercase">Posting</h2>
          <ul className="mt-3 space-y-2 text-xs leading-5 text-slate-600">
            <li>{feed.categories.length} conversation categories</li>
            <li>{feed.posts.length} posts loaded</li>
            <li>{feed.canModerate ? "Moderator tools enabled" : "Member posting enabled"}</li>
          </ul>
        </Card>
      </aside>
    </div>
  );
}

function PostComposer({
  community,
  feed,
  onPublished,
  onError,
}: {
  community: Community;
  feed: CommunityFeed;
  onPublished: () => Promise<void>;
  onError: (error: { message: string }) => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [isAction, setIsAction] = useState(false);
  const [actionPrompt, setActionPrompt] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const allowedCategories = feed.categories.filter(
    (category) => feed.canModerate || category.postingPermission === "anyone",
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (body.trim().length < 2) {
      setError("Write at least a couple of characters.");
      return;
    }
    setPending(true);
    setError("");
    const result = await publishCommunityPost({
      data: {
        communityId: community.id,
        title: title.trim() || undefined,
        body: body.trim(),
        categoryId: categoryId || null,
        isAction,
        actionPrompt: isAction ? actionPrompt.trim() : undefined,
        isPinned: feed.canModerate ? isPinned : false,
      },
    });
    setPending(false);
    if (!result.ok) {
      onError(result.error);
      return;
    }
    setTitle("");
    setBody("");
    setCategoryId("");
    setIsAction(false);
    setActionPrompt("");
    setIsPinned(false);
    setOpen(false);
    toast("Post published", "Your post is live for members of this community.");
    await onPublished();
  };

  return (
    <Card className="p-4">
      <form onSubmit={submit}>
        <div className="flex gap-3">
          <Avatar name="You" size={40} />
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={cn(
              "flex h-10 flex-1 items-center rounded-full border border-slate-300 bg-slate-50 px-4 text-left text-sm text-slate-500 hover:border-slate-400 hover:bg-white",
              open && "hidden",
            )}
          >
            Share a question, build log or useful note…
          </button>
          {open ? (
            <div className="min-w-0 flex-1 space-y-3">
              <label htmlFor="post-title" className="sr-only">
                Post title
              </label>
              <input
                id="post-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={180}
                placeholder="Title (optional)"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
              />
              <label htmlFor="post-body" className="sr-only">
                Post body
              </label>
              <textarea
                id="post-body"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                rows={5}
                maxLength={8000}
                placeholder="What is on your mind?"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="post-category" className="sr-only">
                  Category
                </label>
                <select
                  id="post-category"
                  value={categoryId}
                  onChange={(event) => setCategoryId(event.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 focus:border-indigo-600 focus:outline-none"
                >
                  <option value="">No category</option>
                  {allowedCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.emoji} {category.name}
                    </option>
                  ))}
                </select>
                {feed.canModerate ? (
                  <>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                      <input
                        type="checkbox"
                        checked={isAction}
                        onChange={(event) => setIsAction(event.target.checked)}
                      />
                      Onboarding action
                    </label>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                      <input
                        type="checkbox"
                        checked={isPinned}
                        onChange={(event) => setIsPinned(event.target.checked)}
                      />
                      Pin to top
                    </label>
                  </>
                ) : null}
              </div>
              {isAction ? (
                <div>
                  <label htmlFor="post-action-prompt" className="sr-only">
                    Action prompt
                  </label>
                  <input
                    id="post-action-prompt"
                    value={actionPrompt}
                    onChange={(event) => setActionPrompt(event.target.value)}
                    maxLength={280}
                    placeholder="What should members do? e.g. Introduce yourself below"
                    className="h-9 w-full rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 text-xs focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 focus:outline-none"
                  />
                </div>
              ) : null}
              {error ? (
                <p role="alert" className="text-xs font-semibold text-rose-700">
                  {error}
                </p>
              ) : null}
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setOpen(false);
                    setError("");
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={pending}>
                  {pending ? "Publishing…" : "Publish"}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </form>
    </Card>
  );
}

function ConnectedPostCard({
  community,
  post,
  canModerate,
  viewerId,
  onChanged,
  onError,
}: {
  community: Community;
  post: CommunityFeedPost;
  canModerate: boolean;
  viewerId: string;
  onChanged: () => Promise<void>;
  onError: (error: { message: string }) => void;
}) {
  const { toast } = useToast();
  const [pendingReaction, setPendingReaction] = useState<string | null>(null);

  const react = async (emoji: string) => {
    setPendingReaction(emoji);
    const result = await toggleCommunityPostReaction({ data: { postId: post.id, emoji } });
    setPendingReaction(null);
    if (!result.ok) {
      onError(result.error);
      return;
    }
    await onChanged();
  };

  const toggleComplete = async () => {
    const result = await setCommunityPostActionCompletion({
      data: { postId: post.id, completed: !post.actionCompleted },
    });
    if (!result.ok) {
      onError(result.error);
      return;
    }
    toast(post.actionCompleted ? "Marked as not done" : "Action complete", undefined);
    await onChanged();
  };

  const togglePin = async () => {
    const result = await setCommunityPostPinned({
      data: { postId: post.id, pinned: !post.isPinned },
    });
    if (!result.ok) {
      onError(result.error);
      return;
    }
    await onChanged();
  };

  const remove = async () => {
    const result = await deleteCommunityPost({ data: { postId: post.id } });
    if (!result.ok) {
      onError(result.error);
      return;
    }
    toast("Post deleted", undefined);
    await onChanged();
  };

  return (
    <Card as="article" className="overflow-hidden">
      {post.isPinned ? (
        <div className="flex items-center gap-1.5 border-b border-indigo-100 bg-indigo-50 px-4 py-2 text-[11px] font-bold tracking-wide text-indigo-800 uppercase">
          <Pin className="h-3 w-3" aria-hidden="true" /> Pinned
        </div>
      ) : null}
      {post.isAction ? (
        <div className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-[11px] font-bold tracking-wide text-amber-900 uppercase">
          Actionable onboarding
        </div>
      ) : null}
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <Avatar name={post.authorName} size={40} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-sm font-bold text-slate-900">{post.authorName}</span>
              {post.categoryName ? (
                <Badge tone="outline">
                  {post.categoryEmoji} {post.categoryName}
                </Badge>
              ) : null}
              <span className="text-xs text-slate-500">{relativeTime(post.createdAt)}</span>
            </div>
            {post.title ? (
              <a
                href={`/c/${community.slug}/posts/${post.id}`}
                className="mt-1 block font-display text-lg font-bold text-slate-900 hover:text-indigo-700"
              >
                {post.title}
              </a>
            ) : null}
            <RichContent source={post.body} className="mt-1.5 text-sm leading-6" />
            {post.imageUrl ? (
              <img
                src={post.imageUrl}
                alt=""
                loading="lazy"
                className="mt-3 max-h-80 w-full rounded-lg border border-slate-200 object-cover"
              />
            ) : null}

            {post.isAction && post.actionPrompt ? (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                <p className="text-xs leading-5 font-semibold text-amber-950">
                  {post.actionPrompt}
                </p>
                <Button
                  variant={post.actionCompleted ? "secondary" : "soft"}
                  size="sm"
                  className="mt-2"
                  aria-pressed={post.actionCompleted}
                  onClick={toggleComplete}
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {post.actionCompleted ? "Completed" : "Mark complete"}
                </Button>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              {REACTIONS.map((emoji) => {
                const count = post.reactionCounts.find((item) => item.emoji === emoji)?.count ?? 0;
                const mine = post.viewerReactions.includes(emoji);
                return (
                  <button
                    key={emoji}
                    type="button"
                    aria-pressed={mine}
                    aria-label={`React with ${emoji}`}
                    disabled={pendingReaction === emoji}
                    onClick={() => react(emoji)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors",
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
              <a
                href={`/c/${community.slug}/posts/${post.id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {post.commentCount} {post.commentCount === 1 ? "reply" : "replies"}
              </a>
              {canModerate || post.authorId === viewerId ? (
                <span className="ml-auto flex items-center gap-1">
                  {canModerate ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-pressed={post.isPinned}
                      onClick={togglePin}
                      title={post.isPinned ? "Unpin post" : "Pin post"}
                    >
                      {post.isPinned ? (
                        <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span className="sr-only">{post.isPinned ? "Unpin post" : "Pin post"}</span>
                    </Button>
                  ) : null}
                  {post.authorId === viewerId || canModerate ? (
                    <Button variant="ghost" size="sm" onClick={remove} title="Delete post">
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">Delete post</span>
                    </Button>
                  ) : null}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function ConnectedFeedEmpty() {
  return (
    <Card className="p-8 text-center">
      <EyeOff className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
      <p className="mt-2 font-display text-lg font-bold text-slate-900">Feed unavailable</p>
      <p className="mt-1 text-sm text-slate-500">Reload the page to try again.</p>
    </Card>
  );
}

export function ConnectedComposerHint() {
  return (
    <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
      <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Publish a post above
      <Send className="h-3.5 w-3.5" aria-hidden="true" />
    </p>
  );
}
