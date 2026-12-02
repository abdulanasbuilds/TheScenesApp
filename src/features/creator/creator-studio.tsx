import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Archive,
  ArrowRight,
  BookOpen,
  Check,
  CircleAlert,
  Eye,
  FileText,
  Layers,
  Link2,
  Pencil,
  Plus,
  Rocket,
  Save,
  Trash2,
  Undo2,
  Users,
} from "lucide-react";
import { CreatorShell } from "@/components/layout/creator-shell";
import {
  Badge,
  Button,
  Card,
  Chip,
  ComingSoonBadge,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  Stat,
  Textarea,
  buttonClass,
} from "@/components/ui";
import type { SafeError, SafeResult } from "@/features/shared/contracts";
import { useToast } from "@/store/app-store";
import { cn } from "@/lib/utils";
import {
  addCreatorLessonResource,
  createCreatorCommunity,
  createCreatorCourse,
  createCreatorLesson,
  createCreatorModule,
  deleteCreatorLesson,
  deleteCreatorLessonResource,
  deleteCreatorModule,
  ensureCreatorWorkspace,
  getCreatorWorkspace as readCreatorWorkspace,
  setCreatorCommunityStatus,
  setCreatorCourseOutcomes,
  setCreatorCourseStatus,
  updateCreatorCommunity,
  updateCreatorCourse,
  updateCreatorLesson,
  updateCreatorModule,
} from "./creator.functions";
import {
  addResourceSchema,
  createCommunitySchema,
  createCourseSchema,
  createLessonSchema,
  createModuleSchema,
  creatorWorkspaceSchema,
  type CreateLessonInput,
  type CreatorCommunity,
  type CreatorCourse,
  type CreatorLesson,
  type CreatorWorkspaceSnapshot,
  type UpdateLessonInput,
} from "./contracts";

type StudioSection = "overview" | "community" | "courses";

type RunMutation = (
  action: () => Promise<SafeResult<CreatorWorkspaceSnapshot>>,
  success: { title: string; description?: string },
) => Promise<{ ok: true } | { ok: false; error: SafeError }>;

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "fr", label: "French" },
  { value: "pt", label: "Portuguese" },
  { value: "sw", label: "Swahili" },
  { value: "tw", label: "Twi" },
  { value: "ar", label: "Arabic" },
] as const;

const LEVEL_LABELS: Record<CreatorCourse["level"], string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

const STATUS_LABELS: Record<"draft" | "published" | "archived", string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

function statusTone(status: "draft" | "published" | "archived") {
  return status === "published" ? "green" : status === "archived" ? "clay" : "outline";
}

function firstFieldErrors(error: SafeError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(error.fieldErrors ?? {})) {
    if (value[0]) result[key] = value[0];
  }
  return result;
}

function useCreatorWorkspace() {
  const [snapshot, setSnapshot] = useState<CreatorWorkspaceSnapshot | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setStatus("loading");
    const result = await readCreatorWorkspace();
    if (result.ok) {
      setSnapshot(result.data);
      setStatus("ready");
    } else {
      setError(result.error.message);
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  return { snapshot, status, error, reload: load, setSnapshot };
}

function useMutation(setSnapshot: (value: CreatorWorkspaceSnapshot) => void): {
  busy: boolean;
  run: RunMutation;
} {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const run = useCallback<RunMutation>(
    async (action, success) => {
      setBusy(true);
      const result = await action();
      setBusy(false);
      if (!result.ok) {
        toast("Could not save", result.error.message);
        return { ok: false, error: result.error };
      }
      setSnapshot(result.data);
      toast(success.title, success.description ?? "Saved.");
      return { ok: true };
    },
    [setSnapshot, toast],
  );

  return { busy, run };
}

export function CreatorStudio({ section }: { section: StudioSection }) {
  const { snapshot, status, error, reload, setSnapshot } = useCreatorWorkspace();
  const { busy, run } = useMutation(setSnapshot);

  return (
    <CreatorShell active={section}>
      {status === "loading" ? (
        <StudioLoading />
      ) : status === "error" ? (
        <StudioError message={error} onRetry={() => void reload()} />
      ) : !snapshot?.workspace ? (
        <WorkspaceGate onCreated={setSnapshot} />
      ) : section === "overview" ? (
        <OverviewPanel snapshot={snapshot} />
      ) : section === "community" ? (
        <CommunityPanel snapshot={snapshot} busy={busy} run={run} />
      ) : (
        <CoursesPanel snapshot={snapshot} busy={busy} run={run} />
      )}
    </CreatorShell>
  );
}

function StudioFrame({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <section className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold tracking-[0.14em] text-indigo-700 uppercase">
              {eyebrow}
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
          </div>
          {action}
        </div>
      </div>
    </section>
  );
}

function StudioLoading() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6 lg:px-8">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  );
}

