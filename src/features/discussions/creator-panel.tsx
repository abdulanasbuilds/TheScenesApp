import { useMemo, useState } from "react";
import { Flag, MessageSquareText, Pin, PinOff, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Stat } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { useToast } from "@/store/app-store";
import { discussionSummary, openReports, postsForCourse, searchPosts } from "./domain";
import { useDiscussions } from "./store";
import { PanelHeading, reportReasonLabels } from "./ui";

/**
 * Creator moderation for course discussions: pin a helpful thread, remove a reply or delete a whole
 * post. Everything is local to the sandbox and the panel says so through the page-level notice.
 */
export function DiscussionCreatorPanel() {
  const { state, togglePin, deletePost, deleteReply, resolveReport, loadSandboxSample, resetAll } =
    useDiscussions();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);

  const summary = useMemo(() => discussionSummary(state), [state]);
  const reports = useMemo(() => openReports(state.reports), [state.reports]);

  const groups = useMemo(() => {
    const matches = searchPosts(state.posts, query);
    const slugs: string[] = [];
    matches.forEach((post) => {
      if (!slugs.includes(post.courseSlug)) slugs.push(post.courseSlug);
    });
    return slugs.map((slug) => {
      const posts = postsForCourse(matches, slug);
      return { slug, title: posts[0]?.courseTitle ?? slug, posts };
    });
  }, [state.posts, query]);

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Discussions" value={summary.postCount} />
        <Stat label="Replies" value={summary.replyCount} />
        <Stat label="Learning paths" value={summary.courseCount} />
        <Stat label="Pinned" value={summary.pinnedCount} />
        <Stat label="Open reports" value={summary.openReportCount} hint="Awaiting review" />
      </div>

      <Card className="p-5">
        <PanelHeading
          title="Reported content"
          description="Reports raised by learners land here. Dismiss a report that breaks no rule, or remove the post or reply it points at."
          action={<Badge tone={reports.length ? "clay" : "slate"}>{reports.length} open</Badge>}
        />
        {reports.length ? (
          <ul className="mt-4 space-y-3">
            {reports.map((report) => (
              <li key={report.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-clay-50 text-clay-700">
                    <Flag className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900">
                      {reportReasonLabels[report.reason]} · {report.targetTitle}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {report.courseTitle} · reported by {report.reporterName} ·{" "}
                      {formatDate(report.createdAt)}
                    </p>
                    {report.note ? (
                      <p className="mt-2 text-sm leading-6 text-slate-700">“{report.note}”</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/discussions/${report.postId}`}
                      className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-300"
                    >
                      Open thread
                    </a>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        resolveReport(report.id, "dismissed");
                        toast("Report dismissed", "The content stays up and the report is closed.");
                      }}
                    >
                      Dismiss
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (report.replyId) {
                          deleteReply(report.postId, report.replyId);
                        } else {
                          deletePost(report.postId);
                        }
                        resolveReport(report.id, "removed");
                        toast(
                          "Content removed",
                          report.replyId
                            ? "The reported reply was removed."
                            : "The reported discussion was removed.",
                        );
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-slate-500">
            No open reports. Load the sandbox sample, open a discussion as a learner and use its
            Report button to see the queue fill up.
          </p>
        )}
      </Card>

      <Card className="p-5">
        <PanelHeading
          title="Moderate discussions"
          description="Pin the threads new learners should see first, and remove posts or replies that do not belong on a course board."
          action={
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  loadSandboxSample();
                  toast("Sandbox sample loaded", "Sample course discussions were added.");
                }}
              >
                Load sandbox sample
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  resetAll();
                  toast("Sandbox cleared", "All sandbox discussions and replies were removed.");
                }}
              >
                Clear sandbox
              </Button>
            </div>
          }
        />
        <div className="mt-5 max-w-md">
          <label htmlFor="moderation-search" className="sr-only">
            Search discussions
          </label>
          <Input
            id="moderation-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search posts, authors and replies"
          />
        </div>
      </Card>

      {groups.length ? (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.slug}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-extrabold text-slate-950">
                  {group.title}
                </h2>
                <Badge tone="slate">
                  {group.posts.length} {group.posts.length === 1 ? "discussion" : "discussions"}
                </Badge>
              </div>
              <ul className="mt-3 space-y-3">
                {group.posts.map((post) => (
                  <li key={post.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                        <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                          {post.title}
                          {post.pinned ? <Badge tone="amber">Pinned</Badge> : null}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {post.authorName} · {formatDate(post.createdAt)} · {post.replies.length}{" "}
                          {post.replies.length === 1 ? "reply" : "replies"}
                        </p>
                        <p className="mt-2 text-sm leading-6 text-slate-700">{post.body}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            togglePin(post.id);
                            toast(
                              post.pinned ? "Discussion unpinned" : "Discussion pinned",
                              post.pinned
                                ? "It is back in normal order."
                                : "It now appears first on its course board.",
                            );
                          }}
                        >
                          {post.pinned ? (
                            <>
                              <PinOff className="h-3.5 w-3.5" /> Unpin
                            </>
                          ) : (
                            <>
                              <Pin className="h-3.5 w-3.5" /> Pin
                            </>
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (confirming === post.id) {
                              deletePost(post.id);
                              setConfirming(null);
                              toast("Discussion deleted", "The post and its replies were removed.");
                            } else {
                              setConfirming(post.id);
                            }
                          }}
                          aria-label={`Delete ${post.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {confirming === post.id ? "Confirm delete" : "Delete"}
                        </Button>
                      </div>
                    </div>

                    {post.replies.length ? (
                      <ul className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                        {post.replies.map((reply) => (
                          <li
                            key={reply.id}
                            className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900">
                                {reply.authorName}{" "}
                                <span className="font-normal text-slate-500">
                                  · {formatDate(reply.createdAt)}
                                </span>
                              </p>
                              <p className="mt-0.5 text-sm text-slate-700">{reply.body}</p>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                deleteReply(post.id, reply.id);
                                toast("Reply removed", "The reply was removed from the thread.");
                              }}
                              aria-label={`Remove reply by ${reply.authorName}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Remove
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<MessageSquareText className="h-5 w-5" />}
          title={query ? "No discussions match that search" : "No discussions yet"}
          description={
            query
              ? "Try a shorter word, or clear the search to see every course board."
              : "Load the sandbox sample to see moderation with real posts and replies, or wait for learners to start a discussion."
          }
          action={
            query ? (
              <Button variant="secondary" onClick={() => setQuery("")}>
                Clear search
              </Button>
            ) : (
              <Button onClick={loadSandboxSample}>Load sandbox sample</Button>
            )
          }
        />
      )}
    </div>
  );
}
