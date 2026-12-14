import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  FlaskConical,
  MessageSquarePlus,
  MessageSquareText,
  Pin,
  Plus,
  Search,
} from "lucide-react";
import { MemberShell } from "@/components/layout/member-shell";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Stat,
  Textarea,
  buttonClass,
} from "@/components/ui";
import { requireAuthenticatedViewer } from "@/features/auth/guard";
import { discussionSummary, postsForCourse, searchPosts } from "@/features/discussions/domain";
import { useAuthorName, useDiscussions } from "@/features/discussions/store";
import { DiscussionNotice, InlineError, PanelHeading } from "@/features/discussions/ui";
import { useToast } from "@/store/app-store";

export const Route = createFileRoute("/discussions/")({
  loader: async () => {
    await requireAuthenticatedViewer("/discussions");
  },
  head: () => ({
    meta: [
      { title: "Course discussions — The Scenes" },
      {
        name: "description",
        content: "Talk through lessons with other learners on each course learning path.",
      },
    ],
  }),
  component: DiscussionsPage,
});

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function DiscussionsPage() {
  const { state, createPost, loadSandboxSample } = useDiscussions();
  const [authorName, setAuthorName] = useAuthorName();
  const { toast } = useToast();

  const [query, setQuery] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [courseTitle, setCourseTitle] = useState("");
  const [courseSlug, setCourseSlug] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");

  const summary = useMemo(() => discussionSummary(state), [state]);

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

  const resetForm = () => {
    setCourseTitle("");
    setCourseSlug("");
    setTitle("");
    setBody("");
    setError("");
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const resolvedSlug = courseSlug.trim() || slugify(courseTitle);
    if (!courseTitle.trim() || !title.trim() || !body.trim()) {
      setError("Add a course, a title and a first message.");
      return;
    }
    if (!resolvedSlug) {
      setError("The course needs a URL-friendly slug.");
      return;
    }
    const post = createPost({
      courseSlug: resolvedSlug,
      courseTitle: courseTitle.trim(),
      authorName: authorName.trim() || "Learner",
      title: title.trim(),
      body: body.trim(),
    });
    if (!post) {
      setError("That post could not be saved. Try again.");
      return;
    }
    setError("");
    resetForm();
    setComposerOpen(false);
    toast(
      "Discussion started",
      "Your post is in this browser only until discussions are connected.",
    );
  };

  return (
    <MemberShell active="discussions">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
                Learning together
              </p>
              <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
                Course discussions
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Ask a question, share what worked, and talk through a lesson with other learners on
                the same learning path.
              </p>
            </div>
            <Button onClick={() => setComposerOpen((open) => !open)}>
              <MessageSquarePlus className="h-4 w-4" /> Start a discussion
            </Button>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <DiscussionNotice />

        {composerOpen ? (
          <Card className="mt-6 p-5">
            <PanelHeading
              title="Start a discussion"
              description="Posts are attached to a course learning path so the conversation stays with the lessons it is about."
            />
            <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Course / learning path" htmlFor="discussion-course" required>
                  <Input
                    id="discussion-course"
                    value={courseTitle}
                    onChange={(event) => {
                      setCourseTitle(event.target.value);
                      if (!courseSlug) setCourseSlug(slugify(event.target.value));
                    }}
                    placeholder="e.g. Content Systems Foundations"
                  />
                </Field>
                <Field label="Course slug" htmlFor="discussion-course-slug" hint="Groups posts.">
                  <Input
                    id="discussion-course-slug"
                    value={courseSlug}
                    onChange={(event) => setCourseSlug(slugify(event.target.value))}
                    placeholder="content-systems-foundations"
                  />
                </Field>
                <Field label="Your name" htmlFor="discussion-author">
                  <Input
                    id="discussion-author"
                    value={authorName}
                    onChange={(event) => setAuthorName(event.target.value)}
                    placeholder="e.g. Ama Mensah"
                    autoComplete="name"
                  />
                </Field>
                <Field label="Title" htmlFor="discussion-title" required>
                  <Input
                    id="discussion-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="How do you decide what to publish first?"
                  />
                </Field>
                <Field label="Message" htmlFor="discussion-body" className="sm:col-span-2" required>
                  <Textarea
                    id="discussion-body"
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    placeholder="What are you working through?"
                  />
                </Field>
              </div>
              {error ? <InlineError>{error}</InlineError> : null}
              <div className="flex flex-wrap gap-2">
                <Button type="submit">
                  <Plus className="h-4 w-4" /> Post discussion
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setComposerOpen(false);
                    resetForm();
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </Card>
        ) : null}

        {state.posts.length ? (
          <>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Discussions" value={summary.postCount} hint="Across all paths" />
              <Stat label="Replies" value={summary.replyCount} hint="Answers and follow-ups" />
              <Stat
                label="Learning paths"
                value={summary.courseCount}
                hint="Courses with a board"
              />
              <Stat label="Pinned" value={summary.pinnedCount} hint="Helpful threads" />
            </div>

            <div className="mt-6">
              <label htmlFor="discussion-search" className="sr-only">
                Search discussions
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="discussion-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search titles, messages, names and replies"
                  className="pl-9"
                />
              </div>
            </div>

            {groups.length ? (
              <div className="mt-6 space-y-6">
                {groups.map((group) => (
                  <Card key={group.slug} className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-5">
                      <div className="flex items-center gap-2">
                        <MessageSquareText className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                        <h2 className="font-display text-lg font-extrabold text-slate-950">
                          {group.title}
                        </h2>
                      </div>
                      <Badge tone="slate">
                        {group.posts.length}{" "}
                        {group.posts.length === 1 ? "discussion" : "discussions"}
                      </Badge>
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {group.posts.map((post) => (
                        <li key={post.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                            {post.pinned ? (
                              <Pin className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                              {post.title}
                              {post.pinned ? <Badge tone="amber">Pinned</Badge> : null}
                            </p>
                            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                              {post.authorName} · {post.replies.length}{" "}
                              {post.replies.length === 1 ? "reply" : "replies"} · {post.body}
                            </p>
                          </div>
                          <a
                            href={`/discussions/${post.id}`}
                            className={buttonClass("secondary", "sm")}
                          >
                            Open <ArrowRight className="h-3.5 w-3.5" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </Card>
                ))}
              </div>
            ) : (
              <EmptyState
                className="mt-6"
                icon={<Search className="h-5 w-5" />}
                title="No discussions match that search"
                description="Try a shorter word, or clear the search to see every course board."
                action={
                  <Button variant="secondary" onClick={() => setQuery("")}>
                    Clear search
                  </Button>
                }
              />
            )}
          </>
        ) : (
          <EmptyState
            className="mt-6"
            icon={<MessageSquareText className="h-5 w-5" />}
            title="No discussions yet"
            description="This preview starts empty. Load a deterministic sample to try course discussions and replies end to end, or start your own."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  onClick={() => {
                    loadSandboxSample();
                    toast(
                      "Sandbox discussion loaded",
                      "A sample board with three posts is ready to explore.",
                    );
                  }}
                >
                  <FlaskConical className="h-4 w-4" /> Load sandbox sample
                </Button>
                <Button variant="secondary" onClick={() => setComposerOpen(true)}>
                  <MessageSquarePlus className="h-4 w-4" /> Start a discussion
                </Button>
              </div>
            }
          />
        )}
      </div>
    </MemberShell>
  );
}