function StudioError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <Card className="p-6 text-center">
        <CircleAlert className="mx-auto h-6 w-6 text-rose-600" aria-hidden="true" />
        <h1 className="mt-3 font-display text-xl font-extrabold text-slate-950">
          We could not load your workspace
        </h1>
        <p className="mt-2 text-sm text-slate-600">{message}</p>
        <Button className="mt-5" onClick={onRetry}>
          Try again
        </Button>
      </Card>
    </div>
  );
}

function WorkspaceGate({ onCreated }: { onCreated: (value: CreatorWorkspaceSnapshot) => void }) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = creatorWorkspaceSchema.safeParse({ name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Use at least 2 characters.");
      return;
    }
    setError("");
    setBusy(true);
    const result = await ensureCreatorWorkspace({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    onCreated(result.data);
    toast("Creator workspace created", "Create your community next.");
  };

  return (
    <>
      <StudioFrame
        eyebrow="Creator workspace"
        title="Create your workspace"
        description="A creator workspace owns your community and courses. It is private to you until you publish."
      />
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <Card className="p-6 sm:p-8">
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field
              label="Workspace name"
              htmlFor="workspace-name"
              hint="Usually your name or the name of what you teach."
              error={error}
              required
            >
              <Input
                id="workspace-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                invalid={Boolean(error)}
                autoComplete="organization"
              />
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? "Creating..." : "Create workspace"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}

function OverviewPanel({ snapshot }: { snapshot: CreatorWorkspaceSnapshot }) {
  const lessons = snapshot.courses.reduce(
    (total, course) =>
      total + course.modules.reduce((inner, module) => inner + module.lessons.length, 0),
    0,
  );
  const publishedCourses = snapshot.courses.filter(
    (course) => course.status === "published",
  ).length;

  return (
    <>
      <StudioFrame
        eyebrow="Creator workspace"
        title={snapshot.workspace?.name ?? "Your workspace"}
        description="Your community and courses are saved to your account. Publish when you are ready for people to find you."
        action={
          <a href="/dashboard/courses" className={buttonClass("primary", "md")}>
            Manage courses <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        }
      />
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label="Community"
            value={snapshot.community ? STATUS_LABELS[snapshot.community.status] : "Not created"}
            hint={
              snapshot.community?.status === "published"
                ? "Visible in discovery"
                : "Only you can see it"
            }
          />
          <Stat
            label="Courses"
            value={snapshot.courses.length}
            hint={`${publishedCourses} published`}
          />
          <Stat label="Lessons" value={lessons} hint="Across every course" />
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Card className="p-5 sm:p-6">
            <h2 className="font-display text-lg font-extrabold text-slate-900">Next steps</h2>
            <ol className="mt-4 space-y-3">
              <NextStep
                done={Boolean(snapshot.community)}
                title="Create your community"
                hint="This is the room people join before they open a course."
                href="/dashboard/community"
              />
              <NextStep
                done={snapshot.community?.status === "published"}
                title="Publish the community"
                hint="Published communities appear in discovery and search."
                href="/dashboard/community"
              />
              <NextStep
                done={snapshot.courses.length > 0}
                title="Draft your first course"
                hint="Add modules and lessons, then publish when it is ready."
                href="/dashboard/courses"
              />
              <NextStep
                done={publishedCourses > 0}
                title="Publish a course"
                hint="A course needs at least one lesson before it can go live."
                href="/dashboard/courses"
              />
            </ol>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="font-display text-lg font-extrabold text-slate-900">What is live</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Community and course publishing are connected. Members can discover, join and enrol as
              soon as you publish.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-slate-700">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                Publishing and unpublishing update discovery immediately.
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                Draft lessons and resources stay private to your workspace.
              </li>
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <ComingSoonBadge>Analytics</ComingSoonBadge>
              <ComingSoonBadge>Earnings</ComingSoonBadge>
              <ComingSoonBadge>Live sessions</ComingSoonBadge>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function NextStep({
  done,
  title,
  hint,
  href,
}: {
  done: boolean;
  title: string;
  hint: string;
  href: string;
}) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
          done ? "bg-emerald-600 text-white" : "border border-slate-300 text-slate-400",
        )}
        aria-hidden="true"
      >
        {done ? "✓" : ""}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn("block text-sm font-semibold", done ? "text-slate-500" : "text-slate-900")}
        >
          {title}
        </span>
        <span className="block text-xs leading-5 text-slate-500">{hint}</span>
        {!done ? (
          <a
            href={href}
            className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-indigo-700"
          >
            Open <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </a>
        ) : null}
      </span>
    </li>
  );
}

/* ------------------------------------------------------------------ community */

function CommunityPanel({
  snapshot,
  busy,
  run,
}: {
  snapshot: CreatorWorkspaceSnapshot;
  busy: boolean;
  run: RunMutation;
}) {
  const community = snapshot.community;
  return (
    <>
      <StudioFrame
        eyebrow="Community"
        title={community?.name ?? "Create your community"}
        description={
          community
            ? "Edit how your community reads and who can join, then publish it to discovery."
            : "A community is where members gather. Create it now; you can keep it in draft until it is ready."
        }
        action={
          community ? (
            <Badge tone={statusTone(community.status)}>{STATUS_LABELS[community.status]}</Badge>
          ) : undefined
        }
      />
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        {community ? (
          <CommunityEditor snapshot={snapshot} community={community} busy={busy} run={run} />
        ) : (
          <CommunityCreator snapshot={snapshot} busy={busy} run={run} />
        )}
      </div>
    </>
  );
}

