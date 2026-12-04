import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CircleAlert,
  ImageOff,
  ImagePlus,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { RichContent } from "@/components/domain/rich-content";
import {
  Avatar,
  Button,
  buttonClass,
  Card,
  EmptyState,
  Field,
  Input,
  Skeleton,
  Textarea,
} from "@/components/ui";
import type { CreatorPost, CreatorPostComment, CreatorPosts } from "./contracts";
import {
  createCreatorCommunityPost,
  createCreatorPostComment,
  deleteCreatorCommunityPost,
  deleteCreatorPostComment,
  getCreatorCommunityPosts,
  updateCreatorCommunityPost,
  updateCreatorPostComment,
  uploadCommunityPostImage,
} from "./creator.functions";
import {
  ACCEPTED_IMAGE_ACCEPT,
  prepareImageForUpload,
  validateImageFile,
} from "@/features/shared/image-upload";
import { relativeTime } from "@/lib/utils";
import { useToast } from "@/store/app-store";

type LoadStatus = "loading" | "ready" | "error";

/** Compact, read-only markdown preview shown under a post body field while typing. */
function MarkdownPreview({ source }: { source: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
      {source.trim() ? (
        <RichContent source={source} className="space-y-3 text-sm leading-6" />
      ) : (
        <p className="text-xs text-slate-500">Nothing to preview yet.</p>
      )}
    </div>
  );
}

/** Small text toggle that reveals the markdown preview for a post body field. */
function PreviewToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={shown}
      className="text-xs font-semibold text-indigo-700 hover:text-indigo-800"
    >
      {shown ? "Hide preview" : "Preview"}
    </button>
  );
}