function CommunityCreator({
  snapshot,
  busy,
  run,
}: {
  snapshot: CreatorWorkspaceSnapshot;
  busy: boolean;
  run: RunMutation;
}) {
  const [values, setValues] = useState({
    name: "",
    tagline: "",
    description: "",
    categoryId: "",
    privacy: "public" as "public" | "private",
    joinPolicy: "open" as "open" | "invite",
    accentHue: 246,
    languages: ["en"] as string[],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const toggleLanguage = (value: string) =>
    setValues((current) => ({
      ...current,
      languages: current.languages.includes(value)
        ? current.languages.filter((item) => item !== value)
        : [...current.languages, value],
    }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = createCommunitySchema.safeParse({
      ...values,
      categoryId: values.categoryId || null,
    });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]),
        ),
      );
      return;
    }
    setErrors({});
    await run(() => createCreatorCommunity({ data: parsed.data }), {
      title: "Community created",
      description: "Review it, then publish when you are ready.",
    });
  };

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-display text-lg font-extrabold text-slate-900">Community details</h2>
      <form onSubmit={submit} className="mt-5 space-y-5" noValidate>
        <Field label="Community name" htmlFor="community-name" error={errors.name} required>
          <Input
            id="community-name"
            value={values.name}
            onChange={(event) => setValues({ ...values, name: event.target.value })}
            invalid={Boolean(errors.name)}
          />
        </Field>
        <Field label="One-line promise" htmlFor="community-tagline" error={errors.tagline} required>
          <Input
            id="community-tagline"
            value={values.tagline}
            onChange={(event) => setValues({ ...values, tagline: event.target.value })}
            invalid={Boolean(errors.tagline)}
          />
        </Field>
        <Field
          label="Description"
          htmlFor="community-description"
          hint="Who it is for, what happens inside, and what makes it different."
          error={errors.description}
          required
        >
          <Textarea
            id="community-description"
            value={values.description}
            onChange={(event) => setValues({ ...values, description: event.target.value })}
            invalid={Boolean(errors.description)}
            className="min-h-32"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="community-category">
            <Select
              id="community-category"
              value={values.categoryId}
              onChange={(event) => setValues({ ...values, categoryId: event.target.value })}
            >
              <option value="">No category yet</option>
              {snapshot.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Private or public" htmlFor="community-privacy">
            <Select
              id="community-privacy"
              value={values.privacy}
              onChange={(event) => {
                const privacy = event.target.value as "public" | "private";
                setValues({
                  ...values,
                  privacy,
                  joinPolicy: privacy === "private" ? "invite" : values.joinPolicy,
                });
              }}
            >
              <option value="public">Public</option>
              <option value="private">Private</option>
            </Select>
          </Field>
        </div>
        <Field label="Who can join" htmlFor="community-join" error={errors.joinPolicy}>
          <Select
            id="community-join"
            value={values.joinPolicy}
            onChange={(event) =>
              setValues({ ...values, joinPolicy: event.target.value as "open" | "invite" })
            }
          >
            <option value="open">Anyone can join</option>
            <option value="invite">Invite only</option>
          </Select>
        </Field>
        <Field label="Languages" htmlFor="community-languages" error={errors.languages}>
          <div id="community-languages" className="flex flex-wrap gap-2">
            {LANGUAGE_OPTIONS.map((language) => (
              <Chip
                key={language.value}
                active={values.languages.includes(language.value)}
                onClick={() => toggleLanguage(language.value)}
              >
                {language.label}
              </Chip>
            ))}
          </div>
        </Field>
        <div className="flex justify-end border-t border-slate-200 pt-4">
          <Button type="submit" disabled={busy}>
            {busy ? "Saving..." : "Create community"}
            <Save className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </form>
    </Card>
  );
}

function CommunityEditor({
  snapshot,
  community,
  busy,
  run,
}: {
  snapshot: CreatorWorkspaceSnapshot;
  community: CreatorCommunity;
  busy: boolean;
  run: RunMutation;
}) {
  const [values, setValues] = useState({
    tagline: community.tagline,
    description: community.description,
    categoryId: community.categoryId ?? "",
    privacy: community.privacy,
    joinPolicy: community.joinPolicy,
    accentHue: community.accentHue,
    languages: community.languages,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const toggleLanguage = (value: string) =>
    setValues((current) => ({
      ...current,
      languages: current.languages.includes(value)
        ? current.languages.filter((item) => item !== value)
        : [...current.languages, value],
    }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = createCommunitySchema
      .omit({ name: true })
      .safeParse({ ...values, categoryId: values.categoryId || null });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]),
        ),
      );
      return;
    }
    setErrors({});
    await run(
      () =>
        updateCreatorCommunity({
          data: { ...parsed.data, communityId: community.id },
        }),
      { title: "Community updated" },
    );
  };

  const setStatus = (status: "draft" | "published" | "archived") =>
    void run(() => setCreatorCommunityStatus({ data: { id: community.id, status } }), {
      title:
        status === "published"
          ? "Community published"
          : status === "archived"
            ? "Community archived"
            : "Community unpublished",
      description:
        status === "published"
          ? "It is now visible in discovery."
          : status === "archived"
            ? "It is hidden from discovery."
            : "It is now a draft and hidden from discovery.",
    });

  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-900">{community.name}</h2>
            <p className="mt-1 text-xs text-slate-500">/c/{community.slug}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {community.status === "published" ? (
              <>
                <a
                  href={`/c/${community.slug}`}
                  className={buttonClass("secondary", "sm")}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View
                </a>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => setStatus("draft")}
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Unpublish
                </Button>
              </>
            ) : (
              <Button size="sm" disabled={busy} onClick={() => setStatus("published")}>
                <Rocket className="h-3.5 w-3.5" aria-hidden="true" /> Publish
              </Button>
            )}
            {community.status !== "archived" ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => setStatus("archived")}
              >
                <Archive className="h-3.5 w-3.5" aria-hidden="true" /> Archive
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => setStatus("draft")}
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Restore draft
              </Button>
            )}
          </div>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          {community.status === "published"
            ? "Published and discoverable. Unpublishing removes it from discovery, search and related pages immediately."
            : community.status === "archived"
              ? "Archived. It is hidden everywhere until you restore it to draft."
              : "Draft. Only you can see it until you publish."}
        </p>
      </Card>

      <Card className="p-5 sm:p-6">
        <form onSubmit={save} className="space-y-5" noValidate>
          <Field label="One-line promise" htmlFor="edit-tagline" error={errors.tagline} required>
            <Input
              id="edit-tagline"
              value={values.tagline}
              onChange={(event) => setValues({ ...values, tagline: event.target.value })}
              invalid={Boolean(errors.tagline)}
            />
          </Field>
          <Field label="Description" htmlFor="edit-description" error={errors.description} required>
            <Textarea
              id="edit-description"
              value={values.description}
              onChange={(event) => setValues({ ...values, description: event.target.value })}
              invalid={Boolean(errors.description)}
              className="min-h-32"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="edit-category">
              <Select
                id="edit-category"
                value={values.categoryId}
                onChange={(event) => setValues({ ...values, categoryId: event.target.value })}
              >
                <option value="">No category yet</option>
                {snapshot.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Private or public" htmlFor="edit-privacy">
              <Select
                id="edit-privacy"
                value={values.privacy}
                onChange={(event) => {
                  const privacy = event.target.value as "public" | "private";
                  setValues({
                    ...values,
                    privacy,
                    joinPolicy: privacy === "private" ? "invite" : values.joinPolicy,
                  });
                }}
              >
                <option value="public">Public</option>
                <option value="private">Private</option>
              </Select>
            </Field>
          </div>
          <Field label="Who can join" htmlFor="edit-join" error={errors.joinPolicy}>
            <Select
              id="edit-join"
              value={values.joinPolicy}
              onChange={(event) =>
                setValues({ ...values, joinPolicy: event.target.value as "open" | "invite" })
              }
            >
              <option value="open">Anyone can join</option>
              <option value="invite">Invite only</option>
            </Select>
          </Field>
          <Field label="Languages" htmlFor="edit-languages" error={errors.languages}>
            <div id="edit-languages" className="flex flex-wrap gap-2">
              {LANGUAGE_OPTIONS.map((language) => (
                <Chip
                  key={language.value}
                  active={values.languages.includes(language.value)}
                  onClick={() => toggleLanguage(language.value)}
                >
                  {language.label}
                </Chip>
              ))}
            </div>
          </Field>
          <div className="flex justify-end border-t border-slate-200 pt-4">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save changes"}
              <Save className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------- courses */

function CoursesPanel({
  snapshot,
  busy,
  run,
}: {
  snapshot: CreatorWorkspaceSnapshot;
  busy: boolean;
  run: RunMutation;
}) {
  const [creating, setCreating] = useState(false);
  const courses = snapshot.courses;

  return (
    <>
      <StudioFrame
        eyebrow="Courses"
        title="Your courses"
        description="Draft modules and lessons, add outcomes and resources, then publish when the course is ready."
        action={
          <Button onClick={() => setCreating(true)} disabled={!snapshot.community || busy}>
            <Plus className="h-4 w-4" aria-hidden="true" /> New course
          </Button>
        }
      />
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6 sm:px-6">
        {!snapshot.community ? (
          <Card className="border-dashed p-6 text-center">
            <p className="text-sm font-semibold text-slate-900">Create a community first</p>
            <p className="mt-1 text-sm text-slate-600">
              Every course belongs to a community. Create one, then come back to add courses.
            </p>
            <a href="/dashboard/community" className={buttonClass("primary", "md") + " mt-4"}>
              Create community
            </a>
          </Card>
        ) : courses.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="No courses yet"
            description="Create your first course, add a module and a lesson, then publish it when it is ready."
            action={
              <Button onClick={() => setCreating(true)} disabled={busy}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Create a course
              </Button>
            }
          />
        ) : (
          courses.map((course) => (
            <CourseCard key={course.id} course={course} busy={busy} run={run} />
          ))
        )}
      </div>
      <CreateCourseDialog
        open={creating}
        onOpenChange={setCreating}
        communityId={snapshot.community?.id ?? null}
        busy={busy}
        run={run}
      />
    </>
  );
}