function useCommunityPosts(communityId: string) {
  const [posts, setPosts] = useState<CreatorPost[]>([]);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const load = useCallback(async () => {
    setStatus("loading");
    const result = await getCreatorCommunityPosts({ data: { communityId } });
    if (result.ok) {
      setPosts(result.data.posts);
      setStatus("ready");
    } else {
      setError(result.error.message);
      setStatus("error");
    }
  }, [communityId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const mutate = useCallback(
    async (
      action: () => Promise<
        { ok: true; data: CreatorPosts } | { ok: false; error: { message: string } }
      >,
      success: string,
    ) => {
      setBusy(true);
      const result = await action();
      setBusy(false);
      if (!result.ok) {
        toast("Could not save", result.error.message);
        return false;
      }
      setPosts(result.data.posts);
      toast(success, "Saved.");
      return true;
    },
    [toast],
  );

  return { posts, status, error, busy, load, mutate };
}

export function CommunityPostsPanel({ communityId }: { communityId: string }) {
  const { posts, status, error, busy, load, mutate } = useCommunityPosts(communityId);
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [postImageUrl, setPostImageUrl] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [editingPost, setEditingPost] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [showPreview, setShowPreview] = useState(false);

  const attachImage = async (file: File) => {
    const problem = validateImageFile(file);
    if (problem) {
      toast("Choose a different image", problem);
      return;
    }
    setImageBusy(true);
    try {
      const payload = await prepareImageForUpload(file);
      const result = await uploadCommunityPostImage({ data: { communityId, ...payload } });
      if (!result.ok) {
        toast("Upload failed", result.error.message);
        return;
      }
      setPostImageUrl(result.data.url);
    } catch (uploadError) {
      toast(
        "Upload failed",
        uploadError instanceof Error ? uploadError.message : "Please try again.",
      );
    } finally {
      setImageBusy(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    const ok = await mutate(
      () =>
        createCreatorCommunityPost({
          data: {
            communityId,
            title: title.trim() || null,
            body: body.trim(),
            imageUrl: postImageUrl,
          },
        }),
      "Post published",
    );
    if (ok) {
      setTitle("");
      setBody("");
      setPostImageUrl(null);
    }
  };

  const startEdit = (post: CreatorPost) => {
    setEditingPost(post.id);
    setEditTitle(post.title ?? "");
    setEditBody(post.body);
  };

  const saveEdit = async (event: FormEvent, post: CreatorPost) => {
    event.preventDefault();
    if (!editBody.trim()) return;
    const ok = await mutate(
      () =>
        updateCreatorCommunityPost({
          data: {
            communityId,
            postId: post.id,
            title: editTitle.trim() || null,
            body: editBody.trim(),
          },
        }),
      "Post updated",
    );
    if (ok) setEditingPost(null);
  };

  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <h2 className="font-display text-lg font-extrabold text-slate-900">Posts</h2>
        <p className="mt-1 text-sm text-slate-600">
          Share an update with your community. Posts appear in the community feed for members.
        </p>
        <form onSubmit={submit} className="mt-4 space-y-3" noValidate>
          <Field label="Title (optional)" htmlFor="post-title">
            <Input
              id="post-title"
              value={title}
              maxLength={180}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="A short headline"
            />
          </Field>
          <Field label="Post" htmlFor="post-body" required hint="Markdown supported">
            <Textarea
              id="post-body"
              value={body}
              maxLength={8_000}
              onChange={(event) => setBody(event.target.value)}
              placeholder="What do you want to share?"
              className="min-h-24"
            />
          </Field>
          {showPreview ? <MarkdownPreview source={body} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <label
              className={buttonClass("secondary", "sm", imageBusy ? "opacity-60" : "")}
              aria-disabled={imageBusy}
            >
              {imageBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
              )}
              {postImageUrl ? "Replace image" : "Add image"}
              <input
                type="file"
                accept={ACCEPTED_IMAGE_ACCEPT}
                className="sr-only"
                disabled={imageBusy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void attachImage(file);
                }}
              />
            </label>
            {postImageUrl ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setPostImageUrl(null)}>
                <X className="h-3.5 w-3.5" aria-hidden="true" /> Remove
              </Button>
            ) : null}
          </div>
          {postImageUrl ? (
            <img
              src={postImageUrl}
              alt="Attached image preview"
              className="max-h-48 w-full rounded-lg object-cover"
            />
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500">{body.trim().length}/8000</span>
              <PreviewToggle
                shown={showPreview}
                onToggle={() => setShowPreview((value) => !value)}
              />
            </div>
            <Button type="submit" disabled={busy || !body.trim()}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              Publish post
            </Button>
          </div>
        </form>
      </Card>

      {status === "loading" ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : status === "error" ? (
        <Card className="p-6 text-center">
          <CircleAlert className="mx-auto h-6 w-6 text-rose-600" aria-hidden="true" />
          <p className="mt-3 text-sm text-slate-600">{error}</p>
          <Button variant="secondary" className="mt-4" onClick={() => void load()}>
            Try again
          </Button>
        </Card>
      ) : posts.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-5 w-5" aria-hidden="true" />}
          title="No posts yet"
          description="Your first post starts the conversation. Members see it in the community feed."
        />
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              communityId={communityId}
              busy={busy}
              editing={editingPost === post.id}
              editTitle={editTitle}
              editBody={editBody}
              onEditTitle={setEditTitle}
              onEditBody={setEditBody}
              onStartEdit={() => startEdit(post)}
              onCancelEdit={() => setEditingPost(null)}
              onSaveEdit={(event) => void saveEdit(event, post)}
              onDelete={() =>
                void mutate(
                  () => deleteCreatorCommunityPost({ data: { communityId, postId: post.id } }),
                  "Post deleted",
                )
              }
              mutate={mutate}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PostCard({
  post,
  communityId,
  busy,
  editing,
  editTitle,
  editBody,
  onEditTitle,
  onEditBody,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
  mutate,
}: {
  post: CreatorPost;
  communityId: string;
  busy: boolean;
  editing: boolean;
  editTitle: string;
  editBody: string;
  onEditTitle: (value: string) => void;
  onEditBody: (value: string) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: (event: FormEvent) => void;
  onDelete: () => void;
  mutate: (
    action: () => Promise<
      { ok: true; data: CreatorPosts } | { ok: false; error: { message: string } }
    >,
    success: string,
  ) => Promise<boolean>;
}) {
  const [comment, setComment] = useState("");
  const [showEditPreview, setShowEditPreview] = useState(false);

  const submitComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!comment.trim()) return;
    const ok = await mutate(
      () =>
        createCreatorPostComment({
          data: { communityId, postId: post.id, body: comment.trim() },
        }),
      "Comment added",
    );
    if (ok) setComment("");
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={post.authorName} size={38} src={post.authorAvatarUrl ?? undefined} />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">
              {post.authorName}
              {post.authorHandle ? (
                <span className="ml-1.5 text-xs font-medium text-slate-400">
                  @{post.authorHandle}
                </span>
              ) : null}
            </p>
            <p className="text-xs text-slate-500">{relativeTime(post.createdAt)}</p>
          </div>
        </div>
        <div className="flex shrink-0 gap-1">
          {post.canEdit && !editing ? (
            <Button variant="ghost" size="sm" onClick={onStartEdit} aria-label="Edit post">
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}
          {post.canEdit && !editing && post.imageUrl ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() =>
                void mutate(
                  () =>
                    updateCreatorCommunityPost({
                      data: {
                        communityId,
                        postId: post.id,
                        title: post.title,
                        body: post.body,
                        imageUrl: null,
                      },
                    }),
                  "Image removed",
                )
              }
              aria-label="Remove image"
            >
              <ImageOff className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}
          {!editing ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={onDelete}
              aria-label="Delete post"
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>

      {editing ? (
        <form onSubmit={onSaveEdit} className="mt-4 space-y-3" noValidate>
          <Field label="Title (optional)" htmlFor={`edit-title-${post.id}`}>
            <Input
              id={`edit-title-${post.id}`}
              value={editTitle}
              maxLength={180}
              onChange={(event) => onEditTitle(event.target.value)}
            />
          </Field>
          <Field label="Post" htmlFor={`edit-body-${post.id}`} required hint="Markdown supported">
            <Textarea
              id={`edit-body-${post.id}`}
              value={editBody}
              maxLength={8_000}
              onChange={(event) => onEditBody(event.target.value)}
              className="min-h-24"
            />
          </Field>
          {showEditPreview ? <MarkdownPreview source={editBody} /> : null}
          <div className="flex items-center justify-between gap-3">
            <PreviewToggle
              shown={showEditPreview}
              onToggle={() => setShowEditPreview((value) => !value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={onCancelEdit}>
                <X className="h-3.5 w-3.5" aria-hidden="true" /> Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy || !editBody.trim()}>
                Save
              </Button>
            </div>
          </div>
        </form>
      ) : (
        <div className="mt-3 space-y-2">
          {post.title ? (
            <h3 className="font-display text-base font-extrabold text-slate-900">{post.title}</h3>
          ) : null}
          <RichContent source={post.body} className="space-y-3 text-sm leading-6" />
          {post.imageUrl ? (
            <img
              src={post.imageUrl}
              alt={post.title ? `Image for ${post.title}` : "Post image"}
              className="max-h-96 w-full rounded-lg object-cover"
              loading="lazy"
            />
          ) : null}
        </div>
      )}

      <div className="mt-4 border-t border-slate-100 pt-4">
        {post.comments.length === 0 ? (
          <p className="text-xs text-slate-500">No comments yet.</p>
        ) : (
          <ul className="space-y-3">
            {post.comments.map((comment) => (
              <CommentRow
                key={comment.id}
                comment={comment}
                communityId={communityId}
                busy={busy}
                mutate={mutate}
              />
            ))}
          </ul>
        )}

        <form onSubmit={submitComment} className="mt-3 flex items-end gap-2" noValidate>
          <div className="flex-1">
            <label htmlFor={`comment-${post.id}`} className="sr-only">
              Add a comment
            </label>
            <Input
              id={`comment-${post.id}`}
              value={comment}
              maxLength={2_000}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Write a comment"
            />
          </div>
          <Button
            type="submit"
            size="sm"
            disabled={busy || !comment.trim()}
            aria-label="Add comment"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </form>
      </div>
    </Card>
  );
}

function CommentRow({
  comment,
  communityId,
  busy,
  mutate,
}: {
  comment: CreatorPostComment;
  communityId: string;
  busy: boolean;
  mutate: (
    action: () => Promise<
      { ok: true; data: CreatorPosts } | { ok: false; error: { message: string } }
    >,
    success: string,
  ) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(comment.body);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    const ok = await mutate(
      () =>
        updateCreatorPostComment({
          data: { communityId, commentId: comment.id, body: body.trim() },
        }),
      "Comment updated",
    );
    if (ok) setEditing(false);
  };

  return (
    <li className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-bold text-slate-800">
          {comment.authorName}
          {comment.authorHandle ? (
            <span className="ml-1.5 font-medium text-slate-400">@{comment.authorHandle}</span>
          ) : null}
          <span className="ml-2 font-normal text-slate-400">{relativeTime(comment.createdAt)}</span>
        </p>
        <div className="flex shrink-0 gap-1">
          {comment.canEdit && !editing ? (
            <button
              type="button"
              className="text-slate-400 hover:text-slate-700"
              onClick={() => setEditing(true)}
              aria-label="Edit comment"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : null}
          {!editing ? (
            <button
              type="button"
              className="text-slate-400 hover:text-rose-600"
              disabled={busy}
              onClick={() =>
                void mutate(
                  () => deleteCreatorPostComment({ data: { communityId, commentId: comment.id } }),
                  "Comment deleted",
                )
              }
              aria-label="Delete comment"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
      {editing ? (
        <form onSubmit={save} className="mt-2 flex items-end gap-2" noValidate>
          <Input
            value={body}
            maxLength={2_000}
            onChange={(event) => setBody(event.target.value)}
            aria-label="Edit comment"
          />
          <Button type="submit" size="sm" disabled={busy || !body.trim()}>
            Save
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">{comment.body}</p>
      )}
    </li>
  );
}