function CreateCourseDialog({
  open,
  onOpenChange,
  communityId,
  busy,
  run,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  communityId: string | null;
  busy: boolean;
  run: RunMutation;
}) {
  const [values, setValues] = useState({
    title: "",
    subtitle: "",
    description: "",
    level: "beginner" as CreatorCourse["level"],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setValues({ title: "", subtitle: "", description: "", level: "beginner" });
      setErrors({});
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!communityId) return;
    const parsed = createCourseSchema.safeParse({ ...values, communityId });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]),
        ),
      );
      return;
    }
    setErrors({});
    const result = await run(() => createCreatorCourse({ data: parsed.data }), {
      title: "Course created",
      description: "Add a module and a lesson next.",
    });
    if (result.ok) onOpenChange(false);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="New course"
      description="Start with the promise. You can add modules, lessons and outcomes next."
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Course title" htmlFor="course-title" error={errors.title} required>
          <Input
            id="course-title"
            value={values.title}
            onChange={(event) => setValues({ ...values, title: event.target.value })}
            invalid={Boolean(errors.title)}
          />
        </Field>
        <Field label="Subtitle" htmlFor="course-subtitle" error={errors.subtitle} required>
          <Input
            id="course-subtitle"
            value={values.subtitle}
            onChange={(event) => setValues({ ...values, subtitle: event.target.value })}
            invalid={Boolean(errors.subtitle)}
          />
        </Field>
        <Field label="Description" htmlFor="course-description" error={errors.description} required>
          <Textarea
            id="course-description"
            value={values.description}
            onChange={(event) => setValues({ ...values, description: event.target.value })}
            invalid={Boolean(errors.description)}
            className="min-h-28"
          />
        </Field>
        <Field label="Level" htmlFor="course-level">
          <Select
            id="course-level"
            value={values.level}
            onChange={(event) =>
              setValues({ ...values, level: event.target.value as CreatorCourse["level"] })
            }
          >
            {(Object.keys(LEVEL_LABELS) as CreatorCourse["level"][]).map((level) => (
              <option key={level} value={level}>
                {LEVEL_LABELS[level]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !communityId}>
            {busy ? "Saving..." : "Create course"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CourseCard({
  course,
  busy,
  run,
}: {
  course: CreatorCourse;
  busy: boolean;
  run: RunMutation;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [outcomesOpen, setOutcomesOpen] = useState(false);
  const lessonCount = course.modules.reduce((total, module) => total + module.lessons.length, 0);

  const setStatus = (status: "draft" | "published" | "archived") =>
    void run(() => setCreatorCourseStatus({ data: { id: course.id, status } }), {
      title:
        status === "published"
          ? "Course published"
          : status === "archived"
            ? "Course archived"
            : "Course unpublished",
      description:
        status === "published"
          ? "It is now visible inside your published community."
          : "It is no longer visible to learners.",
    });

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusTone(course.status)}>{STATUS_LABELS[course.status]}</Badge>
            <Badge tone="outline">{LEVEL_LABELS[course.level]}</Badge>
          </div>
          <h2 className="mt-2 font-display text-lg font-extrabold text-slate-900">
            {course.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{course.subtitle}</p>
          <p className="mt-2 text-xs text-slate-500">
            {course.modules.length} modules · {lessonCount} lessons · {course.outcomes.length}{" "}
            outcomes
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)} disabled={busy}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setOutcomesOpen(true)}
            disabled={busy}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" /> Outcomes
          </Button>
          {course.status === "published" ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setStatus("draft")}
              disabled={busy}
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Unpublish
            </Button>
          ) : (
            <Button size="sm" onClick={() => setStatus("published")} disabled={busy}>
              <Rocket className="h-3.5 w-3.5" aria-hidden="true" /> Publish
            </Button>
          )}
          {course.status !== "archived" ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setStatus("archived")}
              disabled={busy}
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" /> Archive
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setStatus("draft")}
              disabled={busy}
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Restore
            </Button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 text-left text-sm font-semibold text-slate-700 hover:bg-slate-100"
      >
        <span className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-indigo-700" aria-hidden="true" />
          {open ? "Hide curriculum" : "Show curriculum"}
        </span>
        <span className="text-xs text-slate-500">{open ? "−" : "+"}</span>
      </button>

      {open ? (
        <div className="space-y-4 p-5">
          {course.modules.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
              No modules yet. Add a module, then add lessons inside it.
            </p>
          ) : null}
          {course.modules.map((module) => (
            <ModuleBlock
              key={module.id}
              courseId={course.id}
              module={module}
              busy={busy}
              run={run}
            />
          ))}
          <AddModuleForm courseId={course.id} busy={busy} run={run} />
        </div>
      ) : null}

      <CourseDetailsDialog
        open={editing}
        onOpenChange={setEditing}
        course={course}
        busy={busy}
        run={run}
      />
      <OutcomesDialog
        open={outcomesOpen}
        onOpenChange={setOutcomesOpen}
        course={course}
        busy={busy}
        run={run}
      />
    </Card>
  );
}

function ModuleBlock({
  courseId,
  module,
  busy,
  run,
}: {
  courseId: string;
  module: CreatorCourse["modules"][number];
  busy: boolean;
  run: RunMutation;
}) {
  const [title, setTitle] = useState(module.title);
  const [adding, setAdding] = useState(false);

  const rename = () => {
    const parsed = createModuleSchema.safeParse({ courseId, title });
    if (!parsed.success) return;
    void run(
      () => updateCreatorModule({ data: { moduleId: module.id, title: parsed.data.title } }),
      {
        title: "Module renamed",
      },
    );
  };

  const remove = () =>
    void run(() => deleteCreatorModule({ data: { id: module.id } }), {
      title: "Module removed",
      description: "Its lessons and resources were removed too.",
    });

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-label={`Module title for ${module.title}`}
          className="h-9 min-w-0 flex-1"
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={rename}
          disabled={busy || title === module.title}
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" /> Save
        </Button>
        <Button variant="secondary" size="sm" onClick={remove} disabled={busy}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
        </Button>
      </div>
      <div className="space-y-2 p-3">
        {module.lessons.length === 0 ? (
          <p className="text-xs text-slate-500">No lessons in this module yet.</p>
        ) : (
          module.lessons.map((lesson) => (
            <LessonRow key={lesson.id} lesson={lesson} busy={busy} run={run} />
          ))
        )}
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)} disabled={busy}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add lesson
        </Button>
      </div>
      <LessonDialog
        open={adding}
        onOpenChange={setAdding}
        mode="create"
        moduleId={module.id}
        lesson={null}
        busy={busy}
        run={run}
      />
    </div>
  );
}

function LessonRow({
  lesson,
  busy,
  run,
}: {
  lesson: CreatorLesson;
  busy: boolean;
  run: RunMutation;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2.5">
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-900">{lesson.title}</span>
          <Badge tone="outline">{lesson.kind}</Badge>
          {lesson.isPreview ? <Badge tone="amber">Preview</Badge> : null}
          {lesson.body.length === 0 ? <Badge tone="clay">No content</Badge> : null}
        </span>
        <span className="mt-0.5 block text-xs text-slate-500">
          {lesson.durationMinutes} min · {lesson.resources.length} resources
        </span>
      </span>
      <Button variant="secondary" size="sm" onClick={() => setEditing(true)} disabled={busy}>
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onClick={() =>
          void run(() => deleteCreatorLesson({ data: { id: lesson.id } }), {
            title: "Lesson removed",
          })
        }
        disabled={busy}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
      </Button>
      <LessonDialog
        open={editing}
        onOpenChange={setEditing}
        mode="edit"
        moduleId={lesson.id}
        lesson={lesson}
        busy={busy}
        run={run}
      />
    </div>
  );
}

function bodyToText(body: CreatorLesson["body"]): string {
  return body.map((block) => block.text).join("\n\n");
}

function textToBody(text: string): CreatorLesson["body"] {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .slice(0, 100)
    .map((paragraph) => ({ type: "paragraph" as const, text: paragraph }));
}

function LessonDialog({
  open,
  onOpenChange,
  mode,
  moduleId,
  lesson,
  busy,
  run,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  moduleId: string;
  lesson: CreatorLesson | null;
  busy: boolean;
  run: RunMutation;
}) {
  const [values, setValues] = useState({
    title: "",
    summary: "",
    kind: "reading" as CreatorLesson["kind"],
    durationMinutes: 10,
    isPreview: false,
    body: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [resource, setResource] = useState({
    label: "",
    kind: "link" as "link" | "pdf" | "sheet" | "repo",
    url: "",
  });
  const [resourceError, setResourceError] = useState("");

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setErrors({});
      setResourceError("");
      setResource({ label: "", kind: "link", url: "" });
      if (lesson) {
        setValues({
          title: lesson.title,
          summary: lesson.summary,
          kind: lesson.kind,
          durationMinutes: lesson.durationMinutes,
          isPreview: lesson.isPreview,
          body: bodyToText(lesson.body),
        });
      } else {
        setValues({
          title: "",
          summary: "",
          kind: "reading",
          durationMinutes: 10,
          isPreview: false,
          body: "",
        });
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, lesson]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const base = {
      title: values.title,
      summary: values.summary,
      kind: values.kind,
      durationMinutes: Number(values.durationMinutes),
      isPreview: values.isPreview,
      body: textToBody(values.body),
    };
    const parsed =
      mode === "create"
        ? createLessonSchema.safeParse({ ...base, moduleId })
        : createLessonSchema.omit({ moduleId: true }).safeParse({ ...base, lessonId: lesson?.id });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]),
        ),
      );
      return;
    }
    setErrors({});
    const result = await run(
      () =>
        mode === "create"
          ? createCreatorLesson({ data: parsed.data as CreateLessonInput })
          : updateCreatorLesson({ data: parsed.data as UpdateLessonInput }),
      { title: mode === "create" ? "Lesson created" : "Lesson updated" },
    );
    if (result.ok) onOpenChange(false);
  };

  const addResource = async () => {
    if (!lesson) return;
    const parsed = addResourceSchema.safeParse({ ...resource, lessonId: lesson.id });
    if (!parsed.success) {
      setResourceError(parsed.error.issues[0]?.message ?? "Check the resource details.");
      return;
    }
    setResourceError("");
    const result = await run(() => addCreatorLessonResource({ data: parsed.data }), {
      title: "Resource added",
    });
    if (result.ok) setResource({ label: "", kind: "link", url: "" });
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={mode === "create" ? "Add lesson" : "Edit lesson"}
      description="Write the lesson notes, choose how it is delivered, and attach resources."
      size="lg"
    >
      {" "}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Lesson title" htmlFor="lesson-title" error={errors.title} required>
          <Input
            id="lesson-title"
            value={values.title}
            onChange={(event) => setValues({ ...values, title: event.target.value })}
            invalid={Boolean(errors.title)}
          />
        </Field>
        <Field label="One-line summary" htmlFor="lesson-summary" error={errors.summary} required>
          <Input
            id="lesson-summary"
            value={values.summary}
            onChange={(event) => setValues({ ...values, summary: event.target.value })}
            invalid={Boolean(errors.summary)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Format" htmlFor="lesson-kind">
            <Select
              id="lesson-kind"
              value={values.kind}
              onChange={(event) =>
                setValues({ ...values, kind: event.target.value as CreatorLesson["kind"] })
              }
            >
              <option value="reading">Reading</option>
              <option value="video">Video</option>
              <option value="exercise">Exercise</option>
            </Select>
          </Field>
          <Field
            label="Duration (minutes)"
            htmlFor="lesson-duration"
            error={errors.durationMinutes}
          >
            <Input
              id="lesson-duration"
              type="number"
              min={1}
              max={600}
              value={values.durationMinutes}
              onChange={(event) =>
                setValues({ ...values, durationMinutes: Number(event.target.value) })
              }
              invalid={Boolean(errors.durationMinutes)}
            />
          </Field>
        </div>
        <Field
          label="Lesson notes"
          htmlFor="lesson-body"
          hint="Separate paragraphs with a blank line. The first lesson can be short and useful."
          error={errors.body}
        >
          <Textarea
            id="lesson-body"
            value={values.body}
            onChange={(event) => setValues({ ...values, body: event.target.value })}
            className="min-h-40"
            invalid={Boolean(errors.body)}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={values.isPreview}
            onChange={(event) => setValues({ ...values, isPreview: event.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
          />
          Allow this lesson as a free preview
        </label>

        {lesson ? (
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-sm font-semibold text-slate-900">Resources</p>
            {lesson.resources.length ? (
              <ul className="mt-2 space-y-2">
                {lesson.resources.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-2 rounded-lg bg-slate-50 p-2 text-xs"
                  >
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-slate-800">{item.label}</span>
                      <span className="block truncate text-slate-500">{item.url}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void run(() => deleteCreatorLessonResource({ data: { id: item.id } }), {
                          title: "Resource removed",
                        })
                      }
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      aria-label={`Remove resource ${item.label}`}
                      disabled={busy}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-slate-500">No resources attached yet.</p>
            )}
            <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_110px_minmax(0,1.4fr)_auto]">
              <Input
                value={resource.label}
                onChange={(event) => setResource({ ...resource, label: event.target.value })}
                placeholder="Label"
                aria-label="Resource label"
                className="h-9"
              />
              <Select
                value={resource.kind}
                onChange={(event) =>
                  setResource({
                    ...resource,
                    kind: event.target.value as "link" | "pdf" | "sheet" | "repo",
                  })
                }
                aria-label="Resource kind"
                className="h-9"
              >
                <option value="link">Link</option>
                <option value="pdf">PDF</option>
                <option value="sheet">Sheet</option>
                <option value="repo">Repo</option>
              </Select>
              <Input
                value={resource.url}
                onChange={(event) => setResource({ ...resource, url: event.target.value })}
                placeholder="https://"
                aria-label="Resource URL"
                spellCheck={false}
                className="h-9"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={addResource}
                disabled={busy}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add
              </Button>
            </div>
            {resourceError ? (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {resourceError}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            Save the lesson first, then reopen it to attach resources.
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving..." : mode === "create" ? "Add lesson" : "Save lesson"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function AddModuleForm({
  courseId,
  busy,
  run,
}: {
  courseId: string;
  busy: boolean;
  run: RunMutation;
}) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = createModuleSchema.safeParse({ courseId, title });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Use at least 2 characters.");
      return;
    }
    setError("");
    const result = await run(() => createCreatorModule({ data: parsed.data }), {
      title: "Module added",
    });
    if (result.ok) setTitle("");
  };

  return (
    <form
      onSubmit={submit}
      className="rounded-xl border border-dashed border-slate-300 p-3"
      noValidate
    >
      <label htmlFor={`new-module-${courseId}`} className="text-xs font-bold text-slate-700">
        Add a module
      </label>
      <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
        <Input
          id={`new-module-${courseId}`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Getting started"
          invalid={Boolean(error)}
          className="h-9"
        />
        <Button type="submit" variant="secondary" size="sm" disabled={busy}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add module
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-red-600">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function CourseDetailsDialog({
  open,
  onOpenChange,
  course,
  busy,
  run,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  course: CreatorCourse;
  busy: boolean;
  run: RunMutation;
}) {
  const [values, setValues] = useState({
    title: course.title,
    subtitle: course.subtitle,
    description: course.description,
    level: course.level,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setValues({
        title: course.title,
        subtitle: course.subtitle,
        description: course.description,
        level: course.level,
      });
      setErrors({});
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, course]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = createCourseSchema
      .omit({ communityId: true })
      .safeParse({ ...values, courseId: course.id });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]),
        ),
      );
      return;
    }
    setErrors({});
    const result = await run(() => updateCreatorCourse({ data: parsed.data }), {
      title: "Course updated",
    });
    if (result.ok) onOpenChange(false);
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Edit course" size="lg">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Title" htmlFor="edit-course-title" error={errors.title} required>
          <Input
            id="edit-course-title"
            value={values.title}
            onChange={(event) => setValues({ ...values, title: event.target.value })}
            invalid={Boolean(errors.title)}
          />
        </Field>
        <Field label="Subtitle" htmlFor="edit-course-subtitle" error={errors.subtitle} required>
          <Input
            id="edit-course-subtitle"
            value={values.subtitle}
            onChange={(event) => setValues({ ...values, subtitle: event.target.value })}
            invalid={Boolean(errors.subtitle)}
          />
        </Field>
        <Field
          label="Description"
          htmlFor="edit-course-description"
          error={errors.description}
          required
        >
          <Textarea
            id="edit-course-description"
            value={values.description}
            onChange={(event) => setValues({ ...values, description: event.target.value })}
            invalid={Boolean(errors.description)}
            className="min-h-28"
          />
        </Field>
        <Field label="Level" htmlFor="edit-course-level">
          <Select
            id="edit-course-level"
            value={values.level}
            onChange={(event) =>
              setValues({ ...values, level: event.target.value as CreatorCourse["level"] })
            }
          >
            {(Object.keys(LEVEL_LABELS) as CreatorCourse["level"][]).map((level) => (
              <option key={level} value={level}>
                {LEVEL_LABELS[level]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving..." : "Save course"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function OutcomesDialog({
  open,
  onOpenChange,
  course,
  busy,
  run,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  course: CreatorCourse;
  busy: boolean;
  run: RunMutation;
}) {
  const [items, setItems] = useState<string[]>(course.outcomes);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setItems(course.outcomes.length ? course.outcomes : [""]);
      setError("");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, course]);

  const update = (index: number, value: string) =>
    setItems((current) => current.map((item, itemIndex) => (itemIndex === index ? value : item)));

  const save = async () => {
    const cleaned = items
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 12);
    const result = await run(
      () => setCreatorCourseOutcomes({ data: { courseId: course.id, outcomes: cleaned } }),
      { title: "Outcomes saved" },
    );
    if (result.ok) onOpenChange(false);
    else if (!result.ok) setError(result.error.message);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Course outcomes"
      description="What will a learner be able to do after this course? Up to 12 short statements."
      size="lg"
    >
      <div className="space-y-3">
        {items.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input
              value={item}
              onChange={(event) => update(index, event.target.value)}
              aria-label={`Outcome ${index + 1}`}
              placeholder="e.g. Build and ship a first landing page"
            />
            <button
              type="button"
              onClick={() =>
                setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))
              }
              className="rounded p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
              aria-label={`Remove outcome ${index + 1}`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ))}
        {items.length < 12 ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setItems([...items, ""])}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add outcome
          </Button>
        ) : null}
        {error ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={busy}>
            {busy ? "Saving..." : "Save outcomes"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
